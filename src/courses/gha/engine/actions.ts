// A small slice of GitHub Actions: push and pull_request, jobs with needs, run steps.
import { parseYaml } from '../../devops/engine/yaml'
import { allowed, fill, type Ctx } from './expr'
import { short, type Files, type Repo } from './repo'

export interface Job { name: string; status: 'success' | 'failure' | 'skipped' | 'cancelled'; log: string[]; needs?: string[] }
export interface Run { id: number; name: string; event: 'push' | 'pull_request' | 'workflow_dispatch'; branch: string; sha: string; status: 'success' | 'failure'; jobs: Job[]; error?: string }
type Map = Record<string, unknown>

const isMap = (v: unknown): v is Map => !!v && typeof v === 'object' && !Array.isArray(v)
const list = (v: unknown): string[] => (v == null ? [] : Array.isArray(v) ? v.map(String) : [String(v)])
const bad = (m: string): never => { throw new Error(m) }
function keys(o: Map, ok: string[], later: string[], where: string) {
  for (const k of Object.keys(o)) {
    if (later.includes(k)) bad(`'${k}' is valid on GitHub, but not simulated here yet`)
    if (!ok.includes(k)) bad(`Unexpected value '${k}' in ${where}`)
  }
}
export const glob = (pattern: string, name: string) =>
  new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/|\*\*|\*/g, (m) => (m === '**/' ? '(?:.*/)?' : m === '**' ? '.*' : '[^/]*')) + '$').test(name)

// Later patterns win, so a ! pattern can take something back out.
const pick = (patterns: unknown, name: string) =>
  list(patterns).reduce((hit, p) => (p[0] === '!' ? hit && !glob(p.slice(1), name) : hit || glob(p, name)), false)

/** Does `on:` select this event? `ref` is the pushed branch or tag, or the base branch of a PR. */
export function matches(on: unknown, event: Run['event'], ref: string, changed: string[] = [], isTag = false): boolean {
  if (!isMap(on)) return list(on).includes(event)
  if (!(event in on)) return false
  const f = on[event]
  if (!isMap(f)) return true
  if (event === 'workflow_dispatch') { keys(f, [], ['inputs'], 'on.workflow_dispatch'); return true }
  keys(f, ['branches', 'branches-ignore', 'paths', 'paths-ignore', ...(event === 'push' ? ['tags', 'tags-ignore'] : [])], ['types'], `on.${event}`)
  for (const k of ['branches', 'tags', 'paths']) if (f[k] && f[`${k}-ignore`]) bad(`you may only define one of \`${k}\` and \`${k}-ignore\` for a single event`)
  const [only, other] = isTag ? ['tags', 'branches'] : ['branches', 'tags']
  if (f[only]) { if (!pick(f[only], ref)) return false }
  else if (f[`${only}-ignore`]) { if (list(f[`${only}-ignore`]).some((p) => glob(p, ref))) return false }
  else if (event === 'push' && (f[other] || f[`${other}-ignore`])) return false
  if (isTag) return true                       // path filters are not evaluated for tags
  if (f.paths) return changed.some((c) => pick(f.paths, c))
  if (f['paths-ignore']) return !changed.every((c) => list(f['paths-ignore']).some((p) => glob(p, c)))
  return true
}

function script(cmd: string, ws: Files | null, files: Files, node: number, log: string[]): boolean {
  const [name, ...args] = cmd.split(/\s+/)
  const text = args.join(' ').replace(/^["']|["']$/g, '')
  log.push('$ ' + cmd)
  const no = (m: string) => { log.push(m); return false }
  if (name === 'echo') log.push(text)
  else if (cmd === 'false') return false
  else if (name === 'ls') log.push(Object.keys(ws ?? {}).sort().join('\n'))
  else if (name === 'cat') { if (ws?.[text] == null) return no(`cat: ${text}: No such file or directory`); log.push(ws[text].trimEnd()) }
  else if (cmd === 'npm test') {
    if (!ws?.['package.json']) return no('npm error Could not read package.json' + (ws ? '' : ' (did the job check out the code?)'))
    const wanted = Number(/"node"\s*:\s*">=(\d+)/.exec(ws['package.json'])?.[1] ?? 0)
    if (node < wanted) return no(`✗ these tests need Node ${wanted} or newer, this job has Node ${node}`)
    const data = (files['events.txt'] ?? '').split('\n')
    const missing = (files['tests/history.test.txt'] ?? '').split('\n').filter((l) => l && !data.includes(l))
    if (missing.length) return no(missing.map((l) => `✗ expected "${l}" in events.txt`).join('\n'))
    log.push('✓ all history checks passed')
  } else return no(`${name}: not simulated here (try echo, cat, ls or npm test)`)
  return true
}

/** Lists are combined; exclude removes combinations; include extends them or adds new ones. */
export function expand(matrix: unknown): Map[] {
  if (matrix == null) return [{}]
  if (!isMap(matrix)) return bad('matrix must be a mapping')
  const { include, exclude, ...axes } = matrix
  const names = Object.keys(axes)
  let combos: Map[] = names.length ? [{}] : []
  for (const k of names) {
    const values = Array.isArray(axes[k]) ? (axes[k] as unknown[]) : bad(`matrix.${k} must be a list`)
    combos = combos.flatMap((c) => values.map((v) => ({ ...c, [k]: v })))
  }
  for (const x of (Array.isArray(exclude) ? exclude : []) as Map[]) combos = combos.filter((c) => !Object.keys(x).every((k) => c[k] === x[k]))
  const original = combos.length
  for (const x of (Array.isArray(include) ? include : []) as Map[]) {
    let used = false
    combos.slice(0, original).forEach((c) => {
      if (names.every((k) => !(k in x) || c[k] === x[k])) { Object.assign(c, x); used = true }
    })
    if (!used) combos.push({ ...x })
  }
  return combos.length ? combos : bad('the matrix has no combinations')
}

function runSteps(job: Map, id: string, ctx: Ctx, files: Files, out: Job) {
  const steps = Array.isArray(job.steps) && job.steps.length ? job.steps : bad(`jobs.${id}: steps is required`)
  const outputs: Record<string, Ctx> = {}
  let ws: Files | null = null
  let node = 20                                  // the lab's pretend preinstalled Node
  for (const step of steps as unknown[]) {
    const s = isMap(step) ? step : bad(`jobs.${id}: each step must be a mapping`)
    keys(s, ['name', 'uses', 'run', 'with', 'if', 'id'], ['env', 'shell', 'continue-on-error', 'timeout-minutes', 'working-directory'], `jobs.${id}.steps`)
    if ((s.uses == null) === (s.run == null)) bad(`jobs.${id}: a step needs exactly one of uses or run`)
    const here = { ...ctx, steps: outputs }
    if (!allowed(s.if, here, { ok: out.status === 'success' })) continue
    if (s.uses) {
      const use = String(s.uses)
      out.log.push(`▶ ${use}`)
      if (use === 'actions/checkout@v7') ws = files
      else if (use === 'actions/setup-node@v7') node = Number(fill(String((s.with as Map | undefined)?.['node-version'] ?? node), here).split('.')[0])
      else { out.log.push(`${use}: this action is not simulated here`); out.status = 'failure' }
    } else for (const line of fill(String(s.run), here).split('\n').map((l) => l.trim()).filter(Boolean)) {
      const set = /^echo\s+["']?([\w-]+)=(.*?)["']?\s*>>\s*"?\$GITHUB_OUTPUT"?$/.exec(line)
      if (set) {
        out.log.push('$ ' + line)
        if (s.id) (outputs[String(s.id)] ??= { outputs: {} as Ctx }, (outputs[String(s.id)].outputs as Ctx)[set[1]] = set[2])
      } else if (!script(line, ws, files, node, out.log)) { out.log.push('Error: Process completed with exit code 1.'); out.status = 'failure'; break }
    }
  }
  return outputs
}

function runJobs(doc: Map, files: Files, github: Ctx): Job[] {
  const jobs = isMap(doc.jobs) ? doc.jobs : bad('jobs is required')
  const done: Record<string, { result: string; ok: boolean; outputs: Ctx; runs: Job[] }> = {}
  const visit = (id: string, path: string[]): (typeof done)[string] => {
    if (done[id]) return done[id]
    if (path.includes(id)) bad(`circular dependency in needs: ${[...path, id].join(' → ')}`)
    const j = jobs[id]
    if (!isMap(j)) bad(path.length ? `job '${path[path.length - 1]}' needs unknown job '${id}'` : `job '${id}' is empty`)
    const job = j as Map
    keys(job, ['name', 'runs-on', 'needs', 'steps', 'if', 'strategy', 'outputs'], ['env', 'permissions', 'environment', 'uses', 'with', 'secrets', 'concurrency', 'timeout-minutes', 'continue-on-error', 'defaults', 'services', 'container'], `jobs.${id}`)
    if (!job['runs-on']) bad(`jobs.${id}: runs-on is required`)
    const needs = list(job.needs)
    const before = needs.map((n) => visit(n, [...path, id]))
    const ctx: Ctx = { github, needs: Object.fromEntries(needs.map((n, i) => [n, { result: before[i].result, outputs: before[i].outputs }])) }
    const base = String(job.name ?? id)
    if (!allowed(job.if, ctx, { ok: before.every((b) => b.ok) })) return (done[id] = { result: 'skipped', ok: false, outputs: {}, runs: [{ name: base, status: 'skipped', log: [], needs }] })
    const strategy = (job.strategy ?? {}) as Map
    keys(strategy, ['matrix', 'fail-fast'], ['max-parallel'], `jobs.${id}.strategy`)
    const outputs: Ctx = {}
    let stop = false
    const runs = expand(strategy.matrix).map((matrix): Job => {
      const extra = Object.values(matrix)
      const out: Job = { name: extra.length ? `${base} (${extra.join(', ')})` : base, status: 'success', log: [], needs }
      if (stop) return { ...out, status: 'cancelled', log: ['Cancelled because another matrix job failed (fail-fast).'] }
      const steps = runSteps(job, id, { ...ctx, matrix }, files, out)
      for (const [k, v] of Object.entries((job.outputs ?? {}) as Map)) outputs[k] = fill(String(v), { ...ctx, matrix, steps })
      if (out.status === 'failure' && strategy.matrix != null && strategy['fail-fast'] !== false) stop = true
      return out
    })
    const ok = runs.every((r) => r.status === 'success')
    // A later job sees success only if this job and everything before it succeeded.
    return (done[id] = { result: ok ? 'success' : 'failure', ok: ok && before.every((b) => b.ok), outputs, runs })
  }
  return Object.keys(jobs).flatMap((id) => visit(id, []).runs)
}

/** Run every workflow in `files` that listens for the event. */
export function trigger(r: Repo, event: Run['event'], branch: string, base: string, sha: string, files: Files, changed: string[] = [], isTag = false) {
  for (const path of Object.keys(files).filter((p) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p)).sort()) {
    const run: Run = { id: (r.runs?.length ?? 0) + 1, name: path, event, branch, sha: short(sha), status: 'success', jobs: [] }
    try {
      const doc = parseYaml(files[path]) as unknown
      if (!isMap(doc)) bad('the file is not a workflow mapping')
      const d = doc as Map
      keys(d, ['name', 'on', 'jobs'], ['env', 'permissions', 'concurrency', 'defaults', 'run-name'], 'workflow')
      if (d.name) run.name = String(d.name)
      if (!d.on) bad('on is required')
      if (!matches(d.on, event, event === 'pull_request' ? base : branch, changed, isTag)) continue
      run.jobs = runJobs(d, files, { event_name: event, ref_name: branch })
      if (run.jobs.some((j) => j.status === 'failure')) run.status = 'failure'
    } catch (e) {
      run.status = 'failure'
      run.error = `Invalid workflow file: ${path}\n${(e as Error).message}`
    }
    ;(r.runs ??= []).push(run)
  }
}

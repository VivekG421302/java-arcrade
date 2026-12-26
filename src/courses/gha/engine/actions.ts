// A small slice of GitHub Actions: push and pull_request, jobs with needs, run steps.
import { parseYaml } from '../../devops/engine/yaml'
import { allowed, fill, type Ctx } from './expr'
import { short, type Files, type Repo } from './repo'

export interface Job { name: string; status: 'success' | 'failure' | 'skipped' | 'cancelled' | 'waiting'; log: string[]; needs?: string[] }
export interface Run { id: number; name: string; event: 'push' | 'pull_request' | 'workflow_dispatch'; branch: string; sha: string; status: 'success' | 'failure' | 'waiting'; replay?: { files: Files; base: string; ref: string }; jobs: Job[]; error?: string; artifacts?: Record<string, Files> }
export interface Cache { key: string; branch: string; files: Files }
interface Store { approved: boolean; waiting: boolean; protected: Record<string, boolean>; deployed: { env: string; content: string }[]; artifacts: Record<string, Files>; caches: Cache[]; scope: string[]; secrets: Record<string, string>; releases: string[] }
type Env = Record<string, string>
const envOf = (block: unknown, ctx: Ctx): Env => Object.fromEntries(Object.entries((block ?? {}) as Map).map(([k, v]) => [k, fill(String(v), ctx)]))

/** Once any permission is listed, every unlisted one is none. The lab's default is read only. */
export function canWrite(block: unknown): boolean {
  if (block == null || block === 'read-all') return false
  if (block === 'write-all') return true
  if (!isMap(block)) return bad('permissions must be read-all, write-all or a mapping')
  return block.contents === 'write'
}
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

function script(cmd: string, ws: Files, files: Files, node: number, log: string[], shell: { env: Env; write: boolean; releases: string[] }): boolean {
  const [name, ...args] = cmd.replace(/\$\{?(\w+)\}?/g, (m, v) => shell.env[v] ?? m).split(/\s+/)
  const text = args.join(' ').replace(/^["']|["']$/g, '')
  log.push('$ ' + cmd)
  const no = (m: string) => { log.push(m); return false }
  if (name === 'echo') log.push(text)
  else if (name === 'gh' && args[0] === 'release' && args[1] === 'create' && args[2]) {
    if (!shell.env.GH_TOKEN) return no('gh: To use GitHub CLI in a GitHub Actions workflow, set the GH_TOKEN environment variable.')
    if (!shell.write) return no('HTTP 403: Resource not accessible by integration')
    const tag = args[2].replace(/^["']|["']$/g, '')
    if (shell.releases.includes(tag)) return no('a release with the same tag name already exists')
    shell.releases.push(tag)
    log.push(`released ${tag} (pretend)`)
  } else if (cmd === './release.sh') {
    if (ws['release.sh'] == null) return no('./release.sh: No such file or directory (did the job check out the code?)')
    log.push(`deployed: ${(ws['events.txt'] ?? '').trim()}`)
  } else if (cmd === './notify.sh') {
    if (!shell.env.API_KEY) return no('notify.sh: API_KEY is not set')
    log.push(`notifying with key ${shell.env.API_KEY}`)
  }
  else if (cmd === 'false') return false
  else if (name === 'ls') log.push(Object.keys(ws).sort().join('\n'))
  else if (name === 'cat') { if (ws[text] == null) return no(`cat: ${text}: No such file or directory`); log.push(ws[text].trimEnd()) }
  else if (['npm ci', 'npm test', 'npm run build'].includes(cmd) && !ws['package.json']) return no('npm error Could not read package.json (did the job check out the code?)')
  else if (cmd === 'npm ci') {
    log.push(ws['.npm/packages'] ? 'installed from the restored cache' : 'downloaded every package from the registry')
    ws['.npm/packages'] = 'packages\n'
  } else if (cmd === 'npm run build') {
    ws['dist/site.txt'] = files['events.txt'] ?? ''
    log.push('built dist/site.txt')
  } else if (cmd === './deploy.sh') {
    if (ws['deploy.sh'] == null) return no('./deploy.sh: No such file or directory (did the job check out the code?)')
    if (ws['dist/site.txt'] == null) return no('deploy.sh: dist/site.txt: No such file or directory')
    log.push('✓ deployed (pretend)')
  } else if (cmd === 'npm test') {
    const wanted = Number(/"node"\s*:\s*">=(\d+)/.exec(ws['package.json'])?.[1] ?? 0)
    if (node < wanted) return no(`✗ these tests need Node ${wanted} or newer, this job has Node ${node}`)
    const data = (files['events.txt'] ?? '').split('\n')
    const missing = (files['tests/history.test.txt'] ?? '').split('\n').filter((l) => l && !data.includes(l))
    if (missing.length) return no(missing.map((l) => `✗ expected "${l}" in events.txt`).join('\n'))
    log.push('✓ all history checks passed')
  } else return no(`${name}: not simulated here (try echo, cat, ls, gh release create, ./notify.sh, npm ci, npm test, npm run build or ./deploy.sh)`)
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

const under = (ws: Files, path: string) => {
  const dir = path.replace(/^\.\//, '').replace(/\/$/, '')
  return Object.keys(ws).filter((p) => p === dir || p.startsWith(dir + '/')).map((p) => ({ full: p, short: p === dir ? p.split('/').pop()! : p.slice(dir.length + 1) }))
}

/** Returns the step's outputs, or records a failure on the job. */
function action(use: string, input: Map, ws: Files, store: Store, out: Job, later: (() => void)[]): Ctx {
  const name = String(input.name ?? 'artifact')
  const no = (m: string) => { out.log.push(m); out.status = 'failure'; return {} }
  if (use === 'actions/upload-artifact@v7') {
    const found = under(ws, String(input.path ?? ''))
    if (!input.path) return no('Input required and not supplied: path')
    if (!found.length) { out.log.push(`Warning: No files were found with the provided path: ${input.path}. No artifacts will be uploaded.`); return {} }
    if (store.artifacts[name]) return no(`Failed to CreateArtifact: an artifact with this name already exists on the workflow run: ${name}`)
    store.artifacts[name] = Object.fromEntries(found.map((f) => [f.short, ws[f.full]]))
    out.log.push(`Artifact ${name} uploaded (${found.length} file(s))`)
  } else if (use === 'actions/download-artifact@v8') {
    const got = store.artifacts[name]
    if (!input.name) return no('downloading without a name is not simulated here')
    if (!got) return no(`Unable to download artifact(s): Artifact not found for name: ${name}`)
    const dir = String(input.path ?? '').replace(/^\.\/?/, '').replace(/\/$/, '')
    for (const [p, v] of Object.entries(got)) ws[dir ? `${dir}/${p}` : p] = v
    out.log.push(`Downloaded ${name} into ${dir || 'the workspace folder'}`)
  } else if (use === 'actions/cache@v6') {
    const key = String(input.key ?? ''), path = String(input.path ?? '')
    if (!key || !path) return no('cache needs both path and key')
    const seen = store.caches.filter((c) => store.scope.includes(c.branch))
    const exact = seen.find((c) => c.key === key)
    const near = exact ?? [...seen].reverse().find((c) => String(input['restore-keys'] ?? '').split('\n').some((k) => k.trim() && c.key.startsWith(k.trim())))
    if (near) Object.assign(ws, near.files)
    out.log.push(near ? `Cache restored from key: ${near.key}` : `Cache not found for key: ${key}`)
    if (!exact) later.push(() => {
      const files = Object.fromEntries(under(ws, path).map((f) => [f.full, ws[f.full]]))
      if (Object.keys(files).length) { store.caches.push({ key, branch: store.scope[0], files }); out.log.push(`Cache saved with key: ${key}`) }
    })
    return { 'cache-hit': exact ? 'true' : 'false' }
  } else return no(`${use}: this action is not simulated here`)
  return {}
}

/** A local composite action: the job must have checked the code out first. */
function composite(use: string, input: Map, ws: Files, files: Files, node: number, out: Job, shell: { env: Env; write: boolean; releases: string[] }, ctx: Ctx) {
  const dir = use.slice(2).replace(/\/$/, '')
  const text = ws[`${dir}/action.yml`]
  const no = (m: string) => { out.log.push(m); out.status = 'failure' }
  if (text == null) return no(`Can't find 'action.yml' under '${dir}'. Did you forget to run actions/checkout before running your local action?`)
  const doc = parseYaml(text) as unknown as Map
  const runs = (doc?.runs ?? {}) as Map
  if (runs.using !== 'composite' || !Array.isArray(runs.steps)) return no('only composite actions are simulated here: runs.using: composite with a list of steps')
  const inputs = Object.fromEntries(Object.entries((doc.inputs ?? {}) as Map).map(([k, v]) => [k, input[k] ?? (v as Map | null)?.default ?? '']))
  for (const step of runs.steps as Map[]) {
    if (!step.run) return no('only run steps are simulated inside a composite action')
    if (!step.shell) return no(`Required property is missing: shell (${dir}/action.yml)`)
    for (const line of fill(String(step.run), { ...ctx, inputs }).split('\n').map((l) => l.trim()).filter(Boolean)) {
      if (!script(line, ws, files, node, out.log, shell)) { out.log.push('Error: Process completed with exit code 1.'); out.status = 'failure'; return }
    }
  }
}

function runSteps(job: Map, id: string, ctx: Ctx, files: Files, out: Job, store: Store, base: { env: Env; write: boolean }) {
  const steps = Array.isArray(job.steps) && job.steps.length ? job.steps : bad(`jobs.${id}: steps is required`)
  const outputs: Record<string, Ctx> = {}
  const ws: Files = {}
  const later: (() => void)[] = []
  let node = 20                                  // the lab's pretend preinstalled Node
  for (const step of steps as unknown[]) {
    const s = isMap(step) ? step : bad(`jobs.${id}: each step must be a mapping`)
    keys(s, ['name', 'uses', 'run', 'with', 'if', 'id', 'env'], ['shell', 'continue-on-error', 'timeout-minutes', 'working-directory'], `jobs.${id}.steps`)
    if ((s.uses == null) === (s.run == null)) bad(`jobs.${id}: a step needs exactly one of uses or run`)
    const scope: Ctx = { ...ctx, steps: outputs, workspace: ws }
    const env = { ...base.env, ...envOf(s.env, scope) }
    const here = { ...scope, env }
    if (!allowed(s.if, here, { ok: out.status === 'success' })) continue
    if (s.uses) {
      const use = String(s.uses)
      out.log.push(`▶ ${use}`)
      const input = Object.fromEntries(Object.entries((s.with ?? {}) as Map).map(([k, v]) => [k, typeof v === 'string' ? fill(v, here) : v]))
      if (use === 'actions/checkout@v7') Object.assign(ws, files)
      else if (use === 'actions/setup-node@v7') node = Number(String(input['node-version'] ?? node).split('.')[0])
      else if (use.startsWith('./')) composite(use, input, ws, files, node, out, { env, write: base.write, releases: store.releases }, here)
      else {
        const made = action(use, input, ws, store, out, later)
        if (s.id) outputs[String(s.id)] = { outputs: made }
      }
    } else for (const line of fill(String(s.run), here).split('\n').map((l) => l.trim()).filter(Boolean)) {
      const set = /^echo\s+["']?([\w-]+)=(.*?)["']?\s*>>\s*"?\$GITHUB_OUTPUT"?$/.exec(line)
      if (set) {
        out.log.push('$ ' + line)
        if (s.id) (outputs[String(s.id)] ??= { outputs: {} as Ctx }, (outputs[String(s.id)].outputs as Ctx)[set[1]] = set[2])
      } else if (!script(line, ws, files, node, out.log, { env, write: base.write, releases: store.releases })) { out.log.push('Error: Process completed with exit code 1.'); out.status = 'failure'; break }
    }
  }
  if (out.status === 'success') later.forEach((save) => save())     // caches are saved only after success
  return outputs
}

/** A job with `uses` runs the jobs of another workflow file that listens for workflow_call. */
function callWorkflow(job: Map, id: string, ctx: Ctx, files: Files, github: Ctx, store: Store, depth: number): Job[] {
  keys(job, ['name', 'uses', 'with', 'secrets', 'needs', 'if'], ['permissions', 'strategy', 'concurrency'], `jobs.${id} (a job that calls a workflow cannot have runs-on or steps)`)
  if (depth > 1) bad('nested reusable workflows are not simulated here')
  const path = String(job.uses).replace(/^\.\//, '')
  if (!String(job.uses).startsWith('./.github/workflows/')) bad('only workflows in this repository (./.github/workflows/...) are simulated here')
  const doc = parseYaml(files[path] ?? bad(`workflow was not found: ${job.uses}`)) as unknown as Map
  const on = doc?.on
  if (!(isMap(on) ? 'workflow_call' in on : list(on).includes('workflow_call'))) bad(`${path} is not reusable: it has no on.workflow_call`)
  const declared = ((isMap(on) ? (on.workflow_call as Map | null)?.inputs : null) ?? {}) as Record<string, Map>
  const given = (job.with ?? {}) as Map
  for (const k of Object.keys(given)) if (!(k in declared)) bad(`Invalid input, ${k} is not defined in ${path}`)
  for (const [k, v] of Object.entries(declared)) if (v?.required && given[k] == null) bad(`Input ${k} is required, but not provided while calling ${path}`)
  const inputs = Object.fromEntries(Object.entries(declared).map(([k, v]) => [k, given[k] != null ? fill(String(given[k]), ctx) : v?.default ?? '']))
  const secrets = job.secrets === 'inherit' ? store.secrets : envOf(job.secrets, ctx)
  return runJobs(doc, files, github, { ...store, secrets }, inputs, depth + 1)
}

function runJobs(doc: Map, files: Files, github: Ctx, store: Store, inputs: Ctx = {}, depth = 0): Job[] {
  const jobs = isMap(doc.jobs) ? doc.jobs : bad('jobs is required')
  const done: Record<string, { result: string; ok: boolean; outputs: Ctx; runs: Job[] }> = {}
  const visit = (id: string, path: string[]): (typeof done)[string] => {
    if (done[id]) return done[id]
    if (path.includes(id)) bad(`circular dependency in needs: ${[...path, id].join(' → ')}`)
    const j = jobs[id]
    if (!isMap(j)) bad(path.length ? `job '${path[path.length - 1]}' needs unknown job '${id}'` : `job '${id}' is empty`)
    const job = j as Map
    if (job.uses != null) {
      const needs = list(job.needs)
      const before = needs.map((n) => visit(n, [...path, id]))
      const ctx: Ctx = { github, inputs, secrets: store.secrets, needs: Object.fromEntries(needs.map((n, i) => [n, { result: before[i].result, outputs: before[i].outputs }])) }
      const base = String(job.name ?? id)
      const runs: Job[] = allowed(job.if, ctx, { ok: before.every((b) => b.ok) })
        ? callWorkflow(job, id, ctx, files, github, store, depth).map((r) => ({ ...r, name: `${base} / ${r.name}` }))
        : [{ name: base, status: 'skipped', log: [], needs }]
      const ok = runs.every((r) => r.status === 'success')
      return (done[id] = { result: ok ? 'success' : 'failure', ok: ok && before.every((b) => b.ok), outputs: {}, runs })
    }
    keys(job, ['name', 'runs-on', 'needs', 'steps', 'if', 'strategy', 'outputs', 'env', 'permissions', 'environment'], ['uses', 'with', 'secrets', 'concurrency', 'timeout-minutes', 'continue-on-error', 'defaults', 'services', 'container'], `jobs.${id}`)
    if (!job['runs-on']) bad(`jobs.${id}: runs-on is required`)
    const needs = list(job.needs)
    const before = needs.map((n) => visit(n, [...path, id]))
    const ctx: Ctx = { github, inputs, secrets: { ...store.secrets, GITHUB_TOKEN: github.token }, needs: Object.fromEntries(needs.map((n, i) => [n, { result: before[i].result, outputs: before[i].outputs }])) }
    const base = String(job.name ?? id)
    if (!allowed(job.if, ctx, { ok: before.every((b) => b.ok) })) return (done[id] = { result: 'skipped', ok: false, outputs: {}, runs: [{ name: base, status: 'skipped', log: [], needs }] })
    const strategy = (job.strategy ?? {}) as Map
    keys(strategy, ['matrix', 'fail-fast'], ['max-parallel'], `jobs.${id}.strategy`)
    const outputs: Ctx = {}
    let stop = false
    const env = job.environment == null ? '' : String(isMap(job.environment) ? job.environment.name : job.environment)
    if (env && store.protected[env] && !store.approved) {
      store.waiting = true
      return (done[id] = { result: '', ok: false, outputs: {}, runs: [{ name: base, status: 'waiting', log: [`Waiting for review: ${env} requires approval.`], needs }] })
    }
    const runs = expand(strategy.matrix).map((matrix): Job => {
      const extra = Object.values(matrix)
      const out: Job = { name: extra.length ? `${base} (${extra.join(', ')})` : base, status: 'success', log: [], needs }
      if (stop) return { ...out, status: 'cancelled', log: ['Cancelled because another matrix job failed (fail-fast).'] }
      const steps = runSteps(job, id, { ...ctx, matrix }, files, out, store, {
        env: { ...envOf(doc.env, { ...ctx, matrix }), ...envOf(job.env, { ...ctx, matrix }) },
        write: canWrite(job.permissions ?? doc.permissions),
      })
      // GitHub redacts secret values in logs.
      for (const v of [...Object.values(store.secrets), String(github.token)]) if (v) out.log = out.log.map((l) => l.split(v).join('***'))
      for (const [k, v] of Object.entries((job.outputs ?? {}) as Map)) outputs[k] = fill(String(v), { ...ctx, matrix, steps })
      if (out.status === 'failure' && strategy.matrix != null && strategy['fail-fast'] !== false) stop = true
      if (env && out.status === 'success') store.deployed.push({ env, content: out.log.filter((l) => l.startsWith('deployed: ')).join('; ') })
      return out
    })
    const ok = runs.every((r) => r.status === 'success')
    // A later job sees success only if this job and everything before it succeeded.
    return (done[id] = { result: ok ? 'success' : 'failure', ok: ok && before.every((b) => b.ok), outputs, runs })
  }
  return Object.keys(jobs).flatMap((id) => visit(id, []).runs)
}

/** Approving starts the waiting run again with the gate open. */
export function approve(r: Repo, id: number): string {
  const run = r.runs?.find((x) => x.id === id && x.status === 'waiting') ?? bad(`run ${id} is not waiting for approval`)
  const { files, base, ref } = run.replay!
  const only = { ...Object.fromEntries(Object.entries(files).filter(([p]) => !p.startsWith('.github/workflows/'))) }
  const path = Object.keys(files).find((p) => p.startsWith('.github/workflows/') && (files[p].includes(`name: ${run.name}`) || p === run.name))!
  const at = r.runs!.indexOf(run)
  trigger(r, run.event, ref, base, run.sha, { ...only, [path]: files[path] }, [path], false, true)
  const again = r.runs!.pop()
  if (again) r.runs![at] = { ...again, id }
  return `Approved run ${id}`
}

/** Run every workflow in `files` that listens for the event. */
export function trigger(r: Repo, event: Run['event'], branch: string, base: string, sha: string, files: Files, changed: string[] = [], isTag = false, approved = false) {
  for (const path of Object.keys(files).filter((p) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p)).sort()) {
    const run: Run = { id: (r.runs?.length ?? 0) + 1, name: path, event, branch, sha: short(sha), status: 'success', jobs: [] }
    try {
      const doc = parseYaml(files[path]) as unknown
      if (!isMap(doc)) bad('the file is not a workflow mapping')
      const d = doc as Map
      keys(d, ['name', 'on', 'jobs', 'env', 'permissions'], ['concurrency', 'defaults', 'run-name'], 'workflow')
      if (d.name) run.name = String(d.name)
      if (!d.on) bad('on is required')
      if (!matches(d.on, event, event === 'pull_request' ? base : branch, changed, isTag)) continue
      const store: Store = { approved, waiting: false, protected: r.environments ?? {}, deployed: (r.deployments ??= []), artifacts: (run.artifacts = {}), caches: (r.caches ??= []), scope: [branch, base, 'main'], secrets: r.secrets ?? {}, releases: (r.releases ??= []) }
      run.jobs = runJobs(d, files, { event_name: event, ref_name: branch, token: 'ghs_pretend_token' }, store)
      if (run.jobs.some((j) => j.status === 'failure')) run.status = 'failure'
      else if (store.waiting) { run.status = 'waiting'; run.replay = { files, base, ref: branch } }
    } catch (e) {
      run.status = 'failure'
      run.error = `Invalid workflow file: ${path}\n${(e as Error).message}`
    }
    ;(r.runs ??= []).push(run)
  }
}

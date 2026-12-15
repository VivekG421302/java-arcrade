// The pipeline runner: reads .github/workflows/*.yml from a pushed commit and runs its jobs the way GitHub Actions would, in order, stopping a job at its
// first failing step and skipping every job that needs it. What each step finds comes from the code in the commit (see bugsOf in ci.ts).
import { parseYaml, type Y } from './yaml'
import { httpRequest } from './app'
import { bugsOf, ci, failingTests, imageRef, shortSha, vulnerableDeps, type Commit, type Job, type Run, type Step } from './ci'
import { hooks, type World } from './world'

const obj = (v: Y | undefined): { [k: string]: Y } => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {})
const arr = (v: Y | undefined): Y[] => (Array.isArray(v) ? v : [])
const str = (v: Y | undefined) => (v === undefined || v === null ? '' : String(v))

interface Ctx {
  w: World; commit: Commit; env: Record<string, string>
  jobs: Record<string, Job>; steps: Record<string, Record<string, string>>
  loggedIn: boolean; prevTag: string; secs: number
}

/** `${{ ... }}`: secrets, step outputs, job outputs, github.sha, env. */
function expand(s: string, ctx: Ctx): string {
  return s.replace(/\$\{\{\s*([^}]+?)\s*\}\}/g, (_m, e: string) => {
    let m: RegExpExecArray | null
    if ((m = /^secrets\.(\w+)$/.exec(e))) return ci(ctx.w).secrets[m[1]] ?? ''
    if ((m = /^steps\.(\w+)\.outputs\.(\w+)$/.exec(e))) return ctx.steps[m[1]]?.[m[2]] ?? ''
    if ((m = /^needs\.([\w-]+)\.outputs\.(\w+)$/.exec(e))) return ctx.jobs[m[1]]?.outputs[m[2]] ?? ''
    if (e === 'github.sha') return ctx.commit.sha
    if (e === 'github.ref_name') return 'main'
    if ((m = /^env\.(\w+)$/.exec(e))) return ctx.env[m[1]] ?? ''
    return ''
  })
}
const mask = (w: World, line: string) => { let l = line; for (const v of Object.values(ci(w).secrets)) if (v.length >= 3) l = l.split(v).join('***'); return l }

const BASE_TESTS = 14
function mvnVerify(ctx: Ctx): { ok: boolean; log: string[] } {
  const tree = ctx.commit.tree
  const tests = Object.entries(tree).filter(([p]) => /^src\/test\//.test(p)).reduce((n, [, c]) => n + (c.match(/@Test/g)?.length ?? 0), BASE_TESTS - 1)
  const bad = failingTests(tree)
  ctx.secs += 72
  const log = ['[INFO] Scanning for projects...', '[INFO] --- maven-surefire-plugin:3.2.5:test (default-test) @ shop-app ---', '[INFO] Running com.shop.OrderServiceTest']
  if (!bad.length) return { ok: true, log: [...log, `[INFO] Tests run: ${tests}, Failures: 0, Errors: 0, Skipped: 0`, '[INFO] Testcontainers: started postgres:16-alpine, all migrations applied', '[INFO] BUILD SUCCESS'] }
  return { ok: false, log: [...log, `[ERROR] Tests run: ${tests}, Failures: ${bad.length}, Errors: 0, Skipped: 0, Time elapsed: 0.04 s <<< FAILURE!`, `[ERROR] ${bad[0].split('/').pop()?.replace('.java', '')}.shouldNeverPass:12 expected: <true> but was: <false>`, '[ERROR] Failed to execute goal org.apache.maven.plugins:maven-surefire-plugin:3.2.5:test (default-test) on project shop-app: There are test failures.', '[INFO] BUILD FAILURE', 'Error: Process completed with exit code 1.'] }
}

/** Server-side commands of a deploy step: `export` lines first, then the script, stopping at the first failure (set -e). */
async function onServer(ctx: Ctx, lines: string[], env: Record<string, string>): Promise<{ ok: boolean; log: string[] }> {
  if (!hooks.serverExec) return { ok: false, log: ['Error: the production server is not reachable from this simulator'] }
  const r = await hooks.serverExec(ctx.w, lines, env)
  return { ok: r.ok, log: r.out }
}

export function currentProdTag(w: World): string {
  const c = w.x.docker?.containers.find((x) => x.labels?.['com.docker.compose.service'] === 'app')
  return c?.image.includes(':') ? c.image.slice(c.image.lastIndexOf(':') + 1) : ''
}

async function smoke(ctx: Ctx, script: string): Promise<{ ok: boolean; log: string[] }> {
  const url = /https?:\/\/[^\s"']+/.exec(script)?.[0] ?? ''
  const log: string[] = []
  for (let i = 1; i <= 5; i++) {
    const r = httpRequest(ctx.w, 'local', url)
    ctx.secs += 10; ctx.w.clock += 10
    if (r.kind === 'ok' && r.status === 200) { log.push(`$ curl -fsS ${url}`, r.body); return { ok: true, log } }
    log.push(`curl: (22) The requested URL returned error: ${r.kind === 'ok' ? r.status : 'connection failed'} (attempt ${i}/5)`)
  }
  log.push('SMOKE TEST FAILED — rolling back')
  const diag = await onServer(ctx, ['docker compose logs app --tail 20'], {})
  log.push(...diag.log)
  if (ctx.prevTag) {
    const back = await onServer(ctx, ['docker compose up -d app'], { IMAGE_TAG: ctx.prevTag })
    log.push(`ssh deploy@*** "docker compose up -d app  # points at previous tag ${ctx.prevTag}"`, ...back.log)
  }
  log.push('Error: Process completed with exit code 1.')
  return { ok: false, log }
}

async function runScript(ctx: Ctx, script: string): Promise<{ ok: boolean; log: string[]; outputs: Record<string, string> }> {
  const outputs: Record<string, string> = {}
  if (/for i in/.test(script) && /curl -fsS/.test(script)) { const r = await smoke(ctx, script); return { ...r, outputs } }
  const log: string[] = []
  for (const raw of script.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))) {
    const line = expand(raw, ctx)
    if (/\bmvn\b/.test(line)) { const r = mvnVerify(ctx); log.push(`$ ${line}`, ...r.log); if (!r.ok) return { ok: false, log, outputs }; continue }
    if (/trivy/.test(line)) {
      const v = vulnerableDeps(ctx.commit.tree); ctx.secs += 25
      log.push(`$ ${line}`)
      if (v.length) { log.push(`pom.xml (maven)`, `Total: 1 (HIGH: 0, CRITICAL: 1)`, `│ ${v[0]} │`, 'Error: Process completed with exit code 1.'); return { ok: false, log, outputs } }
      log.push('Total: 0 (HIGH: 0, CRITICAL: 0)'); continue
    }
    let m: RegExpExecArray | null
    if ((m = /^echo\s+"?(\w+)=(.*?)"?\s*>>\s*"?\$GITHUB_OUTPUT"?$/.exec(line))) { outputs[m[1]] = m[2].replace(/\$\(git rev-parse --short HEAD\)/g, shortSha(ctx.commit.sha)).replace(/"$/, ''); log.push(`$ echo "${m[1]}=${outputs[m[1]]}" >> "$GITHUB_OUTPUT"`); continue }
    if ((m = /^docker build -t\s+"?([^"\s]+)"?\s+\./.exec(line))) {
      ctx.secs += 41
      log.push(`$ ${line}`)
      if (!ctx.commit.tree.Dockerfile) { log.push('ERROR: failed to read dockerfile: open Dockerfile: no such file or directory', 'Error: Process completed with exit code 1.'); return { ok: false, log, outputs } }
      log.push(`Successfully tagged ${m[1]}`); continue
    }
    if ((m = /^docker push\s+"?([^"\s]+)"?/.exec(line))) {
      log.push(`$ ${line}`)
      if (!ctx.loggedIn) { log.push('denied: requested access to the resource is denied', 'Error: Process completed with exit code 1.'); return { ok: false, log, outputs } }
      const tag = m[1].slice(m[1].lastIndexOf(':') + 1)
      ci(ctx.w).registry[tag] = { tag, sha: ctx.commit.sha, bugs: bugsOf(ctx.commit.tree), at: ctx.w.clock }
      log.push(`The push refers to repository [${m[1].slice(0, m[1].lastIndexOf(':'))}]`, `${tag}: digest: sha256:${ctx.commit.sha.slice(0, 40)} size: 1573`); continue
    }
    log.push(`$ ${line}`)
  }
  return { ok: true, log, outputs }
}

async function runStep(ctx: Ctx, step: { [k: string]: Y }, index: number): Promise<{ s: Step; outputs: Record<string, string> }> {
  const uses = str(step.uses), withs = obj(step.with)
  const name = str(step.name) || (uses ? `Run ${uses}` : `Run ${str(step.run).split('\n')[0].slice(0, 40)}`)
  const mk = (ok: boolean, log: string[], outputs: Record<string, string> = {}) => ({ s: { name, ok, log: log.map((l) => mask(ctx.w, l)) }, outputs })
  void index
  if (/^actions\/checkout/.test(uses)) { ctx.secs += 3; return mk(true, [`Syncing repository: learner/shop-app`, `HEAD is now at ${shortSha(ctx.commit.sha)} ${ctx.commit.msg}`]) }
  if (/^actions\/setup-java/.test(uses)) { ctx.secs += 5; return mk(true, ['Resolved Java 17.0.13+11 from tool-cache', 'Maven cache restored']) }
  if (/^docker\/login-action/.test(uses)) {
    const user = expand(str(withs.username), ctx), pw = expand(str(withs.password), ctx)
    if (!user || !pw) return mk(false, ['Error: Username and password required'])
    ctx.loggedIn = true; ctx.secs += 2
    return mk(true, [`Logging into ${str(withs.registry)}...`, 'Login Succeeded!'])
  }
  if (/^appleboy\/ssh-action/.test(uses)) {
    const host = expand(str(withs.host), ctx), key = expand(str(withs.key), ctx)
    if (!key) return mk(false, [`Error: can't connect without a private key: ssh: no key found`])
    if (!host) return mk(false, ['Error: dial tcp: missing address'])
    ctx.prevTag = currentProdTag(ctx.w)
    const script = expand(str(withs.script), ctx).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l !== 'set -e').map((l) => l.replace(/\s+#.*$/, ''))
    const lines = script.map((l) => l.replace(/\$IMAGE\b/g, ctx.env.IMAGE ?? '').replace(/\$\{IMAGE\}/g, ctx.env.IMAGE ?? ''))
    ctx.secs += 20
    const r = await onServer(ctx, lines, { IMAGE_TAG: ctx.jobs.build?.outputs.tag ?? '' })
    return mk(r.ok, [`======= CLI Version Information =======`, `drone-ssh 1.7.5`, ...r.log, ...(r.ok ? ['==============================================', '✅ Successfully executed commands to all host.'] : ['Error: Process exited with status 1'])])
  }
  if (step.run !== undefined) {
    const r = await runScript(ctx, str(step.run))
    return mk(r.ok, r.log, r.outputs)
  }
  return mk(true, [`Run ${uses || name}`])
}

/** Runs one workflow file against a commit. Returns the finished run (also stored in ci(w).runs). */
export async function runWorkflow(w: World, file: string, text: string, commit: Commit): Promise<Run | { err: string }> {
  let doc: { [k: string]: Y }
  try { doc = obj(parseYaml(text)) } catch (e) { return { err: `${file}: ${(e as Error).message}` } }
  const on = doc.on ?? doc['true' as string]
  const push = obj(obj(on).push)
  const branches = arr(push.branches).map(String)
  if (on === undefined || (typeof on === 'object' && !Array.isArray(on) && !('push' in obj(on)))) return { err: 'not triggered' }
  if (branches.length && !branches.includes('main')) return { err: 'not triggered' }
  const jobsRaw = obj(doc.jobs)
  if (!Object.keys(jobsRaw).length) return { err: `${file}: no jobs defined` }
  const s = ci(w)
  const ctx: Ctx = { w, commit, env: Object.fromEntries(Object.entries(obj(doc.env)).map(([k, v]) => [k, str(v)])), jobs: {}, steps: {}, loggedIn: false, prevTag: '', secs: 0 }
  const order: string[] = [], seen = new Set<string>()
  const visit = (n: string) => { if (seen.has(n) || !jobsRaw[n]) return; seen.add(n); const needs = obj(jobsRaw[n]).needs; for (const d of (Array.isArray(needs) ? needs : needs ? [needs] : []).map(String)) visit(d); order.push(n) }
  Object.keys(jobsRaw).forEach(visit)
  const jobs: Job[] = []
  const started = w.clock
  for (const jn of order) {
    const j = obj(jobsRaw[jn])
    const needs = (Array.isArray(j.needs) ? j.needs : j.needs ? [j.needs] : []).map(String)
    const job: Job = { name: jn, conclusion: 'success', steps: [], outputs: {}, secs: 0 }
    if (needs.some((n) => ctx.jobs[n]?.conclusion !== 'success')) { job.conclusion = 'skipped'; ctx.jobs[jn] = job; jobs.push(job); continue }
    ctx.loggedIn = false
    const before = ctx.secs
    const stepOutputs: Record<string, Record<string, string>> = {}
    let failed = false
    const steps = arr(j.steps).map((x) => obj(x))
    for (let i = 0; i < steps.length; i++) {
      if (failed) { job.steps.push({ name: str(steps[i].name) || str(steps[i].uses) || str(steps[i].run).split('\n')[0], ok: false, skipped: true, log: [] }); continue }
      ctx.steps = stepOutputs
      const r = await runStep(ctx, steps[i], i)
      job.steps.push(r.s)
      const id = str(steps[i].id)
      if (id) stepOutputs[id] = r.outputs
      if (!r.s.ok) { failed = true; job.conclusion = 'failure' }
    }
    // job outputs: `tag: steps.meta.outputs.tag` or the `${{ }}` form
    for (const [k, v] of Object.entries(obj(j.outputs))) { const raw = str(v); job.outputs[k] = expand(/^\$\{\{/.test(raw) ? raw : `\${{ ${raw} }}`, { ...ctx, steps: stepOutputs }) }
    job.secs = Math.max(1, ctx.secs - before)
    w.clock += job.secs
    ctx.jobs[jn] = job; jobs.push(job)
  }
  const run: Run = { id: s.runs.length + 1, workflow: str(doc.name) || file, sha: commit.sha, msg: commit.msg, branch: 'main', conclusion: jobs.every((x) => x.conclusion !== 'failure') ? 'success' : 'failure', jobs, at: started, secs: ctx.secs }
  s.runs.push(run)
  return run
}

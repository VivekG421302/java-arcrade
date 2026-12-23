import { Apim, CloudHub, compileApp, Database, type CloudState, Runtime, Shell, Vfs, type App, type FileRun, type HttpResult, type MqRun, type Problem, makeProject, makeServer, drawnDb, snapDb } from '../engine'
import { HOME, type Lab } from '../labs'

export interface CheckResult { ok: boolean; msg: string }
export interface Last { kind: 'http' | 'file' | 'mq'; label: string; res: HttpResult | FileRun | MqRun }
export interface Session {
  lab: Lab; local: Vfs; server: Vfs; rt: Runtime; shell: Shell
  /** API Manager: policies, client apps and contracts. The learner edits it in the API Manager tab; the lab checks use a copy. */
  apim: Apim
  /** The in-memory database behind <db:config>. Its data is saved with the lab; lab checks start from the lab's own data instead. */
  db: Database
  term: { t: 'in' | 'out'; s: string }[]
  transfer: string[]
  last: Last | null
  checks: (CheckResult | null)[]
  app: App | null; problems: Problem[]
  open: string[]; active: string
  goto: { line: number; n: number } | null
  hintsShown: number
  /** Current folders of the transfer pane, kept here so they survive switching tabs. */
  tx: { l: string; r: string; ls: string | null; rs: string | null }
}
const KEY = (id: string) => `mulelab:v1:${id}`

export function createSession(lab: Lab, notify: () => void): Session {
  let local: Vfs, server: Vfs, checks: (CheckResult | null)[] = lab.steps.map(() => null), saved: { active?: string; open?: string[]; apim?: ConstructorParameters<typeof Apim>[0]; db?: ConstructorParameters<typeof Database>[0]; cloud?: CloudState } = {}
  try {
    const raw = localStorage.getItem(KEY(lab.id))
    if (raw) { const j = JSON.parse(raw); local = Vfs.fromJSON(j.local); server = Vfs.fromJSON(j.server); checks = j.checks ?? checks; saved = j }
  } catch { /* start fresh */ }
  local ??= makeProject(lab); server ??= makeServer(lab)
  const apim = new Apim(saved.apim ?? lab.apim)
  const db = new Database(saved.db ?? cloneDb(lab))
  drawnDb.set(db, snapDb(db))   // the Database tab animates changes from here on
  const rt = new Runtime(lab.queues, apim, db, new CloudHub(lab.cloud, saved.cloud))
  const s = {
    lab, local, server, rt, apim, db, term: [{ t: 'out', s: `Lab terminal for "${lab.title}". Type help to see the commands.` }], transfer: [], last: null, checks,
    app: null, problems: [], open: saved.open?.filter((f) => local.exists(f)) ?? [lab.openFile], active: saved.active && local.exists(saved.active) ? saved.active : lab.openFile, goto: null, hintsShown: 0, tx: { l: `${HOME}/samples`, r: '/srv/mule', ls: null, rs: null },
  } as unknown as Session
  if (!s.open.includes(s.active)) s.open.push(s.active)
  s.shell = new Shell({
    local, server, rt,
    openEditor: (p) => { if (!s.open.includes(p)) s.open.push(p); s.active = p; notify() },
    deploy: () => deploy(s), stop: () => { rt.stop(); notify() },
    changed: () => { refresh(s); save(s); notify() },
    onHttp: (r, label) => { s.last = { kind: 'http', label, res: r }; if (lab.db) save(s); notify() },
    onRuns: (runs) => { s.last = { kind: 'file', label: runs[runs.length - 1].file, res: runs[runs.length - 1] }; notify() },
  }, lab.root)
  refresh(s)
  return s
}

/** A private copy of the lab's starting tables, so nothing a learner or a check does can change the lab definition. */
export const cloneDb = (lab: Lab) => new Database(lab.db ?? {}).snapshot()
export function resetDb(s: Session) { s.db.tables = cloneDb(s.lab); s.db.log = []; s.db.up = true; save(s) }
export function refresh(s: Session) { s.app = compileApp(s.local, s.lab.root); s.problems = s.app.problems }
export function deploy(s: Session) { const r = s.rt.deploy(s.local, s.lab.root, s.server); refresh(s); return r }
export function save(s: Session) {
  try { localStorage.setItem(KEY(s.lab.id), JSON.stringify({ local: s.local.toJSON(), server: s.server.toJSON(), checks: s.checks, open: s.open, active: s.active, apim: s.apim.snapshot(), db: s.lab.db ? s.db.snapshot() : undefined, cloud: s.lab.cloud ? s.rt.cloud.snapshot() : undefined })) } catch { /* storage full or blocked */ }
}
export function resetLab(labId: string) { try { localStorage.removeItem(KEY(labId)) } catch { /* ignore */ } }

/** Runs every step of the lab on a fresh runtime with the learner's current project, so the learner's own session is not disturbed. */
export function runChecks(s: Session): CheckResult[] {
  const rt = new Runtime(s.lab.queues, s.apim.clone(), new Database(cloneDb(s.lab)), s.rt.cloud.clone()), project = s.local.clone(), server = makeServer(s.lab)
  const d = rt.deploy(project, s.lab.root, server)
  return s.lab.steps.map((st) => { try { return st.check({ rt, server, project, deployed: d.ok }) } catch (e) { return { ok: false, msg: `The check could not run: ${(e as Error).message}` } } })
}
export function applySolution(s: Session) {
  for (const [p, c] of Object.entries(s.lab.solution)) s.local.write(p, c)
  s.lab.solveApim?.(s.apim)
  if (s.lab.solveCli) { // start the platform from the lab's own state, then type the solution commands into the terminal
    const fresh = new CloudHub(s.lab.cloud); s.rt.cloud.apps = fresh.apps; s.rt.cloud.conf = {}; s.rt.cloud.clock = fresh.clock
    s.lab.solveCli((line) => { const out = s.shell.run(line).out; s.term.push({ t: 'in', s: line }, { t: 'out', s: out }); return out })
  }
  refresh(s); save(s)
}
export const projectFiles = (s: Session) => s.local.allFiles(s.lab.root).filter((f) => !f.includes('/target/'))
export const langOf = (p: string): 'xml' | 'yaml' | 'text' => (p.endsWith('.xml') ? 'xml' : /\.ya?ml$/.test(p) ? 'yaml' : 'text')
export { HOME }

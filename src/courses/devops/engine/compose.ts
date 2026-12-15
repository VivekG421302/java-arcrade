// Docker Compose (Stage 5): reads docker-compose.yml + .env, resolves ${VARS}, validates, and turns the file into networks, volumes,
// images and containers on the model in docker.ts. Start-up order follows depends_on; `condition: service_healthy` really waits (simulated seconds).
import { parseYaml, dumpYaml, type Y } from './yaml'
import { base, join, mkdirp, resolvePath } from './fs'
import { buildImage, dockerListeners, dk, findImage, healthOf, nextId, parseMem, pullImage, settleDocker, startContainer, type DContainer, type DMount } from './docker'
import type { CmdCtx } from './shellTypes'
import type { World } from './world'

export interface CPort { published: number; target: number }
export interface CVol { type: 'bind' | 'volume'; source: string; target: string; ro: boolean }
export interface CDep { name: string; condition: 'service_started' | 'service_healthy' | 'service_completed_successfully' }
export interface CHealth { test: string[]; interval: number; timeout: number; retries: number; startPeriod: number }
export interface CSvc {
  name: string; image?: string; build?: { context: string; dockerfile: string }; ports: CPort[]; env: Record<string, string>; vols: CVol[]
  nets: string[]; deps: CDep[]; health?: CHealth; restart: string; mem: number; pull: string
}
export interface CProject { name: string; dir: string; file: string; services: Record<string, CSvc>; volumes: string[]; networks: string[]; warnings: string[] }

export const PROJECT_LABEL = 'com.docker.compose.project'
export const SERVICE_LABEL = 'com.docker.compose.service'
const FILES = ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml']

const obj = (v: Y | undefined): { [k: string]: Y } => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {})
const arr = (v: Y | undefined): Y[] => (Array.isArray(v) ? v : [])

function seconds(v: Y | undefined, d: number): number {
  if (v === undefined || v === null) return d
  if (typeof v === 'number') return v
  let t = 0
  for (const m of String(v).matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)) t += Number(m[1]) * ({ ms: 0.001, s: 1, m: 60, h: 3600 } as Record<string, number>)[m[2]]
  return t || d
}

/** `.env` lines: KEY=value, optional quotes, # comments. */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const l of text.split('\n')) {
    const m = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(l)
    if (!m || l.trim().startsWith('#')) continue
    out[m[1]] = m[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1')
  }
  return out
}

export function loadProject(c: CmdCtx, dir: string, o: { file?: string; name?: string; envFile?: string }): { project: CProject } | { err: string[] } {
  const fs = c.fs
  const fileAbs = o.file ? c.abs(o.file) : FILES.map((f) => join(dir, f)).find((p) => fs[p]?.type === 'file')
  if (!fileAbs || !fs[fileAbs]) return { err: [o.file ? `open ${o.file}: no such file or directory` : 'no configuration file provided: not found'] }
  const envText = fs[o.envFile ? c.abs(o.envFile) : join(dir, '.env')]?.content ?? ''
  const vars = { ...parseEnvFile(envText), ...Object.fromEntries(Object.entries(c.env).filter(([k]) => !/^[?0-9]/.test(k))) }
  const warnings: string[] = [], errs: string[] = []
  const warned = new Set<string>()
  // ${VAR}, ${VAR:-default}, ${VAR-default}, ${VAR:?message}, $VAR and $$ (a literal dollar)
  const interp = (s: string): string => s.replace(/\$\$|\$\{([A-Za-z_]\w*)(?:(:?[-?])([^}]*))?\}|\$([A-Za-z_]\w*)/g, (m, braced: string | undefined, op: string | undefined, arg: string | undefined, bare: string | undefined) => {
    if (m === '$$') return '$'
    const name = braced ?? bare!
    const v = vars[name]
    const empty = v === undefined || (op?.startsWith(':') && v === '')
    if (op?.endsWith('?') && empty) { errs.push(`required variable ${name} is missing a value${arg ? `: ${arg}` : ''}`); return '' }
    if (op?.endsWith('-') && empty) return arg ?? ''
    if (v === undefined) { if (!warned.has(name)) { warned.add(name); warnings.push(`The "${name}" variable is not set. Defaulting to a blank string.`) } return '' }
    return v
  })
  const walk = (v: Y): Y => (typeof v === 'string' ? interp(v) : Array.isArray(v) ? v.map(walk) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v)

  let raw: Y
  try { raw = parseYaml(fs[fileAbs].content ?? '') } catch (e) { return { err: [(e as Error).message] } }
  const doc = obj(walk(raw))
  if (errs.length) return { err: errs }
  const svcs = obj(doc.services)
  if (!Object.keys(svcs).length) return { err: ['no service selected'] }
  const name = (o.name ?? (typeof doc.name === 'string' ? doc.name : base(dir))).toLowerCase().replace(/[^a-z0-9_-]/g, '')
  const declaredVols = Object.keys(obj(doc.volumes)), declaredNets = Object.keys(obj(doc.networks))
  const services: Record<string, CSvc> = {}
  const bad = (m: string) => ({ err: [`${m}: invalid compose project`] })
  for (const [sn, sv0] of Object.entries(svcs)) {
    const sv = obj(sv0)
    const s: CSvc = { name: sn, ports: [], env: {}, vols: [], nets: [], deps: [], restart: typeof sv.restart === 'string' ? sv.restart : 'no', mem: 0, pull: typeof sv.pull_policy === 'string' ? sv.pull_policy : '' }
    if (typeof sv.image === 'string') s.image = sv.image
    if (sv.build !== undefined && sv.build !== null) {
      const b = typeof sv.build === 'string' ? { context: sv.build } : obj(sv.build)
      const ctx = String(b.context ?? '.')
      s.build = { context: resolvePath(ctx, dir, '/'), dockerfile: String((b as { dockerfile?: string }).dockerfile ?? 'Dockerfile') }
    }
    if (!s.image && !s.build) return bad(`service "${sn}" has neither an image nor a build context specified`)
    for (const p of arr(sv.ports)) {
      if (p !== null && typeof p === 'object' && !Array.isArray(p)) { s.ports.push({ target: Number(p.target), published: Number(p.published ?? p.target) }); continue }
      const parts = String(p).replace(/\/(tcp|udp)$/, '').split(':')
      const target = Number(parts[parts.length - 1]), published = Number(parts.length > 1 ? parts[parts.length - 2] : parts[0])
      if (!target || !published) return { err: [`invalid containerPort: ${String(p)}`] }
      s.ports.push({ published, target })
    }
    const env = sv.environment
    if (Array.isArray(env)) for (const e of env) { const i = String(e).indexOf('='); if (i < 0) s.env[String(e)] = vars[String(e)] ?? ''; else s.env[String(e).slice(0, i)] = String(e).slice(i + 1) }
    else for (const [k, v] of Object.entries(obj(env))) s.env[k] = v === null ? '' : String(v)
    for (const f of (typeof sv.env_file === 'string' ? [sv.env_file] : arr(sv.env_file)).map(String)) {
      const ef = fs[f.startsWith('/') ? f : join(dir, f)]
      if (!ef) return { err: [`env file ${join(dir, f)} not found: stat ${join(dir, f)}: no such file or directory`] }
      s.env = { ...parseEnvFile(ef.content ?? ''), ...s.env }
    }
    for (const v of arr(sv.volumes)) {
      const str = typeof v === 'string' ? v : `${obj(v).source ?? ''}:${obj(v).target ?? ''}`
      const [src, dst, mode] = str.split(':')
      if (!dst) return bad(`service "${sn}" has an invalid volume "${str}"`)
      if (/^[./~]/.test(src)) s.vols.push({ type: 'bind', source: resolvePath(src, dir, '/'), target: dst, ro: mode === 'ro' })
      else {
        if (!declaredVols.includes(src)) return bad(`service "${sn}" refers to undefined volume ${src}`)
        s.vols.push({ type: 'volume', source: src, target: dst, ro: mode === 'ro' })
      }
    }
    const nets = Array.isArray(sv.networks) ? sv.networks.map(String) : Object.keys(obj(sv.networks))
    s.nets = nets.length ? nets : ['default']
    for (const n of s.nets) if (n !== 'default' && !declaredNets.includes(n)) return bad(`service "${sn}" refers to undefined network ${n}`)
    if (Array.isArray(sv.depends_on)) s.deps = sv.depends_on.map((d) => ({ name: String(d), condition: 'service_started' as const }))
    else for (const [dn, d] of Object.entries(obj(sv.depends_on))) s.deps.push({ name: dn, condition: (String(obj(d).condition ?? 'service_started') as CDep['condition']) })
    const hc = obj(sv.healthcheck)
    if (Object.keys(hc).length && hc.disable !== true) {
      const t = hc.test
      const test = typeof t === 'string' ? ['CMD-SHELL', t] : arr(t).map(String)
      s.health = { test, interval: seconds(hc.interval, 30), timeout: seconds(hc.timeout, 30), retries: Number(hc.retries ?? 3), startPeriod: seconds(hc.start_period, 0) }
    }
    const lim = obj(obj(obj(sv.deploy).resources).limits).memory ?? sv.mem_limit
    if (lim !== undefined && lim !== null) s.mem = parseMem(String(lim)) ?? 0
    services[sn] = s
  }
  for (const s of Object.values(services)) for (const d of s.deps) if (!services[d.name]) return bad(`service "${s.name}" depends on undefined service "${d.name}"`)
  const networks = [...new Set([...declaredNets, ...Object.values(services).flatMap((s) => s.nets)])]
  return { project: { name, dir, file: fileAbs, services, volumes: declaredVols, networks, warnings } }
}

// ---------- config ----------

const dur = (s: number) => (s % 60 === 0 && s >= 60 ? `${s / 60}m` : `${s}s`)

export function renderConfig(p: CProject): string[] {
  const services: { [k: string]: Y } = {}
  for (const sn of Object.keys(p.services).sort()) {
    const s = p.services[sn]
    const o: { [k: string]: Y } = {}
    if (s.build) o.build = { context: s.build.context, ...(s.build.dockerfile !== 'Dockerfile' ? { dockerfile: s.build.dockerfile } : {}) }
    if (s.deps.length) o.depends_on = Object.fromEntries(s.deps.map((d) => [d.name, { condition: d.condition, required: true }]))
    if (Object.keys(s.env).length) o.environment = Object.fromEntries(Object.entries(s.env).sort(([a], [b]) => a.localeCompare(b)))
    if (s.health) o.healthcheck = { test: s.health.test, timeout: dur(s.health.timeout), interval: dur(s.health.interval), retries: s.health.retries }
    if (s.image) o.image = s.image
    o.networks = Object.fromEntries(s.nets.map((n) => [n, null]))
    if (s.ports.length) o.ports = s.ports.map((x) => ({ mode: 'ingress', target: x.target, published: String(x.published), protocol: 'tcp' }))
    if (s.restart !== 'no') o.restart = s.restart
    if (s.vols.length) o.volumes = s.vols.map((v) => ({ type: v.type, source: v.source, target: v.target, ...(v.ro ? { read_only: true } : {}), ...(v.type === 'bind' ? { bind: { create_host_path: true } } : {}) }))
    services[sn] = o
  }
  const doc: { [k: string]: Y } = { name: p.name, services }
  doc.networks = Object.fromEntries(p.networks.map((n) => [n, { name: `${p.name}_${n}` }]))
  if (p.volumes.length) doc.volumes = Object.fromEntries(p.volumes.map((v) => [v, { name: `${p.name}_${v}` }]))
  return dumpYaml(doc)
}

// ---------- running ----------

const cname = (p: CProject, s: string) => `${p.name}-${s}-1`
export const projectContainers = (w: World, p: CProject) => dk(w).containers.filter((x) => x.labels?.[PROJECT_LABEL] === p.name)
export const serviceContainer = (w: World, p: CProject, s: string) => projectContainers(w, p).find((x) => x.labels?.[SERVICE_LABEL] === s)

/** Services in start order: dependencies first. */
export function order(p: CProject, only?: string[]): string[] {
  const out: string[] = [], seen = new Set<string>()
  const visit = (n: string) => { if (seen.has(n)) return; seen.add(n); for (const d of p.services[n].deps) visit(d.name); out.push(n) }
  for (const n of only?.length ? only : Object.keys(p.services)) visit(n)
  return out
}

export interface Events { lines: string[] }
const ev = (e: Events, kind: string, name: string, state: string) => e.lines.push(` ✔ ${kind} ${name}  ${state}`)

export function composeUp(c: CmdCtx, p: CProject, o: { build: boolean; force: boolean; only: string[] }): number {
  const w = c.w, d = dk(w), e: Events = { lines: [] }
  const out = () => { c.out(`[+] Running ${e.lines.length}/${e.lines.length}`); e.lines.forEach((l) => c.out(l)) }
  const fail = (msg: string, code = 1) => { if (e.lines.length) out(); c.err(msg); settleDocker(w); return code }
  const names = order(p, o.only)
  const needNets = [...new Set(names.flatMap((n) => p.services[n].nets))]
  for (const n of needNets) {
    const full = `${p.name}_${n}`
    if (!d.networks.some((x) => x.name === full)) { d.networks.push({ name: full, id: nextId(w), created: w.clock, driver: 'bridge' }); ev(e, 'Network', full, 'Created') }
  }
  for (const v of p.volumes) {
    const full = `${p.name}_${v}`
    if (names.some((n) => p.services[n].vols.some((x) => x.type === 'volume' && x.source === v)) && !d.volumes.some((x) => x.name === full)) { d.volumes.push({ name: full, created: w.clock, initialized: false, tables: {} }); ev(e, 'Volume', `"${full}"`, 'Created') }
  }
  // images: build or pull
  for (const n of names) {
    const s = p.services[n]
    if (s.build) {
      const ref = s.image ?? `${p.name}-${n}`
      if (o.build || !findImage(w, ref)) {
        const r = buildImage(w, c.fs, s.build.context, ref, join(s.build.context, s.build.dockerfile))
        if (!r.ok) { r.err.forEach((l) => c.err(l)); return fail('failed to solve: image build failed') }
        c.out(r.lines[0]); r.lines.slice(-2).forEach((l) => c.out(l))
      }
    } else if (s.image && (!findImage(w, s.image) || s.pull === 'always')) {
      const registry = s.image.startsWith('registry.example.com/')
      if (!pullImage(w, s.image, s.pull === 'always')) return fail(registry ? `Error response from daemon: manifest for ${s.image} not found: manifest unknown: manifest unknown` : `pull access denied for ${s.image}, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed`)
      ev(e, 'Image', s.image, 'Pulled')
    }
  }
  // containers, in dependency order
  const created: DContainer[] = []
  for (const n of names) {
    const s = p.services[n]
    let ct = serviceContainer(w, p, n)
    const wanted = findImage(w, s.image ?? `${p.name}-${n}`)
    // compose recreates a container whose image changed (a new pull under the same tag, or a new tag)
    if (ct && (o.force || (wanted && ct.imageId && ct.imageId !== wanted.id))) { d.containers = d.containers.filter((x) => x !== ct); ev(e, 'Container', ct.name, 'Recreate'); ct = undefined; dockerListeners(w) }
    if (ct && ct.status === 'running') { ev(e, 'Container', ct.name, 'Running'); continue }
    // a dependency may need to be healthy first
    for (const dep of s.deps) {
      const dc = serviceContainer(w, p, dep.name)
      if (!dc) continue
      if (dep.condition === 'service_healthy') {
        if (!dc.health) return fail(`dependency failed to start: container ${dc.name} has no healthcheck configured`)
        ev(e, 'Container', dc.name, 'Waiting')
        let state = healthOf(w, dc)
        for (let i = 0; i < 120 && state !== 'healthy' && dc.status === 'running' && state !== 'unhealthy'; i++) { w.clock += 1; settleDocker(w); state = healthOf(w, dc) }
        if (dc.status !== 'running') return fail(`dependency failed to start: container ${dc.name} exited (${dc.exitCode})`)
        if (state !== 'healthy') return fail(`dependency failed to start: container ${dc.name} is unhealthy`)
        ev(e, 'Container', dc.name, 'Healthy')
      } else if (dc.status === 'exited') return fail(`dependency failed to start: container ${dc.name} exited (${dc.exitCode})`)   // a restarting container still counts as started
    }
    if (!ct) {
      const img = findImage(w, s.image ?? `${p.name}-${n}`)
      if (!img) return fail(`image for service ${n} not found`)
      const taken = s.ports.find((x) => w.state.listeners[String(x.published)] || d.containers.some((y) => y.status === 'running' && y.ports.some((q) => q.host === x.published)))
      if (taken) return fail(`Error response from daemon: driver failed programming external connectivity on endpoint ${cname(p, n)} (${nextId(w)}): Bind for 0.0.0.0:${taken.published} failed: port is already allocated`)
      const mounts: DMount[] = s.vols.map((v) => {
        if (v.type === 'volume') return { type: 'volume' as const, name: `${p.name}_${v.source}`, src: '', dest: v.target }
        if (!c.fs[v.source]) mkdirp(c.fs, v.source, 'root', w.clock)
        return { type: 'bind' as const, name: '', src: v.source, dest: v.target }
      })
      ct = {
        id: nextId(w), imageId: img.id, name: cname(p, n), image: `${img.repo}:${img.tag}`, status: 'running', exitCode: 0, oom: false, created: w.clock, startedAt: w.clock, finishedAt: 0,
        ports: s.ports.map((x) => ({ host: x.published, ctr: x.target })), env: { ...s.env }, nets: s.nets.map((x) => `${p.name}_${x}`), mounts, memBytes: s.mem,
        restart: s.restart, restartCount: 0, logs: [], tmp: {}, cmd: '', proxyPid: 3100 + d.containers.length,
        labels: { [PROJECT_LABEL]: p.name, [SERVICE_LABEL]: n, 'com.docker.compose.container-number': '1' }, aliases: [n], health: s.health,
      }
      d.containers.push(ct)
      created.push(ct)
      ev(e, 'Container', ct.name, 'Created')
    }
    startContainer(w, ct)
    if (ct.status === 'exited' && s.restart !== 'no') ct.status = 'restarting'
    ev(e, 'Container', ct.name, 'Started')
  }
  out()
  settleDocker(w)
  return 0
}

export function composeDown(c: CmdCtx, p: CProject, volumes: boolean): number {
  const w = c.w, d = dk(w), e: Events = { lines: [] }
  const mine = projectContainers(w, p)
  for (const ct of [...order(p)].reverse().map((s) => serviceContainer(w, p, s)).filter((x): x is DContainer => !!x)) {
    ev(e, 'Container', ct.name, 'Removed')
    d.containers = d.containers.filter((x) => x !== ct)
  }
  void mine
  for (const n of p.networks) {
    const full = `${p.name}_${n}`
    if (d.networks.some((x) => x.name === full)) { d.networks = d.networks.filter((x) => x.name !== full); ev(e, 'Network', full, 'Removed') }
  }
  if (volumes) for (const v of p.volumes) { const full = `${p.name}_${v}`; if (d.volumes.some((x) => x.name === full)) { d.volumes = d.volumes.filter((x) => x.name !== full); ev(e, 'Volume', `"${full}"`, 'Removed') } }
  if (e.lines.length) { c.out(`[+] Running ${e.lines.length}/${e.lines.length}`); e.lines.forEach((l) => c.out(l)) }
  settleDocker(w)
  return 0
}

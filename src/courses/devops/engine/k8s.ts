// The Stage 8 cluster: a small Kubernetes with two nodes. Manifests the learner applies become Deployments, StatefulSets, Services, an Ingress, a ConfigMap, a Secret,
// PersistentVolumeClaims and an autoscaler; a control loop (one step per simulated second) makes pods appear, boot, pass or fail their probes, crash and back off, roll
// out one at a time and heal. What a pod does comes from its image (the registry in ci.ts) and from the environment the manifests give it.
import type { Y } from './yaml'
import { ORDERS } from './app'
import { hex } from './docker'
import { REGISTRY } from './ci'
import { hooks, type World } from './world'

// ---------- shapes ----------

export interface Probe { path: string; port: number; initialDelay: number; period: number; failureThreshold: number }
export interface Container {
  name: string; image: string; env: { name: string; value: string }[]; envFrom: { kind: 'configMap' | 'secret'; name: string }[]
  cpuM: number; memMi: number; limCpuM: number; limMemMi: number; startup?: Probe; readiness?: Probe; liveness?: Probe
  mounts: { name: string; path: string }[]; ports: number[]
}
export interface Template { labels: Record<string, string>; container: Container; claim?: string; restartedAt?: number }
export interface Workload { kind: 'Deployment' | 'StatefulSet'; name: string; replicas: number; selector: Record<string, string>; tpl: Template; hash: string; created: number; raw: Y; serviceName?: string; claims: { name: string; storageClass: string; size: string }[]; revision: number }
export interface Rs { name: string; deploy: string; hash: string; replicas: number; tpl: Template; revision: number; created: number }
export interface Pod {
  name: string; labels: Record<string, string>; ownerKind: 'ReplicaSet' | 'StatefulSet'; owner: string; tpl: Template; node?: string; ip: string; created: number
  scheduledAt?: number; startedAt?: number; pullFailedAt?: number; phase: 'Pending' | 'Running' | 'Terminating'; reason: string; ready: boolean; restarts: number
  lastExit?: { code: number; reason: string }; backoffUntil?: number; logs: string[]; prevLogs: string[]; terminatingAt?: number; crashAt?: number; ordinal?: number
}
export interface Svc { name: string; type: string; selector: Record<string, string>; ports: { port: number; target: number }[]; raw: Y; created: number }
export interface Ing { name: string; host: string; rules: { path: string; svc: string; port: number }[]; raw: Y; created: number }
export interface Hpa { name: string; target: string; min: number; max: number; cpu: number; raw: Y; lastScale: number; created: number }
export interface Pvc { name: string; storageClass: string; size: string; phase: 'Pending' | 'Bound'; created: number; raw: Y }
export interface Evt { at: number; obj: string; type: 'Normal' | 'Warning'; reason: string; msg: string }
export interface Node { name: string; cpuM: number; memMi: number; ready: boolean }

export interface K8sState {
  t: number; seq: number; nodes: Node[]; storageClasses: string[]
  workloads: Workload[]; rs: Rs[]; pods: Pod[]; svcs: Svc[]; ings: Ing[]; hpas: Hpa[]; pvcs: Pvc[]
  configMaps: Record<string, { data: Record<string, string>; created: number }>
  secrets: Record<string, { data: Record<string, string>; created: number }>   // values stored in clear, shown base64
  events: Evt[]; forwards: { local: number; svc: string; port: number }[]; demand: number; hpaTick: number; rr: number
}

export const emptyK8s = (w: World): K8sState => ({
  t: w.clock, seq: 1, nodes: [{ name: 'learning-control-plane', cpuM: 1000, memMi: 4096, ready: true }, { name: 'learning-worker', cpuM: 1000, memMi: 4096, ready: true }], storageClasses: ['standard'],
  workloads: [], rs: [], pods: [], svcs: [], ings: [], hpas: [], pvcs: [], configMaps: {}, secrets: {}, events: [], forwards: [], demand: 0, hpaTick: 0, rr: 0,
})
export function k8s(w: World): K8sState { if (!w.x.k8s) w.x.k8s = emptyK8s(w); return w.x.k8s }

const short = (n: number, len = 5) => hex(n * 2654435761).replace(/[^0-9a-z]/g, '').slice(0, len)
const b64 = (s: string) => btoa(s)
export const b64e = b64
export const b64d = (s: string) => { try { return atob(s) } catch { return '' } }

const obj = (v: Y | undefined): { [k: string]: Y } => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {})
const arr = (v: Y | undefined): Y[] => (Array.isArray(v) ? v : [])
const str = (v: Y | undefined) => (v === undefined || v === null ? '' : String(v))
const labelsOf = (v: Y | undefined): Record<string, string> => Object.fromEntries(Object.entries(obj(v)).map(([k, x]) => [k, str(x)]))

export function cpuToM(v: Y | undefined): number { const s = str(v); if (!s) return 0; return s.endsWith('m') ? Number(s.slice(0, -1)) : Math.round(Number(s) * 1000) }
export function memToMi(v: Y | undefined): number { const s = str(v); const m = /^(\d+(?:\.\d+)?)(Ki|Mi|Gi|M|G)?$/.exec(s); if (!m) return 0; const n = Number(m[1]); return m[2] === 'Gi' ? n * 1024 : m[2] === 'Ki' ? n / 1024 : m[2] === 'G' ? n * 954 : m[2] === 'M' ? n * 0.954 : n }

const probeOf = (v: Y | undefined): Probe | undefined => {
  const p = obj(v); if (!Object.keys(p).length) return undefined
  const g = obj(p.httpGet)
  return { path: str(g.path) || '/', port: Number(g.port ?? 8080), initialDelay: Number(p.initialDelaySeconds ?? 0), period: Number(p.periodSeconds ?? 10), failureThreshold: Number(p.failureThreshold ?? 3) }
}

function containerOf(c: { [k: string]: Y }): Container {
  const res = obj(c.resources), req = obj(res.requests), lim = obj(res.limits)
  return {
    name: str(c.name) || 'app', image: str(c.image),
    env: arr(c.env).map((e) => { const o = obj(e); const vf = obj(obj(o.valueFrom).secretKeyRef); const cf = obj(obj(o.valueFrom).configMapKeyRef); return { name: str(o.name), value: Object.keys(vf).length ? `@secret:${str(vf.name)}:${str(vf.key)}` : Object.keys(cf).length ? `@config:${str(cf.name)}:${str(cf.key)}` : str(o.value) } }),
    envFrom: arr(c.envFrom).map((e) => { const o = obj(e); return Object.keys(obj(o.configMapRef)).length ? { kind: 'configMap' as const, name: str(obj(o.configMapRef).name) } : { kind: 'secret' as const, name: str(obj(o.secretRef).name) } }),
    cpuM: cpuToM(req.cpu), memMi: memToMi(req.memory), limCpuM: cpuToM(lim.cpu), limMemMi: memToMi(lim.memory),
    startup: probeOf(c.startupProbe), readiness: probeOf(c.readinessProbe), liveness: probeOf(c.livenessProbe),
    mounts: arr(c.volumeMounts).map((m) => ({ name: str(obj(m).name), path: str(obj(m).mountPath) })), ports: arr(c.ports).map((p) => Number(obj(p).containerPort)),
  }
}

/** The pod-template hash that names a ReplicaSet (like 7d9f8b6c5d in shop-app-7d9f8b6c5d-x2k4p). */
export function hashTpl(t: Template): string {
  const s = JSON.stringify(t)
  let a = 2166136261, b = 5381
  for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = (Math.imul(b, 33) + s.charCodeAt(i)) | 0 }
  return ((a >>> 0).toString(36) + (b >>> 0).toString(36) + 'x0y1z2a3b4').slice(0, 10)
}
const hashOf = hashTpl

// ---------- apply ----------

export interface ApplyResult { line: string; err?: string }

/** Applies one manifest document. Returns what `kubectl apply` prints. */
export function applyDoc(w: World, doc: Y): ApplyResult {
  const k = k8s(w)
  const d = obj(doc), kind = str(d.kind), meta = obj(d.metadata), name = str(meta.name)
  if (!kind) return { line: '', err: 'error: unable to recognize "": Object \'Kind\' is missing' }
  if (!name) return { line: '', err: `error: error validating data: metadata.name is required for ${kind}` }
  const verb = (exists: boolean, same: boolean) => (!exists ? 'created' : same ? 'unchanged' : 'configured')
  const same = (prev: Y | undefined) => JSON.stringify(prev) === JSON.stringify(doc)
  const spec = obj(d.spec)
  switch (kind) {
    case 'ConfigMap': {
      const had = k.configMaps[name]
      const data = Object.fromEntries(Object.entries(obj(d.data)).map(([a, b]) => [a, str(b)]))
      const unchanged = !!had && JSON.stringify(had.data) === JSON.stringify(data)
      k.configMaps[name] = { data, created: had?.created ?? w.clock }
      return { line: `configmap/${name} ${verb(!!had, unchanged)}` }
    }
    case 'Secret': {
      const had = k.secrets[name]
      const data: Record<string, string> = {}
      for (const [a, b] of Object.entries(obj(d.data))) data[a] = b3(b)
      for (const [a, b] of Object.entries(obj(d.stringData))) data[a] = str(b)
      const unchanged = !!had && JSON.stringify(had.data) === JSON.stringify(data)
      k.secrets[name] = { data, created: had?.created ?? w.clock }
      return { line: `secret/${name} ${verb(!!had, unchanged)}` }
    }
    case 'PersistentVolumeClaim': {
      const had = k.pvcs.find((p) => p.name === name)
      const sc = str(spec.storageClassName) || 'standard'
      const p: Pvc = { name, storageClass: sc, size: str(obj(obj(spec.resources).requests).storage) || '1Gi', phase: k.storageClasses.includes(sc) ? 'Bound' : 'Pending', created: had?.created ?? w.clock, raw: doc }
      k.pvcs = k.pvcs.filter((x) => x.name !== name); k.pvcs.push(p)
      return { line: `persistentvolumeclaim/${name} ${verb(!!had, same(had?.raw))}` }
    }
    case 'Service': {
      const had = k.svcs.find((s) => s.name === name)
      k.svcs = k.svcs.filter((s) => s.name !== name)
      k.svcs.push({ name, type: str(spec.type) || 'ClusterIP', selector: labelsOf(spec.selector), ports: arr(spec.ports).map((p) => ({ port: Number(obj(p).port), target: Number(obj(p).targetPort ?? obj(p).port) })), raw: doc, created: had?.created ?? w.clock })
      return { line: `service/${name} ${verb(!!had, same(had?.raw))}` }
    }
    case 'Ingress': {
      const had = k.ings.find((s) => s.name === name)
      const rule = obj(arr(spec.rules)[0])
      const paths = arr(obj(rule.http).paths).map((p) => { const o = obj(p), be = obj(obj(o.backend).service); return { path: str(o.path) || '/', svc: str(be.name), port: Number(obj(be.port).number ?? 80) } })
      k.ings = k.ings.filter((s) => s.name !== name)
      k.ings.push({ name, host: str(rule.host), rules: paths, raw: doc, created: had?.created ?? w.clock })
      return { line: `ingress.networking.k8s.io/${name} ${verb(!!had, same(had?.raw))}` }
    }
    case 'HorizontalPodAutoscaler': {
      const had = k.hpas.find((s) => s.name === name)
      const metric = obj(arr(spec.metrics)[0]), res = obj(obj(metric.resource).target)
      k.hpas = k.hpas.filter((s) => s.name !== name)
      k.hpas.push({ name, target: str(obj(spec.scaleTargetRef).name), min: Number(spec.minReplicas ?? 1), max: Number(spec.maxReplicas ?? 10), cpu: Number(res.averageUtilization ?? 80), raw: doc, lastScale: had?.lastScale ?? 0, created: had?.created ?? w.clock })
      return { line: `horizontalpodautoscaler.autoscaling/${name} ${verb(!!had, same(had?.raw))}` }
    }
    case 'Deployment': case 'StatefulSet': {
      const had = k.workloads.find((x) => x.name === name && x.kind === kind)
      const t = obj(spec.template), tspec = obj(t.spec)
      const cont = obj(arr(tspec.containers)[0])
      if (!Object.keys(cont).length) return { line: '', err: `The ${kind} "${name}" is invalid: spec.template.spec.containers: Required value` }
      const selector = labelsOf(obj(spec.selector).matchLabels)
      const labels = labelsOf(obj(t.metadata).labels)
      for (const [a, b] of Object.entries(selector)) if (labels[a] !== b) return { line: '', err: `The ${kind} "${name}" is invalid: spec.template.metadata.labels: Invalid value: selector does not match template labels` }
      const tpl: Template = { labels, container: containerOf(cont) }
      const claims = arr(spec.volumeClaimTemplates).map((c) => { const o = obj(c), s = obj(o.spec); return { name: str(obj(o.metadata).name), storageClass: str(s.storageClassName) || 'standard', size: str(obj(obj(s.resources).requests).storage) || '1Gi' } })
      const wl: Workload = { kind, name, replicas: Number(spec.replicas ?? 1), selector, tpl, hash: hashOf(tpl), created: had?.created ?? w.clock, raw: doc, serviceName: str(spec.serviceName), claims, revision: had?.revision ?? 0 }
      const unchanged = !!had && JSON.stringify(had.raw) === JSON.stringify(doc)
      if (had) { wl.revision = had.revision }
      k.workloads = k.workloads.filter((x) => !(x.name === name && x.kind === kind)); k.workloads.push(wl)
      return { line: `${kind === 'Deployment' ? 'deployment.apps' : 'statefulset.apps'}/${name} ${verb(!!had, unchanged)}` }
    }
    default: return { line: '', err: `error: unable to recognize "": no matches for kind "${kind}" in version "v1"` }
  }
}
const b3 = (v: Y | undefined) => b64d(str(v))

// ---------- the control loop ----------

const bootSecsOf = (w: World, tpl: Template): number => {
  const c = tpl.container
  if (c.image.startsWith('postgres')) return 8
  const tag = c.image.slice(c.image.lastIndexOf(':') + 1)
  const reg = w.x.ci?.registry[tag]
  return reg?.bugs.includes('slowboot') ? 112 : 22
}
const imageKnown = (w: World, image: string): boolean => {
  if (image.startsWith('postgres:') || image.startsWith('redis:') || image.startsWith('nginx:')) return true
  if (!image.startsWith(`${REGISTRY}/shop:`)) return false
  return !!w.x.ci?.registry[image.slice(image.lastIndexOf(':') + 1)]
}
const PROBE_PATHS = ['/api/health', '/actuator/health', '/actuator/health/liveness', '/actuator/health/readiness']

/** The environment a container sees: its env list, then everything from envFrom (ConfigMaps and Secrets). */
export function envOf(w: World, c: Container): Record<string, string> {
  const k = k8s(w), e: Record<string, string> = {}
  for (const f of c.envFrom) Object.assign(e, f.kind === 'configMap' ? k.configMaps[f.name]?.data ?? {} : k.secrets[f.name]?.data ?? {})
  for (const v of c.env) {
    const m = /^@(secret|config):([^:]+):(.+)$/.exec(v.value)
    e[v.name] = m ? (m[1] === 'secret' ? k.secrets[m[2]]?.data[m[3]] : k.configMaps[m[2]]?.data[m[3]]) ?? '' : v.value
  }
  return e
}

const ev = (k: K8sState, obj: string, type: Evt['type'], reason: string, msg: string) => { k.events.push({ at: k.t, obj, type, reason, msg }); if (k.events.length > 400) k.events.shift() }
const readyPods = (k: K8sState, sel: Record<string, string>) => k.pods.filter((p) => p.phase === 'Running' && p.ready && Object.entries(sel).every(([a, b]) => p.labels[a] === b))
const matches = (p: Pod, sel: Record<string, string>) => Object.entries(sel).every(([a, b]) => p.labels[a] === b)

function dbEndpointReady(k: K8sState, w: World, host: string): boolean {
  const svc = k.svcs.find((s) => s.name === host)
  return !!svc && readyPods(k, svc.selector).length > 0
}

function nodeUsage(k: K8sState, node: string) {
  return k.pods.filter((p) => p.node === node && p.phase !== 'Terminating').reduce((a, p) => ({ cpu: a.cpu + p.tpl.container.cpuM, mem: a.mem + p.tpl.container.memMi }), { cpu: 0, mem: 0 })
}

function makePod(k: K8sState, ownerKind: Pod['ownerKind'], owner: string, base: string, tpl: Template, ordinal?: number): Pod {
  const name = ownerKind === 'StatefulSet' ? `${owner}-${ordinal}` : `${base}-${short(k.seq++ + 100, 5)}`
  const n = k.seq++
  return { name, labels: { ...tpl.labels }, ownerKind, owner, tpl, ip: `10.244.${1 + (n % 2)}.${10 + n}`, created: k.t, phase: 'Pending', reason: 'Pending', ready: false, restarts: 0, logs: [], prevLogs: [], ordinal }
}

function schedule(k: K8sState, p: Pod) {
  const c = p.tpl.container
  const claim = p.tpl.claim
  if (claim) {
    const pvc = k.pvcs.find((x) => x.name === claim)
    if (!pvc || pvc.phase !== 'Bound') { if (!k.events.some((e) => e.obj === `pod/${p.name}` && e.reason === 'FailedScheduling' && k.t - e.at < 30)) ev(k, `pod/${p.name}`, 'Warning', 'FailedScheduling', `0/${k.nodes.length} nodes are available: pod has unbound immediate PersistentVolumeClaims. preemption: 0/${k.nodes.length} nodes are available: ${k.nodes.length} Preemption is not helpful for scheduling.`); p.reason = 'Pending'; return }
  }
  const fits = k.nodes.filter((n) => n.ready && nodeUsage(k, n.name).cpu + c.cpuM <= n.cpuM && nodeUsage(k, n.name).mem + c.memMi <= n.memMi)
  if (!fits.length) {
    if (!k.events.some((e) => e.obj === `pod/${p.name}` && e.reason === 'FailedScheduling' && k.t - e.at < 30)) {
      const why = k.nodes.some((n) => nodeUsage(k, n.name).cpu + c.cpuM > n.cpuM) ? 'Insufficient cpu' : 'Insufficient memory'
      ev(k, `pod/${p.name}`, 'Warning', 'FailedScheduling', `0/${k.nodes.length} nodes are available: ${k.nodes.length} ${why}. preemption: 0/${k.nodes.length} nodes are available: ${k.nodes.length} No preemption victims found for incoming pod.`)
    }
    p.reason = 'Pending'; return
  }
  const best = fits.sort((a, b) => nodeUsage(k, a.name).cpu - nodeUsage(k, b.name).cpu)[0]
  p.node = best.name; p.scheduledAt = k.t; p.reason = 'ContainerCreating'
  ev(k, `pod/${p.name}`, 'Normal', 'Scheduled', `Successfully assigned default/${p.name} to ${best.name}`)
}

/** What the container prints when it starts and whether it survives its first moments (missing env, wrong password...). */
function startContainer(k: K8sState, w: World, p: Pod) {
  const c = p.tpl.container
  const env = envOf(w, c)
  p.startedAt = k.t; p.reason = 'Running'; p.ready = false
  p.prevLogs = p.logs.length ? p.logs : p.prevLogs; p.logs = []
  const stamp = new Date(k.t * 1000).toISOString()
  p.crashAt = undefined
  if (c.image.startsWith('postgres')) {
    if (!env.POSTGRES_PASSWORD) { p.logs.push('Error: Database is uninitialized and superuser password is not specified.'); p.crashAt = k.t + 2; return }
    p.logs.push('PostgreSQL init process complete; ready for start up.', `${stamp} UTC [1] LOG:  database system is ready to accept connections`); return
  }
  p.logs.push(`${stamp}  INFO 1 --- [main] com.shop.ShopApplication : Starting ShopApplication on ${p.name}`)
  for (const need of ['DB_URL', 'DB_USER', 'DB_PASSWORD']) {
    if (!env[need]) { p.logs.push(`${stamp} ERROR 1 --- [main] o.s.boot.SpringApplication : Application run failed`, `java.lang.IllegalStateException: Required key '${need}' not found in the environment`); p.crashAt = k.t + 3; return }
  }
  // the database password in the app must match the one the database was given
  const db = k.workloads.find((x) => x.kind === 'StatefulSet')
  const host = /jdbc:postgresql:\/\/([^:/]+)/.exec(env.DB_URL)?.[1]
  const dbPod = host ? k.pods.find((x) => x.name.startsWith(`${host}-`) || matches(x, k.svcs.find((s) => s.name === host)?.selector ?? { none: '1' })) : undefined
  if (db && dbPod && dbPod.phase === 'Running') {
    const dbEnv = envOf(w, dbPod.tpl.container)
    if (dbEnv.POSTGRES_PASSWORD !== undefined && dbEnv.POSTGRES_PASSWORD !== env.DB_PASSWORD) { p.logs.push(`${stamp} ERROR 1 --- [main] com.zaxxer.hikari.pool.HikariPool : FATAL: password authentication failed for user "${env.DB_USER}"`); p.crashAt = k.t + 4; return }
  }
  p.logs.push(`${stamp}  INFO 1 --- [main] o.s.b.w.e.tomcat.TomcatWebServer : Tomcat started on port 8080 (http)`)
}

function reconcileWorkload(k: K8sState, w: World, wl: Workload) {
  if (wl.kind === 'Deployment') {
    let nu = k.rs.find((r) => r.deploy === wl.name && r.hash === wl.hash)
    const olds = () => k.rs.filter((r) => r.deploy === wl.name && r.hash !== wl.hash)
    if (!nu) {
      wl.revision++
      nu = { name: `${wl.name}-${wl.hash.slice(0, 10)}`, deploy: wl.name, hash: wl.hash, replicas: 0, tpl: wl.tpl, revision: wl.revision, created: k.t }
      k.rs.push(nu)
      if (wl.revision > 1) ev(k, `deployment/${wl.name}`, 'Normal', 'ScalingReplicaSet', `Scaled up replica set ${nu.name} to 1`)
    } else if (nu.revision < wl.revision) nu.revision = ++wl.revision   // an old template came back (rollout undo)
    const total = k.rs.filter((r) => r.deploy === wl.name).reduce((n, r) => n + r.replicas, 0)
    const ready = k.pods.filter((p) => p.ownerKind === 'ReplicaSet' && k.rs.find((r) => r.name === p.owner)?.deploy === wl.name && p.phase === 'Running' && p.ready).length
    const oldPods = olds().reduce((n, r) => n + r.replicas, 0)
    if (!oldPods) nu.replicas = wl.replicas
    else {
      // old pods that never became ready are removed first: they do not reduce availability, and they must not block the surge
      const sick = olds().find((r) => r.replicas > 0 && k.pods.some((p) => p.owner === r.name && p.phase !== 'Terminating' && !p.ready))
      if (sick) sick.replicas--
      if (nu.replicas < wl.replicas && total < wl.replicas + 1) nu.replicas++
      if (ready > wl.replicas - 0) { const o = olds().find((r) => r.replicas > 0); if (o) { o.replicas--; ev(k, `deployment/${wl.name}`, 'Normal', 'ScalingReplicaSet', `Scaled down replica set ${o.name} to ${o.replicas}`) } }
    }
    for (const r of olds()) if (r.replicas === 0 && !k.pods.some((p) => p.owner === r.name && p.phase !== 'Terminating')) { /* keep for history */ }
    // ReplicaSets keep their pods at the wanted count
    for (const r of k.rs.filter((x) => x.deploy === wl.name)) {
      const mine = k.pods.filter((p) => p.owner === r.name && p.phase !== 'Terminating')
      if (mine.length < r.replicas) { const p = makePod(k, 'ReplicaSet', r.name, r.name, r.tpl); k.pods.push(p) }
      else if (mine.length > r.replicas) { const v = [...mine].sort((a, b) => Number(a.ready) - Number(b.ready) || b.created - a.created)[0]; v.phase = 'Terminating'; v.terminatingAt = k.t; v.ready = false; ev(k, `pod/${v.name}`, 'Normal', 'Killing', `Stopping container ${v.tpl.container.name}`) }
    }
  } else {
    // StatefulSet: pods db-0, db-1... one at a time, each with its own claim
    const mine = k.pods.filter((p) => p.owner === wl.name && p.phase !== 'Terminating')
    for (let i = 0; i < wl.replicas; i++) {
      if (mine.some((p) => p.ordinal === i)) continue
      const prev = mine.find((p) => p.ordinal === i - 1)
      if (i > 0 && !(prev && prev.ready)) break
      const claim = wl.claims[0] ? `${wl.claims[0].name}-${wl.name}-${i}` : undefined
      if (claim && !k.pvcs.some((x) => x.name === claim)) {
        const sc = wl.claims[0].storageClass
        k.pvcs.push({ name: claim, storageClass: sc, size: wl.claims[0].size, phase: k.storageClasses.includes(sc) ? 'Bound' : 'Pending', created: k.t, raw: null })
        ev(k, `persistentvolumeclaim/${claim}`, k.storageClasses.includes(sc) ? 'Normal' : 'Warning', k.storageClasses.includes(sc) ? 'ProvisioningSucceeded' : 'ProvisioningFailed', k.storageClasses.includes(sc) ? 'Successfully provisioned volume' : `storageclass.storage.k8s.io "${sc}" not found`)
      }
      k.pods.push(makePod(k, 'StatefulSet', wl.name, wl.name, { ...wl.tpl, claim }, i)); break
    }
    for (const p of mine.filter((x) => (x.ordinal ?? 0) >= wl.replicas)) { p.phase = 'Terminating'; p.terminatingAt = k.t; p.ready = false }
  }
}

function stepPod(k: K8sState, w: World, p: Pod) {
  if (p.phase === 'Terminating') { if (k.t - (p.terminatingAt ?? k.t) >= 2) k.pods = k.pods.filter((x) => x !== p); return }
  const c = p.tpl.container
  if (!p.node) { schedule(k, p); return }
  if (p.startedAt === undefined) {
    // pulling the image
    if (!imageKnown(w, c.image)) {
      if (k.t - (p.scheduledAt ?? k.t) >= 3) {
        const first = p.pullFailedAt === undefined; p.pullFailedAt ??= k.t
        const back = (Math.floor((k.t - p.pullFailedAt) / 5) % 2) === 1
        p.reason = back ? 'ImagePullBackOff' : 'ErrImagePull'
        if (first) { ev(k, `pod/${p.name}`, 'Normal', 'Pulling', `Pulling image "${c.image}"`); ev(k, `pod/${p.name}`, 'Warning', 'Failed', `Failed to pull image "${c.image}": rpc error: code = NotFound desc = failed to pull and unpack image "${c.image}": ${c.image}: not found`); ev(k, `pod/${p.name}`, 'Warning', 'Failed', 'Error: ErrImagePull'); ev(k, `pod/${p.name}`, 'Normal', 'BackOff', `Back-off pulling image "${c.image}"`) }
      }
      return
    }
    if (k.t - (p.scheduledAt ?? k.t) >= 3) {
      ev(k, `pod/${p.name}`, 'Normal', 'Pulled', `Container image "${c.image}" already present on machine`); ev(k, `pod/${p.name}`, 'Normal', 'Created', `Created container ${c.name}`); ev(k, `pod/${p.name}`, 'Normal', 'Started', `Started container ${c.name}`)
      p.phase = 'Running'; startContainer(k, w, p)
    }
    return
  }
  if (p.backoffUntil !== undefined) { if (k.t >= p.backoffUntil) { p.backoffUntil = undefined; startContainer(k, w, p); ev(k, `pod/${p.name}`, 'Normal', 'Started', `Started container ${c.name}`) } return }
  const age = k.t - p.startedAt
  // a container that stopped on its own: the kubelet restarts it after a growing back-off
  if (p.crashAt !== undefined && k.t >= p.crashAt) {
    p.restarts++; p.lastExit = { code: 1, reason: 'Error' }; p.ready = false; p.reason = 'CrashLoopBackOff'
    const wait = Math.min(10 * 2 ** (p.restarts - 1), 300)
    p.backoffUntil = k.t + wait; p.crashAt = undefined
    ev(k, `pod/${p.name}`, 'Warning', 'BackOff', `Back-off restarting failed container ${c.name} in pod ${p.name}`)
    return
  }
  if (p.crashAt !== undefined) return
  const boot = bootSecsOf(w, p.tpl), bootDone = age >= boot
  const startup = c.startup, live = c.liveness, ready = c.readiness
  const killWith = (msg: string) => {
    p.restarts++; p.lastExit = { code: 137, reason: 'Error' }; ev(k, `pod/${p.name}`, 'Warning', 'Unhealthy', msg); ev(k, `pod/${p.name}`, 'Normal', 'Killing', `Container ${c.name} failed liveness probe, will be restarted`)
    p.prevLogs = p.logs; p.logs = []; p.startedAt = k.t; p.ready = false; p.reason = 'Running'; startContainer(k, w, p)
  }
  if (startup && !bootDone && age >= startup.initialDelay + startup.period * startup.failureThreshold) { killWith(`Startup probe failed: HTTP probe failed with statuscode: 503`); return }
  if (!startup && live && !bootDone && age >= live.initialDelay + live.period * live.failureThreshold) { killWith(`Liveness probe failed: Get "http://${p.ip}:${live.port}${live.path}": dial tcp ${p.ip}:${live.port}: connect: connection refused`); return }
  if (live && bootDone && !PROBE_PATHS.includes(live.path) && !c.image.startsWith('postgres') && age >= live.initialDelay + live.period * live.failureThreshold) { killWith(`Liveness probe failed: HTTP probe failed with statuscode: 404`); return }
  if (!bootDone) { p.ready = !ready && age >= 4 ? false : false; p.reason = 'Running'; return }
  p.reason = 'Running'
  const env = envOf(w, c)
  const host = /jdbc:postgresql:\/\/([^:/]+)/.exec(env.DB_URL ?? '')?.[1]
  const dbOk = c.image.startsWith('postgres') || !host || dbEndpointReady(k, w, host)
  const probeOk = !ready || PROBE_PATHS.includes(ready.path) || c.image.startsWith('postgres')
  const wasReady = p.ready
  p.ready = dbOk && probeOk
  if (!wasReady && p.ready) ev(k, `pod/${p.name}`, 'Normal', 'Ready', 'Container is ready')
  if (!probeOk && !k.events.some((e) => e.obj === `pod/${p.name}` && e.reason === 'Unhealthy' && k.t - e.at < 30)) ev(k, `pod/${p.name}`, 'Warning', 'Unhealthy', `Readiness probe failed: HTTP probe failed with statuscode: 404`)
}

function stepHpa(k: K8sState, h: Hpa) {
  const wl = k.workloads.find((x) => x.name === h.target && x.kind === 'Deployment')
  if (!wl) return
  const pods = Math.max(1, k.pods.filter((p) => p.ownerKind === 'ReplicaSet' && k.rs.find((r) => r.name === p.owner)?.deploy === wl.name && p.phase === 'Running' && p.ready).length)
  const util = Math.round((k.demand / pods) * 100)
  const desired = Math.min(h.max, Math.max(h.min, Math.ceil(wl.replicas * (util / h.cpu))))
  if (desired > wl.replicas) { wl.replicas = desired; h.lastScale = k.t; ev(k, `horizontalpodautoscaler/${h.name}`, 'Normal', 'SuccessfulRescale', `New size: ${desired}; reason: cpu resource utilization (percentage of request) above target`) }
  else if (desired < wl.replicas && k.t - h.lastScale >= 300) { wl.replicas = desired; h.lastScale = k.t; ev(k, `horizontalpodautoscaler/${h.name}`, 'Normal', 'SuccessfulRescale', `New size: ${wl.replicas}; reason: All metrics below target`) }
}

export function hpaUtil(k: K8sState, h: Hpa): number {
  const wl = k.workloads.find((x) => x.name === h.target)
  const pods = Math.max(1, k.pods.filter((p) => wl && p.ownerKind === 'ReplicaSet' && k.rs.find((r) => r.name === p.owner)?.deploy === wl.name && p.phase === 'Running' && p.ready).length)
  return Math.round((k.demand / pods) * 100)
}

/** One simulated second of the cluster. */
function step(w: World) {
  const k = k8s(w)
  k.t++
  for (const wl of [...k.workloads]) reconcileWorkload(k, w, wl)
  for (const p of [...k.pods]) stepPod(k, w, p)
  if (k.t - k.hpaTick >= 15) { k.hpaTick = k.t; for (const h of k.hpas) stepHpa(k, h) }
  // old ReplicaSets with nothing left are kept (history) but fall out of the list when their Deployment is gone
  k.rs = k.rs.filter((r) => k.workloads.some((x) => x.name === r.deploy))
  k.pods = k.pods.filter((p) => k.rs.some((r) => r.name === p.owner) || k.workloads.some((x) => x.name === p.owner))
}

/** Bring the cluster up to the world clock (at most 900 steps at a time; a long sleep converges the same way). */
export function settleK8s(w: World) {
  const k = w.x.k8s
  if (!k) return
  if (w.clock - k.t > 900) k.t = w.clock - 900
  while (k.t < w.clock) step(w)
}

/** Advance the clock by `secs` while the cluster works. `watch` is called after every second. */
export function runK8s(w: World, secs: number, watch?: () => void) {
  const k = k8s(w)
  settleK8s(w)
  for (let i = 0; i < secs; i++) { w.clock += 1; step(w); watch?.() }
}

// ---------- what pods and services answer ----------

export function podHttp(w: World, p: Pod, path: string): { status: number; body: string } | null {
  const k = k8s(w)
  const age = k.t - (p.startedAt ?? k.t)
  if (p.phase !== 'Running' || p.startedAt === undefined || p.backoffUntil !== undefined || p.crashAt !== undefined || age < bootSecsOf(w, p.tpl)) return null
  const tag = p.tpl.container.image.slice(p.tpl.container.image.lastIndexOf(':') + 1)
  const reg = w.x.ci?.registry[tag]
  const j = (status: number, body: unknown) => ({ status, body: JSON.stringify(body) })
  if (reg?.bugs.includes('health503') && (path === '/api/health' || path.startsWith('/actuator/health'))) return j(503, { status: 'DOWN' })
  if (path === '/api/health' || path === '/actuator/health' || path.startsWith('/actuator/health/')) return j(200, { status: 'UP' })
  if (path === '/api/orders') return j(200, ORDERS)
  if (path === '/actuator/info') return j(200, { git: { sha: (reg?.sha ?? 'unknown').slice(0, 7) }, build: { version: '1.0.0' } })
  if (path === '/') return j(200, { service: 'shop-app', version: '1.0.0', pod: p.name })
  return j(404, { status: 404, error: 'Not Found', path })
}

export function serviceHttp(w: World, svcName: string, path: string): { status: number; body: string } | { fail: string; code: number } {
  const k = k8s(w)
  const svc = k.svcs.find((s) => s.name === svcName)
  if (!svc) return { fail: `curl: (22) The requested URL returned error: 404 (service ${svcName} not found)`, code: 22 }
  const eps = readyPods(k, svc.selector)
  if (!eps.length) return { status: 503, body: '<html><head><title>503 Service Temporarily Unavailable</title></head><body><center><h1>503 Service Temporarily Unavailable</h1></center><hr><center>nginx</center></body></html>' }
  const p = eps[k.rr++ % eps.length]
  return podHttp(w, p, path) ?? { status: 502, body: '<html><head><title>502 Bad Gateway</title></head></html>' }
}

function k8sHttp(w: World, from: 'local' | 'remote', host: string, port: number, path: string, https: boolean) {
  const k = w.x.k8s
  if (!k || from !== 'local') return null
  const loop = host === 'localhost' || host === '127.0.0.1'
  if (loop) {
    const f = k.forwards.find((x) => x.local === port)
    if (f) return serviceHttp(w, f.svc, path)
  }
  const ing = k.ings.find((i) => i.host === host)
  if (ing || host.endsWith('.localtest.me')) {
    if (!ing) return { status: 404, body: '<html><head><title>404 Not Found</title></head><body><center><h1>404 Not Found</h1></center><hr><center>nginx</center></body></html>' }
    if (port !== 80 && port !== 443) return { fail: `curl: (7) Failed to connect to ${host} port ${port} after 0 ms: Connection refused`, code: 7 }
    const rule = [...ing.rules].sort((a, b) => b.path.length - a.path.length).find((r) => path.startsWith(r.path))
    if (!rule) return { status: 404, body: '<html><head><title>404 Not Found</title></head><body><center><h1>404 Not Found</h1></center><hr><center>nginx</center></body></html>' }
    void https
    return serviceHttp(w, rule.svc, path)
  }
  return null
}

hooks.k8sHttp = k8sHttp

// Derived facts for Stage 8 lab rules (read as `x.d.k8s*`): what the cluster holds and how the shop's pods are doing.
import { k8s } from './k8s'
import { LOCAL_PROJECT, type World } from './world'

export function deriveK8s(w: World) {
  const k = w.x.k8s
  const d = w.x.d
  if (!k) return
  const app = k.workloads.find((x) => x.kind === 'Deployment' && x.name === 'shop-app')
  const rsNames = new Set(k.rs.filter((r) => r.deploy === 'shop-app').map((r) => r.name))
  const pods = k.pods.filter((p) => rsNames.has(p.owner) && p.phase !== 'Terminating')
  const reason = (p: (typeof pods)[number]) => (p.backoffUntil !== undefined ? 'CrashLoopBackOff' : p.reason)
  d.k8sCm = !!k.configMaps['shop-config']
  const sec = k.secrets['shop-secret']
  d.k8sSecretKeys = sec ? Object.keys(sec.data).sort().join(',') : ''
  d.k8sSecretHasDbPassword = !!sec && 'DB_PASSWORD' in sec.data
  d.k8sDbPods = k.pods.filter((p) => p.owner === 'db' && p.phase !== 'Terminating').length
  d.k8sDbReady = k.pods.some((p) => p.owner === 'db' && p.ready)
  d.k8sAppDesired = app?.replicas ?? 0
  d.k8sAppReady = pods.filter((p) => p.ready).length
  d.k8sAppCrash = pods.filter((p) => reason(p) === 'CrashLoopBackOff').length
  d.k8sAppPending = pods.filter((p) => !p.node).length
  d.k8sAppPullFail = pods.filter((p) => p.reason === 'ErrImagePull' || p.reason === 'ImagePullBackOff').length
  d.k8sAppRestarts = pods.reduce((m, p) => Math.max(m, p.restarts), 0)
  d.k8sAppImage = app?.tpl.container.image.slice(app.tpl.container.image.lastIndexOf(':') + 1) ?? ''
  d.k8sHasHpa = k.hpas.length > 0
  d.k8sHpaReplicas = app?.replicas ?? 0
  d.k8sHasIngress = k.ings.length > 0
  d.k8sStartupProbe = !!app?.tpl.container.startup
  d.k8sAppCpu = app?.tpl.container.cpuM ?? 0
  d.k8sPvcPending = k.pvcs.filter((p) => p.phase === 'Pending').length
  const nu = app ? k.rs.find((r) => r.deploy === 'shop-app' && r.hash === app.hash) : undefined
  const old = k.rs.filter((r) => r.deploy === 'shop-app' && r.hash !== app?.hash).reduce((n, r) => n + r.replicas, 0)
  d.k8sRolloutDone = !!app && !!nu && nu.replicas === app.replicas && old === 0 && pods.filter((p) => p.owner === nu.name && p.ready).length === app.replicas && app.replicas > 0
  // what the files on the laptop say (so a rule can tell that the learner fixed the manifest before applying it)
  const f = (n: string) => w.fs.local[`${LOCAL_PROJECT}/k8s/${n}`]?.content ?? ''
  d.k8sSecretFileOk = /\bDB_PASSWORD:/.test(f('secret.yaml'))
  d.k8sAppFileTagOk = /shop:1\.0\.0-(baseline|slowboot)\b/.test(f('app.yaml'))
  d.k8sAppFileCpuOk = /cpu:\s*100m/.test(f('app.yaml'))
  d.k8sAppFileStartup = /startupProbe:/.test(f('app.yaml'))
  d.k8sHpaFile = /kind:\s*HorizontalPodAutoscaler/.test(f('hpa.yaml'))
  void k8s
}

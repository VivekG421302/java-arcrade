// Health badges for the topology map, derived ONLY from the simulated world (spec 4.4.3). No component hard-codes a badge.
import type { HealthBadge } from '../types'
import { listensOn } from './nginx'
import { dbReachable, instanceState, rdsState, targetHealth } from './cloud'
import { appProc, pgAccepting, ufwBlocks, type World } from './world'

export const BADGE_META: Record<HealthBadge, { emoji: string; label: string; tone: 'ok' | 'warn' | 'bad' }> = {
  RUNNING: { emoji: '🟢', label: 'RUNNING', tone: 'ok' },
  CRASHED: { emoji: '🔴', label: 'CRASHED', tone: 'bad' },
  '502_BAD_GATEWAY': { emoji: '🟠', label: '502 BAD GATEWAY', tone: 'warn' },
  DB_CONN_REFUSED: { emoji: '🔴', label: 'DB_CONN_REFUSED', tone: 'bad' },
  PENDING: { emoji: '🟡', label: 'PENDING', tone: 'warn' },
  CrashLoopBackOff: { emoji: '🔴', label: 'CrashLoopBackOff', tone: 'bad' },
}

export type Badges = Record<'customer' | 'laptop' | 'vps' | 'app' | 'db' | 'nginx' | 'systemd', HealthBadge> & { redis?: HealthBadge }

/** nginx has at least one proxying server block whose upstream is not answering. */
export const upstreamBroken = (w: World) => !!w.x.nginx.loaded?.servers.some((s) => s.proxy !== null && (s.proxy !== 8080 || !appProc(w)))

/** From Stage 4 on the app and the database are containers, so their badges come from the container states. */
function dockerBadges(w: World): Badges {
  const cs = w.x.docker?.containers ?? []
  const svc = (s: string, n: string) => cs.find((c) => c.name === n || (c.labels?.['com.docker.compose.service'] === s && c.labels?.['com.docker.compose.project'] === 'shop'))
  const appC = svc('app', 'shop-app'), dbC = svc('db', 'db')   // Stage 4 names, or the compose services of Stage 5
  const badge = (c: typeof appC): HealthBadge => {
    if (!c) return 'PENDING'
    if (c.status === 'running') return 'RUNNING'
    if (c.status === 'restarting') return 'CrashLoopBackOff'
    if (c.exitCode === 1 && c.logs.some((l) => /refused|UnknownHost/.test(l))) return 'DB_CONN_REFUSED'
    return 'CRASHED'
  }
  const nginxC = svc('nginx', 'nginx-container'), redisC = svc('redis', 'redis')
  const app = badge(appC)
  const published = cs.some((c) => c.status === 'running' && c.ports.length > 0 && (c === appC || c.labels?.['com.docker.compose.service'] === 'nginx'))   // the app itself, or the nginx container in front of it
  return { customer: published ? 'RUNNING' : 'PENDING', laptop: 'RUNNING', vps: 'RUNNING', app, db: badge(dbC), nginx: badge(nginxC), systemd: 'PENDING', redis: badge(redisC) }
}

/** From Stage 6 on the shop is a cloud account: the load balancer, the app instances and the managed database come from the cloud model. */
function cloudBadges(w: World): Badges {
  const c = w.x.cloud!
  const alb = c.albs[0], tg = c.tgs[0]
  const running = c.instances.filter((i) => instanceState(w, i) === 'running')
  const healthy = tg ? tg.targets.filter((t) => targetHealth(w, tg, t.id).state === 'healthy').length : 0
  const albUp = !!alb && w.clock >= alb.readyAt && alb.listeners.length > 0
  const nginx: HealthBadge = !albUp || !tg || !tg.targets.length ? 'PENDING' : healthy > 0 ? 'RUNNING' : '502_BAD_GATEWAY'
  let app: HealthBadge = 'PENDING'
  if (c.instances.length) {
    if (!running.length) app = 'CRASHED'
    else if (running.some((i) => !dbReachable(w, i).ok)) app = 'DB_CONN_REFUSED'
    else if (running.some((i) => i.leak && i.loaded)) app = 'CRASHED'
    else if (running.length < c.instances.filter((i) => instanceState(w, i) !== 'terminated').length) app = '502_BAD_GATEWAY'
    else app = 'RUNNING'
  }
  const rds = c.rds[0]
  return { customer: nginx, laptop: 'RUNNING', vps: 'RUNNING', app, db: !rds || rdsState(w, rds) !== 'available' ? 'PENDING' : 'RUNNING', nginx, systemd: 'PENDING' }
}

/** A line on the map in a cloud world (null: not a cloud world). */
export function cloudEdgeState(w: World, from: string, to: string): 'live' | 'broken' | 'idle' | null {
  if (!(w.state.stage >= 6 && w.x.cloud?.vpcs.length)) return null
  const c = w.x.cloud, alb = c.albs[0], tg = c.tgs[0], rds = c.rds[0]
  const running = c.instances.filter((i) => instanceState(w, i) === 'running')
  const healthy = tg ? tg.targets.filter((t) => targetHealth(w, tg, t.id).state === 'healthy').length : 0
  const albUp = !!alb && w.clock >= alb.readyAt && alb.listeners.length > 0
  switch (`${from}>${to}`) {
    case 'customer>nginx': return albUp ? 'live' : alb ? 'broken' : 'idle'
    case 'nginx>app': return !albUp || !tg?.targets.length ? 'idle' : healthy > 0 ? 'live' : 'broken'
    case 'app>db': return !running.length || !rds ? 'idle' : running.every((i) => dbReachable(w, i).ok) && rdsState(w, rds) === 'available' ? 'live' : 'broken'
    case 'laptop>vps': return 'live'
    case 'vps>app': return running.length ? 'live' : 'idle'
    default: return null
  }
}

/** From Stage 7 on the interesting health is the delivery line: the pipeline's last run, the registry, and what production runs. */
function prodApp(w: World) {
  const c = w.x.docker?.containers.find((x) => x.labels?.['com.docker.compose.service'] === 'app')
  const img = c ? w.x.docker?.images.find((i) => `${i.repo}:${i.tag}` === c.image) : undefined
  const healthy = !!c && c.status === 'running' && !(img?.bugs ?? []).some((b) => b === 'health503' || b === 'npe')
  return { c, img, healthy }
}
function ciBadges(w: World): Badges {
  const s = w.x.ci!
  const { c, healthy } = prodApp(w)
  const last = s.runs[s.runs.length - 1]
  const db = w.x.docker?.containers.find((x) => x.labels?.['com.docker.compose.service'] === 'db')
  return {
    customer: healthy ? 'RUNNING' : c ? 'CRASHED' : 'PENDING', laptop: 'RUNNING', vps: 'RUNNING',
    app: !c ? 'PENDING' : healthy ? 'RUNNING' : 'CRASHED',
    db: db ? (db.status === 'running' ? 'RUNNING' : 'CRASHED') : 'PENDING',
    nginx: Object.keys(s.registry).length ? 'RUNNING' : 'PENDING',
    systemd: !last ? 'PENDING' : last.conclusion === 'success' ? 'RUNNING' : 'CRASHED',
  }
}

/** A line on the map in a CI world (null: not a CI world). */
export function ciEdgeState(w: World, from: string, to: string): 'live' | 'broken' | 'idle' | null {
  if (!(w.state.stage >= 7 && w.x.ci)) return null
  const s = w.x.ci, last = s.runs[s.runs.length - 1]
  const { c, healthy } = prodApp(w)
  switch (`${from}>${to}`) {
    case 'laptop>systemd': return last ? 'live' : 'idle'
    case 'systemd>nginx': return !last ? 'idle' : last.conclusion === 'success' ? 'live' : 'broken'
    case 'nginx>app': return !c ? 'idle' : c.status === 'running' ? 'live' : 'broken'
    case 'customer>app': return !c ? 'idle' : healthy ? 'live' : 'broken'
    default: return null
  }
}

/** From Stage 8 on the shop is a Kubernetes cluster: the ingress, the shop-app pods and the database pod. */
function k8sBadges(w: World): Badges {
  const k = w.x.k8s!
  const rsNames = new Set(k.rs.filter((r) => r.deploy === 'shop-app').map((r) => r.name))
  const pods = k.pods.filter((p) => rsNames.has(p.owner) && p.phase !== 'Terminating')
  const app = k.workloads.find((x) => x.kind === 'Deployment' && x.name === 'shop-app')
  const ready = pods.filter((p) => p.ready).length
  const crash = pods.some((p) => p.backoffUntil !== undefined), pull = pods.some((p) => p.reason === 'ErrImagePull' || p.reason === 'ImagePullBackOff'), pending = pods.some((p) => !p.node)
  let appB: HealthBadge = 'PENDING'
  if (app) appB = crash ? 'CrashLoopBackOff' : pull ? 'CRASHED' : pending || ready === 0 ? 'PENDING' : ready >= app.replicas ? 'RUNNING' : '502_BAD_GATEWAY'
  const dbPod = k.pods.find((p) => p.owner === 'db' && p.phase !== 'Terminating')
  const dbB: HealthBadge = !dbPod ? 'PENDING' : dbPod.backoffUntil === undefined && dbPod.ready ? 'RUNNING' : dbPod.backoffUntil !== undefined ? 'CrashLoopBackOff' : 'PENDING'
  const ing = k.ings.length > 0, svc = k.svcs.find((s) => s.name === 'shop-app')
  const eps = svc ? k.pods.filter((p) => p.phase === 'Running' && p.ready && Object.entries(svc.selector).every(([a, b]) => p.labels[a] === b)).length : 0
  const gate: HealthBadge = !ing ? 'PENDING' : eps > 0 ? 'RUNNING' : '502_BAD_GATEWAY'
  return { customer: gate, laptop: 'RUNNING', vps: 'RUNNING', app: appB, db: dbB, nginx: gate, systemd: 'PENDING' }
}

/** A line on the map in a Kubernetes world (null: not one). */
export function k8sEdgeState(w: World, from: string, to: string): 'live' | 'broken' | 'idle' | null {
  if (!(w.state.stage >= 8 && w.x.k8s)) return null
  const k = w.x.k8s
  const svc = k.svcs.find((s) => s.name === 'shop-app')
  const eps = svc ? k.pods.filter((p) => p.phase === 'Running' && p.ready && Object.entries(svc.selector).every(([a, b]) => p.labels[a] === b)).length : 0
  const dbReady = k.pods.some((p) => p.owner === 'db' && p.ready)
  const crash = k.pods.some((p) => p.ownerKind === 'ReplicaSet' && p.backoffUntil !== undefined)
  switch (`${from}>${to}`) {
    case 'customer>nginx': return k.ings.length ? 'live' : 'idle'
    case 'nginx>app': return !k.ings.length ? 'idle' : eps > 0 ? 'live' : 'broken'
    case 'app>db': return !dbReady ? 'idle' : crash || eps === 0 ? 'broken' : 'live'
    case 'laptop>vps': return 'live'
    default: return 'idle'
  }
}

export function deriveBadges(w: World): Badges {
  if (w.state.stage >= 8 && w.x.k8s) return k8sBadges(w)
  if (w.state.stage >= 7 && w.x.ci) return ciBadges(w)
  if (w.state.stage >= 6 && w.x.cloud?.vpcs.length) return cloudBadges(w)
  if (w.state.stage >= 6 && w.x.cloud) return { customer: 'PENDING', laptop: 'RUNNING', vps: 'RUNNING', app: 'PENDING', db: 'PENDING', nginx: 'PENDING', systemd: 'PENDING' }
  if (w.state.stage >= 4 && w.x.docker) return dockerBadges(w)
  const s = w.state
  const appUp = !!appProc(w)
  const unit = w.x.sd.units.springboot
  const looping = unit?.active === 'activating'
  const db: HealthBadge = !s.packages.postgresql ? 'PENDING' : !w.x.pg.running ? 'CRASHED' : !pgAccepting(w) ? 'DB_CONN_REFUSED' : 'RUNNING'
  let app: HealthBadge
  if (appUp) app = 'RUNNING'
  else if (looping) app = 'CrashLoopBackOff'
  else if (w.x.app.lastExit === 'db-refused') app = 'DB_CONN_REFUSED'
  else if (w.x.app.everStarted) app = 'CRASHED'
  else app = 'PENDING'
  const ngUp = listensOn(w, 80) || listensOn(w, 443)
  const nginx: HealthBadge = !w.x.nginx.installed ? 'PENDING' : !w.x.nginx.running ? 'CRASHED' : upstreamBroken(w) ? '502_BAD_GATEWAY' : 'RUNNING'
  const systemd: HealthBadge = !unit ? 'PENDING' : unit.active === 'active' ? 'RUNNING' : looping ? 'CrashLoopBackOff' : unit.active === 'failed' ? 'CRASHED' : 'PENDING'
  const reachable = (ngUp && (!ufwBlocks(w, 80) || !ufwBlocks(w, 443))) || (appUp && !ufwBlocks(w, 8080))
  return { customer: reachable ? 'RUNNING' : 'PENDING', laptop: 'RUNNING', vps: 'RUNNING', app, db, nginx, systemd }
}

/** From Stage 4 on, a line on the map is live when the containers at both ends really talk (null: not a Docker world, use the host rules). */
export function dockerEdgeState(w: World, from: string, to: string): 'live' | 'broken' | 'idle' | null {
  if (!(w.state.stage >= 4 && w.x.docker)) return null
  const cs = w.x.docker.containers
  const svc = (s: string, n: string) => cs.find((c) => c.name === n || (c.labels?.['com.docker.compose.service'] === s && c.labels?.['com.docker.compose.project'] === 'shop'))
  const app = svc('app', 'shop-app'), db = svc('db', 'db'), nginx = svc('nginx', 'nginx-container'), redis = svc('redis', 'redis')
  const up = (c: typeof app) => !!c && c.status === 'running'
  const appOk = up(app) && !app!.degraded
  switch (`${from}>${to}`) {
    case 'customer>app': return up(app) && app!.ports.length > 0 ? 'live' : app ? 'broken' : 'idle'
    case 'customer>nginx': return up(nginx) && nginx!.ports.length > 0 ? 'live' : nginx ? 'broken' : 'idle'
    case 'nginx>app': return !up(nginx) ? 'idle' : appOk ? 'live' : 'broken'
    case 'app>db': return appOk && up(db) ? 'live' : app && (app.status !== 'running' || app.degraded) && app.logs.some((l) => /refused|UnknownHost/.test(l)) ? 'broken' : 'idle'
    case 'app>redis': return up(app) && up(redis) ? 'live' : 'idle'
    case 'vps>app': case 'vps>nginx': return up(from === 'vps' && to === 'nginx' ? nginx : app) ? 'live' : 'idle'
    default: return null
  }
}

// Health badges for the topology map, derived ONLY from the simulated world (spec 4.4.3). No component hard-codes a badge.
import type { HealthBadge } from '../types'
import { listensOn } from './nginx'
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

export function deriveBadges(w: World): Badges {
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

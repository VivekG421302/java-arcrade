// Stage 5: a minimal command context so builders and the rule-fact deriver can use the compose loader and `composeUp` without a terminal,
// and the derived facts that lab rules read (`x.d.*`).
import { loadProject, PROJECT_LABEL, SERVICE_LABEL } from './compose'
import { healthOf } from './docker'
import { resolvePath } from './fs'
import type { CmdCtx } from './shellTypes'
import type { World } from './world'

export const SHOP_DIR = '/home/ubuntu/shop-app'

export function silentCtx(w: World, cwd = SHOP_DIR): CmdCtx {
  return { w, fs: w.fs.remote, env: {}, user: 'ubuntu', host: 'remote', home: '/home/ubuntu', abs: (p: string) => resolvePath(p, cwd, '/home/ubuntu'), out: () => undefined, err: () => undefined, tip: () => undefined } as unknown as CmdCtx
}

export function deriveCompose(w: World) {
  const d = w.x.d
  const r = w.fs.remote
  const file = r[`${SHOP_DIR}/docker-compose.yml`]
  const env = r[`${SHOP_DIR}/.env`]
  d.envFile = !env ? 'missing' : /^DB_PASSWORD=\S+/m.test(env.content ?? '') ? 'ok' : 'invalid'
  d.envPrivate = env?.mode === '600'
  d.composeFile = 'missing'; d.composeHealthGate = false; d.composeBackend = false; d.composeLiteralPw = false
  if (file) {
    d.composeLiteralPw = /\$\$\{\s*DB_PASSWORD\s*\}/.test(file.content ?? '')
    const res = loadProject(silentCtx(w), SHOP_DIR, {})
    if ('project' in res) {
      const p = res.project
      d.composeFile = 'ok'
      d.composeHealthGate = !!p.services.db?.health && !!p.services.app?.deps.some((x) => x.name === 'db' && x.condition === 'service_healthy')
      d.composeBackend = !!p.services.app?.nets.includes('backend')
    } else d.composeFile = 'invalid'
  }
  const cts = w.x.docker?.containers ?? []
  const by = (s: string) => cts.find((c) => c.labels?.[PROJECT_LABEL] === 'shop' && c.labels?.[SERVICE_LABEL] === s)
  for (const s of ['app', 'db', 'nginx', 'redis'] as const) d[`svc_${s}`] = by(s)?.status ?? 'missing'
  const db = by('db'), app = by('app')
  d.svcDbHealth = db ? healthOf(w, db) : ''
  d.svcAppOnBackend = !!app?.nets.includes('shop_backend')
  d.svcAllUp = ['app', 'db', 'nginx', 'redis'].every((s) => by(s)?.status === 'running')
  d.svcAppRestarts = app?.restartCount ?? 0
}

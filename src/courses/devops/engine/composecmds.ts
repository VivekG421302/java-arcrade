// `docker compose ...` (and the old `docker-compose` spelling): config, up, down, ps, logs, exec, restart, stop, start, build, pull, version.
import { base } from './fs'
import { dk, findImage, healthOf, settleDocker, startContainer, type DContainer } from './docker'
import { execIn } from './dockercmds'
import { composeDown, composeUp, loadProject, order, projectContainers, renderConfig, serviceContainer, type CProject } from './compose'
import type { CmdCtx, CmdFn } from './shellTypes'

const rel = (from: number, now: number) => {
  const s = Math.max(0, now - from)
  if (s < 2) return 'Less than a second'
  if (s < 60) return `${s} seconds`
  if (s < 3600) return `${Math.floor(s / 60)} minute${Math.floor(s / 60) === 1 ? '' : 's'}`
  if (s < 86400) return s < 7200 ? 'About an hour' : `${Math.floor(s / 3600)} hours`
  return `${Math.floor(s / 86400)} day${Math.floor(s / 86400) === 1 ? '' : 's'}`
}

export function containerStatus(c: CmdCtx, ct: DContainer): string {
  const w = c.w
  if (ct.status === 'running') {
    const h = healthOf(w, ct)
    return `Up ${rel(ct.startedAt, w.clock).toLowerCase()}${h === 'healthy' ? ' (healthy)' : h === 'starting' ? ' (health: starting)' : h === 'unhealthy' ? ' (unhealthy)' : ''}`
  }
  if (ct.status === 'restarting') return `Restarting (${ct.exitCode}) ${rel(ct.finishedAt, w.clock)} ago`
  return `Exited (${ct.exitCode}) ${rel(ct.finishedAt || ct.startedAt, w.clock)} ago`
}

export const composeMain = (c: CmdCtx, args: string[]): number | Promise<number> => {
  const w = c.w
  // global options before the subcommand
  let file: string | undefined, pname: string | undefined, envFile: string | undefined, dir: string | undefined
  let i = 0
  while (i < args.length && args[i].startsWith('-')) {
    const a = args[i]
    if (a === '-f' || a === '--file') file = args[++i]
    else if (a === '-p' || a === '--project-name') pname = args[++i]
    else if (a === '--env-file') envFile = args[++i]
    else if (a === '--project-directory') dir = args[++i]
    else if (a === '--version' || a === '-v') { c.out('Docker Compose version v2.29.7'); return 0 }
    i++
  }
  const [sub, ...rest] = args.slice(i)
  if (!sub || sub === 'help' || sub === '--help') {
    ['Usage:  docker compose [OPTIONS] COMMAND', '', 'Define and run multi-container applications with Docker.', '', 'Commands:', '  build       Build or rebuild services', '  config      Parse, resolve and render compose file in canonical format', '  down        Stop and remove containers, networks', '  exec        Execute a command in a running container', '  logs        View output from containers', '  ps          List containers', '  restart     Restart service containers', '  start       Start services', '  stop        Stop services', '  up          Create and start containers', '  version     Show the Docker Compose version information'].forEach((l) => c.out(l))
    return 0
  }
  if (sub === 'version') { c.out('Docker Compose version v2.29.7'); return 0 }
  const proj = c.abs(dir ?? '.')
  const res = loadProject(c, proj, { file, name: pname, envFile })
  if ('err' in res) { res.err.forEach((l) => c.err(l)); return 1 }
  const p: CProject = res.project
  p.warnings.forEach((l) => c.err(`WARN[0000] ${l}`))
  const d = dk(w)
  const flags = new Set(rest.filter((a) => a.startsWith('-')))
  const names = rest.filter((a) => !a.startsWith('-'))
  const unknown = names.find((n) => !p.services[n] && !['exec', 'logs'].includes(sub))
  const svcArg = (list: string[]) => { const bad = list.find((n) => !p.services[n]); if (bad) { c.err(`no such service: ${bad}`); return false } return true }
  void unknown

  switch (sub) {
    case 'config': {
      if (flags.has('-q') || flags.has('--quiet')) return 0
      if (flags.has('--services')) { Object.keys(p.services).sort().forEach((s) => c.out(s)); return 0 }
      renderConfig(p).forEach((l) => c.out(l))
      return 0
    }
    case 'up': {
      if (!svcArg(names)) return 1
      const code = composeUp(c, p, { build: flags.has('--build'), force: flags.has('--force-recreate'), only: names })
      if (code === 0 && !flags.has('-d') && !flags.has('--detach')) c.tip('Without -d, compose stays attached and streams every log in your terminal. Use docker compose up -d to run it in the background.')
      return code
    }
    case 'down': return composeDown(c, p, flags.has('-v') || flags.has('--volumes'))
    case 'ps': {
      const all = flags.has('-a') || flags.has('--all')
      const list = order(p).map((s) => serviceContainer(w, p, s)).filter((x): x is DContainer => !!x && (all || x.status !== 'exited' || true))
      const rows = [['NAME', 'IMAGE', 'COMMAND', 'SERVICE', 'CREATED', 'STATUS', 'PORTS'], ...list.filter((x) => all || x.status !== 'exited').map((x) => {
        const img = findImage(w, x.image)
        const cmd = `"${[...(img?.entrypoint ?? []), ...(img?.cmd ?? [])].join(' ')}"`
        const ports = x.status !== 'running' ? '' : [...x.ports.map((q) => `0.0.0.0:${q.host}->${q.ctr}/tcp, :::${q.host}->${q.ctr}/tcp`), ...(img?.expose ?? []).filter((e) => !x.ports.some((q) => q.ctr === e)).map((e) => `${e}/tcp`)].join(', ')
        return [x.name, x.image, cmd.length > 22 ? `${cmd.slice(0, 20)}…"` : cmd, x.labels?.['com.docker.compose.service'] ?? '', `${rel(x.created, w.clock)} ago`, containerStatus(c, x), ports]
      })]
      const wd = rows[0].map((_, k) => Math.max(...rows.map((r) => r[k].length)))
      rows.forEach((r) => c.out(r.map((x, k) => (k === r.length - 1 ? x : x.padEnd(wd[k] + 3))).join('').trimEnd()))
      return 0
    }
    case 'logs': {
      if (!svcArg(names)) return 1
      const follow = flags.has('-f') || flags.has('--follow')
      const ti = rest.findIndex((a) => a === '--tail' || a === '-n'), tail = ti >= 0 ? Number(rest[ti + 1]) : Infinity
      const pick = (names.filter((n) => !(ti >= 0 && n === rest[ti + 1])).length ? names.filter((n) => !(ti >= 0 && n === rest[ti + 1])) : order(p))
      const cts = pick.map((s) => serviceContainer(w, p, s)).filter((x): x is DContainer => !!x)
      const width = Math.max(0, ...cts.map((x) => x.name.length))
      for (const ct of cts) (Number.isFinite(tail) ? ct.logs.slice(-tail) : ct.logs).forEach((l) => c.out(`${ct.name.padEnd(width)}  | ${l}`))
      if (follow && cts.length === 1 && cts[0].status === 'running') c.result.hold = { kind: 'follow', host: 'remote', label: `docker compose logs -f ${pick[0]}`, path: `docker:${cts[0].name}` }
      return 0
    }
    case 'exec': {
      const args2 = rest.filter((a) => a !== '-T')
      const extra: Record<string, string> = {}
      let k = 0
      while (k < args2.length && args2[k].startsWith('-')) { if (args2[k] === '-e') { const [kk, ...v] = (args2[k + 1] ?? '').split('='); extra[kk] = v.join('='); k++ } else if (args2[k] === '-u' || args2[k] === '-w') k++; k++ }
      const svc = args2[k]
      if (!svc) { c.err('"docker compose exec" requires at least 2 arguments'); return 1 }
      if (!p.services[svc]) { c.err(`no such service: ${svc}`); return 1 }
      const ct = serviceContainer(w, p, svc)
      if (!ct || ct.status !== 'running') { c.err(`service "${svc}" is not running`); return 1 }
      const code = execIn(c, ct, args2.slice(k + 1), extra)
      settleDocker(w)
      return code
    }
    case 'restart': case 'stop': case 'start': case 'kill': {
      if (!svcArg(names)) return 1
      const lines: string[] = []
      for (const s of names.length ? names : order(p)) {
        const ct = serviceContainer(w, p, s)
        if (!ct) { c.err(`no container found for service "${s}"`); continue }
        if (sub === 'stop' || sub === 'kill' || sub === 'restart') { if (ct.status === 'running' || ct.status === 'restarting') { ct.status = 'exited'; ct.exitCode = sub === 'kill' ? 137 : 0; ct.finishedAt = w.clock; ct.manualStop = true } }
        if (sub === 'start' || sub === 'restart') { ct.manualStop = false; startContainer(w, ct) }
        lines.push(` ✔ Container ${ct.name}  ${sub === 'stop' ? 'Stopped' : sub === 'kill' ? 'Killed' : sub === 'start' ? 'Started' : 'Started'}`)
      }
      c.out(`[+] Running ${lines.length}/${lines.length}`); lines.forEach((l) => c.out(l))
      settleDocker(w)
      return 0
    }
    case 'build': case 'pull': {
      if (!svcArg(names)) return 1
      c.out(sub === 'build' ? 'Use docker compose up --build to build and start in one step.' : 'Images are pulled automatically by docker compose up.')
      return 0
    }
    default:
      c.err(`docker: 'compose ${sub}' is not a docker compose command.`)
      return 1
  }
}
void base
const compose: CmdFn = (c) => composeMain(c, c.argv.slice(1))
export const COMPOSE: Record<string, CmdFn> = { 'docker-compose': compose }

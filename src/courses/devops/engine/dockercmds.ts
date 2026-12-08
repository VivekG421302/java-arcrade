// The `docker` command (Stage 4). Talks to the model in docker.ts; runs on the server only (the laptop has no daemon).
import { base, can, join, resolveLink } from './fs'
import {
  buildImage, dbEnv, dbStore, dk, dockerSql, findImage, hex, MB, nextId, parseMem, pullImage, resolveContainer, settleDocker, short, sizeLabel, splitRef, startContainer,
  type DContainer, type DImage, type DMount,
} from './docker'
import type { CmdCtx, CmdFn } from './shellTypes'
import { composeMain, containerStatus } from './composecmds'

const rel = (w: number, now: number) => {
  const s = Math.max(0, now - w)
  if (s < 2) return 'Less than a second'
  if (s < 60) return `${s} seconds`
  if (s < 3600) return `${Math.floor(s / 60)} minute${Math.floor(s / 60) === 1 ? '' : 's'}`
  if (s < 86400) return s < 7200 ? 'About an hour' : `${Math.floor(s / 3600)} hours`
  return `${Math.floor(s / 86400)} day${Math.floor(s / 86400) === 1 ? '' : 's'}`
}
const table = (rows: string[][]) => {
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)))
  return rows.map((r) => r.map((x, i) => (i === r.length - 1 ? x : x.padEnd(w[i] + 3))).join(''))
}
const ipOf = (c: DContainer, net: string, all: DContainer[]) => {
  const n = all.filter((x) => x.nets.includes(net)).indexOf(c) + 2
  return `${net === 'bridge' ? '172.17' : '172.18'}.0.${n}`
}
const cmdOf = (c: DContainer, img: DImage | undefined) => `"${[...(img?.entrypoint ?? []), ...(img?.cmd ?? [])].join(' ') || c.cmd || ''}"`

function daemonCheck(c: CmdCtx): boolean {
  if (c.host === 'local') { c.err('Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?'); c.tip('Docker runs on the server. Log in with ssh first, then run docker there.'); return false }
  if (!dk(c.w).installed) { c.err("Command 'docker' not found, but can be installed with:"); c.err(''); c.err('sudo apt install docker.io'); return false }
  return true
}

// ---------- option parsing for `docker run` ----------

interface RunOpts { detach: boolean; rm: boolean; name?: string; ports: string[]; env: string[]; vols: string[]; net?: string; mem?: string; restart?: string; user?: string; entry?: string; image?: string; cmd: string[]; envFiles: string[] }
function parseRun(args: string[]): RunOpts | string {
  const o: RunOpts = { detach: false, rm: false, ports: [], env: [], vols: [], cmd: [], envFiles: [] }
  const withVal: Record<string, (v: string) => void> = {
    '-p': (v) => o.ports.push(v), '--publish': (v) => o.ports.push(v), '-e': (v) => o.env.push(v), '--env': (v) => o.env.push(v), '--env-file': (v) => o.envFiles.push(v),
    '-v': (v) => o.vols.push(v), '--volume': (v) => o.vols.push(v), '--name': (v) => { o.name = v }, '--network': (v) => { o.net = v }, '--net': (v) => { o.net = v },
    '-m': (v) => { o.mem = v }, '--memory': (v) => { o.mem = v }, '--restart': (v) => { o.restart = v }, '-u': (v) => { o.user = v }, '--user': (v) => { o.user = v }, '--entrypoint': (v) => { o.entry = v },
    '-w': () => {}, '--workdir': () => {}, '--hostname': () => {}, '-h': () => {}, '--cpus': () => {},
  }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (o.image !== undefined) { o.cmd.push(a); continue }
    if (a.startsWith('--') && a.includes('=')) { const [k, ...v] = a.split('='); const f = withVal[k]; if (!f) return `unknown flag: ${k}`; f(v.join('=')); continue }
    if (withVal[a]) { const v = args[++i]; if (v === undefined) return `flag needs an argument: '${a.replace(/^-+/, '')}' in ${a}`; withVal[a](v); continue }
    if (/^-m.+/.test(a) && !a.startsWith('--')) { o.mem = a.slice(2); continue }
    if (a === '-d' || a === '--detach') { o.detach = true; continue }
    if (a === '--rm') { o.rm = true; continue }
    if (/^-[itdP]+$/.test(a)) { if (a.includes('d')) o.detach = true; continue }
    if (a.startsWith('-')) return `unknown shorthand flag: '${a.replace(/^-+/, '')[0]}' in ${a}`
    o.image = a
  }
  return o
}

// ---------- running a command inside a container ----------

export function execIn(c: CmdCtx, ct: DContainer, argv: string[], envExtra: Record<string, string> = {}): number {
  const w = c.w
  const img = findImage(w, ct.image)
  const user = img?.user || 'root'
  if (!argv.length) { c.err('OCI runtime exec failed: exec failed: unable to start container process: exec: no command specified'); return 126 }
  // sh -c "a && b; c"
  if ((argv[0] === 'sh' || argv[0] === 'bash' || argv[0] === '/bin/sh') && argv[1] === '-c' && argv[2] !== undefined) {
    let code = 0
    for (const part of argv[2].split(/\s*(?:&&|;)\s*/).filter(Boolean)) { code = execIn(c, ct, part.match(/"[^"]*"|'[^']*'|\S+/g)!.map((x) => x.replace(/^["']|["']$/g, '')), envExtra); if (code !== 0 && /&&/.test(argv[2])) break }
    return code
  }
  if (argv[0] === 'sh' || argv[0] === 'bash' || argv[0] === '/bin/sh') { c.err('An interactive shell inside a container is not simulated here. Run one command at a time, e.g. docker exec NAME java -version, or sh -c "..." for several.'); return 0 }
  const cmd = argv[0]
  switch (cmd) {
    case 'echo': c.out(argv.slice(1).join(' ')); return 0
    case 'hostname': c.out(short(ct.id)); return 0
    case 'whoami': c.out(user); return 0
    case 'id': c.out(user === 'root' ? 'uid=0(root) gid=0(root) groups=0(root)' : `uid=100(${user}) gid=101(${user}) groups=101(${user})`); return 0
    case 'pwd': c.out(img?.kind === 'app' ? '/app' : '/'); return 0
    case 'ls': if (img?.kind === 'app') { c.out('app.jar'); return 0 } c.out('bin  etc  home  lib  tmp  usr  var'); return 0
    case 'cat':
      if (argv[1] === '/etc/os-release') { ['NAME="Alpine Linux"', 'ID=alpine', 'VERSION_ID=3.20.3', 'PRETTY_NAME="Alpine Linux v3.20"'].forEach((l) => c.out(l)); return 0 }
      c.err(`cat: can't open '${argv[1]}': No such file or directory`); return 1
    case 'env': {
      const all = { PATH: '/opt/java/openjdk/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', HOSTNAME: short(ct.id), ...(img?.env ?? {}), ...ct.env, ...envExtra, HOME: user === 'root' ? '/root' : `/home/${user}` }
      Object.entries(all).forEach(([k, v]) => c.out(`${k}=${v}`)); return 0
    }
    case 'java':
      if (img?.kind === 'app' || img?.repo.includes('temurin') || img?.repo.includes('maven')) {
        if (argv[1] === '-version' || argv[1] === '--version') { ['openjdk version "17.0.13" 2024-10-15', 'OpenJDK Runtime Environment Temurin-17.0.13+11 (build 17.0.13+11)', 'OpenJDK 64-Bit Server VM Temurin-17.0.13+11 (build 17.0.13+11, mixed mode, sharing)'].forEach((l) => c.err(l)); return 0 }
      }
      c.err('java: not found'); return 127
    case 'psql': {
      if (img?.kind !== 'db') { c.err('sh: psql: not found'); return 127 }
      const get = (f: string, d: string) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d }
      const e = dbEnv(ct)
      const r = dockerSql(w, ct, get('-c', ''), get('-U', 'root'), get('-d', get('-U', 'root') ?? e.db))
      r.out.forEach((l) => c.out(l)); r.err.forEach((l) => c.err(l)); return r.err.length ? 1 : 0
    }
    case 'getent': {
      const host = argv[2]
      const t = host ? resolveContainer(w, ct, host) : undefined
      const shared = t?.nets.find((n) => ct.nets.includes(n) && n !== 'bridge')
      if (argv[1] !== 'hosts' || !t || !shared) return 2   // an empty answer, exit status 2: the name does not resolve here
      c.out(`${ipOf(t, shared, dk(w).containers)}      ${host}`)
      return 0
    }
    case 'pg_isready': if (img?.kind === 'db') { c.out('/var/run/postgresql:5432 - accepting connections'); return 0 } c.err('sh: pg_isready: not found'); return 127
    case 'nc': {
      const args = argv.slice(1).filter((a) => !a.startsWith('-'))
      const [host, port] = args
      if (!host || !port) { c.err('nc: usage: nc [-zv] host port'); return 1 }
      const own = (img?.expose ?? []).includes(Number(port)) || (img?.kind === 'app' && port === '8080')
      if (host === 'localhost' || host === '127.0.0.1') {
        if (own) { c.out(`${host} (127.0.0.1:${port}) open`); return 0 }
        c.err(`nc: connect to ${host} (127.0.0.1) port ${port} (tcp) failed: Connection refused`); return 1   // knocking on its own steel wall
      }
      const t = resolveContainer(w, ct, host)
      const shared = t?.nets.find((n) => ct.nets.includes(n) && n !== 'bridge')
      if (!t || !shared) { c.err(`nc: bad address '${host}'`); return 1 }
      const timg = findImage(w, t.image)
      if (t.status === 'running' && ((timg?.expose ?? []).includes(Number(port)) || (timg?.kind === 'app' && port === '8080'))) { c.out(`${host} (${ipOf(t, shared, dk(w).containers)}:${port}) open`); return 0 }
      c.err(`nc: connect to ${host} (${ipOf(t, shared, dk(w).containers)}) port ${port} (tcp) failed: Connection refused`); return 1
    }
    case 'wget': case 'curl': {
      const url = argv.find((a) => /^https?:\/\//.test(a)) ?? argv.slice(1).find((a) => !a.startsWith('-'))
      const m = /^(?:https?:\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/.exec(url ?? '')
      if (img?.kind === 'app' && m && (m[1] === 'localhost' || m[1] === '127.0.0.1') && (m[2] ?? '80') === '8080') {
        const p = m[3] ?? '/'
        c.out(p === '/api/health' ? '{"status":"UP"}' : p === '/' ? '{"service":"shop-app","version":"1.0.0"}' : '{"status":404,"error":"Not Found"}'); return 0
      }
      c.err(`${cmd}: can't connect to remote host (${m?.[1] ?? '?'}): Connection refused`); return 1
    }
    default:
      c.err(`OCI runtime exec failed: exec failed: unable to start container process: exec: "${cmd}": executable file not found in $PATH: unknown`); return 126
  }
}

// ---------- inspect ----------

function inspectContainer(w: CmdCtx['w'], ct: DContainer) {
  const d = dk(w), img = findImage(w, ct.image)
  const nets: Record<string, unknown> = {}
  for (const n of ct.nets) { const net = d.networks.find((x) => x.name === n); nets[n] = { NetworkID: net?.id ?? '', IPAddress: ct.status === 'running' ? ipOf(ct, n, d.containers) : '', Gateway: n === 'bridge' ? '172.17.0.1' : '172.18.0.1', Aliases: n === 'bridge' ? null : [ct.name, short(ct.id)] } }
  return {
    Id: ct.id, Created: new Date(ct.created * 1000).toISOString(), Path: img?.entrypoint[0] ?? img?.cmd[0] ?? '', Args: [...(img?.entrypoint.slice(1) ?? []), ...(img?.cmd ?? [])],
    State: { Status: ct.status, Running: ct.status === 'running', Paused: false, Restarting: ct.status === 'restarting', OOMKilled: ct.oom, Dead: false, Pid: ct.status === 'running' ? 2500 : 0, ExitCode: ct.exitCode, Error: '', StartedAt: new Date(ct.startedAt * 1000).toISOString(), FinishedAt: ct.finishedAt ? new Date(ct.finishedAt * 1000).toISOString() : '0001-01-01T00:00:00Z' },
    Image: `sha256:${img?.id ?? ''}`, Name: `/${ct.name}`, RestartCount: ct.restartCount,
    HostConfig: { Binds: ct.mounts.map((m) => `${m.type === 'volume' ? m.name : m.src}:${m.dest}`), NetworkMode: ct.nets[0] ?? 'default', PortBindings: Object.fromEntries(ct.ports.map((p) => [`${p.ctr}/tcp`, [{ HostIp: '', HostPort: String(p.host) }]])), RestartPolicy: { Name: ct.restart || 'no', MaximumRetryCount: 0 }, Memory: ct.memBytes },
    Mounts: ct.mounts.map((m) => ({ Type: m.type, Name: m.type === 'volume' ? m.name : undefined, Source: m.type === 'volume' ? `/var/lib/docker/volumes/${m.name}/_data` : m.src, Destination: m.dest, Driver: m.type === 'volume' ? 'local' : undefined, Mode: 'z', RW: true, Propagation: '' })),
    Config: { Hostname: short(ct.id), User: img?.user ?? '', Env: [...Object.entries({ ...(img?.env ?? {}), ...ct.env }).map(([k, v]) => `${k}=${v}`), 'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'], Cmd: img?.cmd ?? [], Image: ct.image, Entrypoint: img?.entrypoint ?? [], ExposedPorts: Object.fromEntries((img?.expose ?? []).map((p) => [`${p}/tcp`, {}])) },
    NetworkSettings: { Networks: nets, IPAddress: ct.status === 'running' && ct.nets[0] === 'bridge' ? ipOf(ct, 'bridge', d.containers) : '' },
  }
}

function applyTemplate(tpl: string, obj: unknown): string {
  return tpl.replace(/\{\{\s*(json\s+)?\.([\w.]*)\s*\}\}/g, (_m, js: string | undefined, path: string) => {
    let v: unknown = obj
    for (const k of path.split('.').filter(Boolean)) v = (v as Record<string, unknown> | undefined)?.[k]
    if (js) return JSON.stringify(v ?? null)
    return v === undefined || v === null ? '<no value>' : typeof v === 'object' ? JSON.stringify(v) : String(v)
  })
}

function printJson(c: CmdCtx, arr: unknown[], fmt: string | undefined) {
  if (fmt) arr.forEach((o) => c.out(applyTemplate(fmt, o)))
  else JSON.stringify(arr, null, 4).split('\n').forEach((l) => c.out(l))
}

// ---------- the command ----------

const docker: CmdFn = (c) => {
  const w = c.w
  const [sub, ...rest] = c.argv.slice(1)
  if (sub === '--version' || sub === '-v') { if (!daemonCheck(c)) return 127; c.out('Docker version 27.3.1, build ce12230'); return 0 }
  if (!sub || sub === '--help' || sub === 'help') {
    ['Usage:  docker [OPTIONS] COMMAND', '', 'Common Commands:', '  run         Create and run a new container from an image', '  exec        Execute a command in a running container', '  ps          List containers', '  build       Build an image from a Dockerfile', '  pull        Download an image from a registry', '  images      List images', '  logs        Fetch the logs of a container', '', 'Management Commands:', '  container   Manage containers', '  image       Manage images', '  network     Manage networks', '  volume      Manage volumes'].forEach((l) => c.out(l)); return 0
  }
  if (!daemonCheck(c)) return c.host === 'local' ? 1 : 127
  const d = dk(w)
  const finish = (code: number) => { settleDocker(w); return code }
  const find = (ref: string) => d.containers.find((x) => x.name === ref || x.id.startsWith(ref))
  const noSuch = (ref: string) => { c.err(`Error response from daemon: No such container: ${ref}`); return 1 }
  const grp = (s: string, ...alias: string[]) => [s, ...alias].includes(sub)

  // docker container ls / docker image ls etc. are the long forms
  if (sub === 'compose') return composeMain(c, rest)
  if (sub === 'container' || sub === 'image') {
    const map: Record<string, string> = { ls: sub === 'container' ? 'ps' : 'images', list: sub === 'container' ? 'ps' : 'images', rm: sub === 'container' ? 'rm' : 'rmi', remove: 'rm', inspect: 'inspect', logs: 'logs', stop: 'stop', start: 'start', prune: 'prune', history: 'history', pull: 'pull', build: 'build' }
    const next = map[rest[0]]
    if (!next) { c.err(`docker ${sub}: '${rest[0] ?? ''}' is not a docker ${sub} command.`); return 1 }
    return docker({ ...c, argv: ['docker', next, ...rest.slice(1)] })
  }

  if (sub === 'version' || sub === 'info') {
    if (sub === 'version') { ['Client: Docker Engine - Community', ' Version:           27.3.1', ' API version:       1.47', '', 'Server: Docker Engine - Community', ' Engine:', '  Version:          27.3.1', '  API version:      1.47 (minimum version 1.24)'].forEach((l) => c.out(l)); return 0 }
    ['Client: Docker Engine - Community', ' Version:    27.3.1', '', 'Server:', ` Containers: ${d.containers.length}`, `  Running: ${d.containers.filter((x) => x.status === 'running').length}`, `  Stopped: ${d.containers.filter((x) => x.status !== 'running').length}`, ` Images: ${d.images.length}`, ' Server Version: 27.3.1', ' Storage Driver: overlay2', ' Operating System: Ubuntu 22.04.5 LTS', ' Total Memory: 1.907GiB'].forEach((l) => c.out(l)); return 0
  }

  if (sub === 'pull') {
    const ref = rest.find((a) => !a.startsWith('-'))
    if (!ref) { c.err('docker: "pull" requires 1 argument.'); return 1 }
    const { repo, tag } = splitRef(ref)
    const had = !!findImage(w, ref)
    const img = pullImage(w, ref, true)
    if (!img) { c.err(`Error response from daemon: pull access denied for ${repo}, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed`); return 1 }
    c.out(`${tag}: Pulling from library/${repo}`)
    if (!had) c.out('Pull complete')
    c.out(`Digest: sha256:${hex(img.id.length + 7)}`)
    c.out(had ? `Status: Image is up to date for ${repo}:${tag}` : `Status: Downloaded newer image for ${repo}:${tag}`)
    c.out(`docker.io/library/${repo}:${tag}`)
    return 0
  }

  if (sub === 'build') {
    let tag = '', file = 'Dockerfile', ctxDir = '', noCache = false
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i]
      if (a === '-t' || a === '--tag') tag = rest[++i] ?? ''
      else if (a.startsWith('--tag=')) tag = a.slice(6)
      else if (a === '-f' || a === '--file') file = rest[++i] ?? 'Dockerfile'
      else if (a === '--no-cache') noCache = true
      else if (!a.startsWith('-')) ctxDir = a
    }
    if (!ctxDir) { c.err('docker: \'docker buildx build\' requires 1 argument'); c.err(''); c.err("Usage:  docker buildx build [OPTIONS] PATH | URL | -"); return 1 }
    const dir = c.abs(ctxDir)
    if (!c.fs[dir] || c.fs[dir].type !== 'dir') { c.err(`ERROR: unable to prepare context: path "${ctxDir}" not found`); return 1 }
    if (!tag) tag = 'untagged:latest'
    if (noCache) d.cache = []
    const r = buildImage(w, c.fs, dir, tag, file.startsWith('/') ? file : join(dir, file))
    r.lines.forEach((l) => c.out(l))
    r.err.forEach((l) => c.err(l))
    if (r.ok) c.tip('The jar-building kitchen (stage 1) was thrown away: only the small runtime stage is in the final image. Compare sizes with docker images.')
    return finish(r.ok ? 0 : 1)
  }

  if (sub === 'images') {
    const rows = [['REPOSITORY', 'TAG', 'IMAGE ID', 'CREATED', 'SIZE'], ...d.images.map((i) => [i.repo, i.tag, short(i.id), `${rel(i.created, w.clock)} ago`, sizeLabel(i.sizeMB)])]
    table(rows).forEach((l) => c.out(l)); return 0
  }

  if (sub === 'history') {
    const ref = rest.find((a) => !a.startsWith('-'))
    const img = ref ? findImage(w, ref) : undefined
    if (!img) { c.err(`Error response from daemon: No such image: ${ref ?? ''}`); return 1 }
    const rows = [['IMAGE', 'CREATED', 'CREATED BY', 'SIZE', 'COMMENT'], ...[...img.layers].reverse().map((l, i) => [i === 0 ? short(img.id) : '<missing>', `${rel(img.created, w.clock)} ago`, l.cmd.length > 45 ? `${l.cmd.slice(0, 42)}...` : l.cmd, sizeLabel(l.sizeMB), i === 0 ? 'buildkit.dockerfile.v0' : ''])]
    table(rows).forEach((l) => c.out(l)); return 0
  }

  if (sub === 'rmi') {
    const refs = rest.filter((a) => !a.startsWith('-')), force = rest.includes('-f') || rest.includes('--force')
    let code = 0
    for (const ref of refs) {
      const img = findImage(w, ref)
      if (!img) { c.err(`Error response from daemon: No such image: ${ref}`); code = 1; continue }
      const user = d.containers.find((x) => x.image === `${img.repo}:${img.tag}` || x.image === ref)
      if (user && !force) { c.err(`Error response from daemon: conflict: unable to remove repository reference "${ref}" (must force) - container ${short(user.id)} is using its referenced image ${short(img.id)}`); code = 1; continue }
      d.images = d.images.filter((x) => x !== img)
      c.out(`Untagged: ${img.repo}:${img.tag}`); c.out(`Deleted: sha256:${img.id}`)
    }
    return finish(code)
  }

  if (sub === 'run' || sub === 'create') {
    const o = parseRun(rest)
    if (typeof o === 'string') { c.err(`docker: ${o}.`); c.err(`See 'docker run --help'.`); return 125 }
    if (!o.image) { c.err('docker: "run" requires at least 1 argument.'); c.err("See 'docker run --help'."); return 125 }
    let img = findImage(w, o.image)
    if (!img) {
      const { repo, tag } = splitRef(o.image)
      const pulled = pullImage(w, o.image)
      if (!pulled) { c.err(`Unable to find image '${o.image}' locally`); c.err(`docker: Error response from daemon: pull access denied for ${repo}, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed.`); c.err("See 'docker run --help'."); return 125 }
      c.out(`Unable to find image '${repo}:${tag}' locally`); c.out(`${tag}: Pulling from library/${repo}`); c.out('Pull complete'); c.out(`Digest: sha256:${hex(pulled.id.length + 7)}`); c.out(`Status: Downloaded newer image for ${repo}:${tag}`)
      img = pulled
    }
    if (o.name && d.containers.some((x) => x.name === o.name)) { const e = d.containers.find((x) => x.name === o.name)!; c.err(`docker: Error response from daemon: Conflict. The container name "/${o.name}" is already in use by container "${e.id}". You have to remove (or rename) that container to be able to reuse that name.`); c.err("See 'docker run --help'."); return 125 }
    const nets = o.net ? [o.net] : ['bridge']
    if (o.net && !d.networks.some((n) => n.name === o.net)) { c.err(`docker: Error response from daemon: network ${o.net} not found.`); return 125 }
    const ports: { host: number; ctr: number }[] = []
    for (const p of o.ports) {
      const parts = p.replace(/\/tcp$/, '').split(':')
      const ctr = Number(parts[parts.length - 1]), host = Number(parts[parts.length - 2] ?? parts[parts.length - 1])
      if (!ctr || !host) { c.err(`docker: Error response from daemon: invalid containerPort: ${p}.`); return 125 }
      ports.push({ host, ctr })
    }
    const mem = o.mem ? parseMem(o.mem) : 0
    if (o.mem && mem === null) { c.err(`docker: invalid size: '${o.mem}'.`); return 125 }
    const env: Record<string, string> = {}
    for (const f of o.envFiles) { const e = c.fs[c.abs(f)]; if (!e) { c.err(`docker: open ${f}: no such file or directory.`); return 125 } for (const l of (e.content ?? '').split('\n')) { const m = /^([A-Za-z_]\w*)=(.*)$/.exec(l.trim()); if (m) env[m[1]] = m[2] } }
    for (const e of o.env) { const i = e.indexOf('='); if (i < 0) { if (c.env[e] !== undefined) env[e] = c.env[e] } else env[e.slice(0, i)] = e.slice(i + 1) }
    const mounts: DMount[] = []
    for (const v of o.vols) {
      const [src, dest] = v.split(':')
      if (!dest) { c.err(`docker: Error response from daemon: invalid volume specification: '${v}'`); return 125 }
      if (src.startsWith('/') || src.startsWith('.')) mounts.push({ type: 'bind', name: '', src: c.abs(src), dest })
      else { if (!d.volumes.some((x) => x.name === src)) d.volumes.push({ name: src, created: w.clock, initialized: false, tables: {} }); mounts.push({ type: 'volume', name: src, src: '', dest }) }
    }
    const taken = ports.find((p) => w.state.listeners[String(p.host)] || d.containers.some((x) => x.status === 'running' && x.ports.some((q) => q.host === p.host)))
    const id = nextId(w)
    const name = o.name ?? `${['quirky', 'brave', 'calm', 'eager'][d.seq % 4]}_${['turing', 'curie', 'hopper', 'knuth'][d.seq % 4]}`
    if (taken) { c.err(`docker: Error response from daemon: driver failed programming external connectivity on endpoint ${name} (${hex(d.seq + 3).slice(0, 64)}): Bind for 0.0.0.0:${taken.host} failed: port is already allocated.`); return 125 }
    const ct: DContainer = {
      id, name, image: `${img.repo}:${img.tag}`, status: 'running', exitCode: 0, oom: false, created: w.clock, startedAt: w.clock, finishedAt: 0, ports, env, nets, mounts, memBytes: mem ?? 0,
      restart: o.restart ?? 'no', restartCount: 0, logs: [], tmp: {}, cmd: o.cmd.join(' '), proxyPid: 3100 + d.containers.length,
    }
    d.containers.push(ct)
    // `docker run IMAGE command` runs that command instead of the image's server
    if (o.cmd.length && img.kind !== 'db') {
      const code = execIn(c, ct, o.cmd, {})
      ct.status = 'exited'; ct.exitCode = code; ct.finishedAt = w.clock
      if (o.rm) d.containers = d.containers.filter((x) => x !== ct)
      return finish(code)
    }
    if (sub === 'create') { ct.status = 'exited'; ct.finishedAt = 0; c.out(id); return finish(0) }
    startContainer(w, ct)
    if (o.detach) c.out(id)
    else { ct.logs.forEach((l) => c.out(l)); if (ct.status === 'running') c.tip('This run was not detached (-d), so it would hold your terminal. Add -d to start it in the background.') }
    if (o.rm && ct.status === 'exited') d.containers = d.containers.filter((x) => x !== ct)
    return finish(o.detach ? 0 : ct.exitCode)
  }

  if (grp('ps', 'ls')) {
    const all = rest.some((a) => /^-\w*a/.test(a) || a === '--all'), quiet = rest.some((a) => /^-\w*q/.test(a))
    const list = d.containers.filter((x) => all || x.status === 'running')
    if (quiet) { list.forEach((x) => c.out(short(x.id))); return 0 }
    const rows = [['CONTAINER ID', 'IMAGE', 'COMMAND', 'CREATED', 'STATUS', 'PORTS', 'NAMES'], ...list.map((x) => {
      const img = findImage(w, x.image)
      const cmd = cmdOf(x, img); const shortCmd = cmd.length > 22 ? `${cmd.slice(0, 20)}…"` : cmd
      const st = containerStatus(c, x)
      const ports = x.status !== 'running' ? '' : [...x.ports.map((p) => `0.0.0.0:${p.host}->${p.ctr}/tcp, :::${p.host}->${p.ctr}/tcp`), ...((img?.expose ?? []).filter((e) => !x.ports.some((p) => p.ctr === e)).map((e) => `${e}/tcp`))].join(', ')
      return [short(x.id), x.image, shortCmd, `${rel(x.created, w.clock)} ago`, st, ports, x.name]
    })]
    table(rows).forEach((l) => c.out(l)); return 0
  }

  if (sub === 'logs') {
    const follow = rest.includes('-f') || rest.includes('--follow')
    const ti = rest.findIndex((a) => a === '--tail' || a === '-n'), tail = ti >= 0 ? Number(rest[ti + 1]) : Infinity
    const ref = rest.filter((a, i) => !a.startsWith('-') && !(ti >= 0 && i === ti + 1)).pop()
    const ct = ref ? find(ref) : undefined
    if (!ct) return noSuch(ref ?? '')
    const lines = Number.isFinite(tail) ? ct.logs.slice(-tail) : ct.logs
    lines.forEach((l) => c.out(l))
    if (follow && ct.status === 'running') c.result.hold = { kind: 'follow', host: 'remote', label: `docker logs -f ${ct.name}`, path: `docker:${ct.name}` }
    return 0
  }

  if (sub === 'exec') {
    const args = rest.slice()
    const extra: Record<string, string> = {}
    let i = 0
    while (i < args.length && args[i].startsWith('-')) { if (args[i] === '-e') { const [k, ...v] = (args[i + 1] ?? '').split('='); extra[k] = v.join('='); i++ } else if (args[i] === '-u' || args[i] === '-w') i++; i++ }
    const ref = args[i]
    if (!ref) { c.err('docker: "exec" requires at least 2 arguments.'); return 1 }
    const ct = find(ref)
    if (!ct) return noSuch(ref)
    if (ct.status !== 'running') { c.err(`Error response from daemon: container ${ct.id} is not running`); return 1 }
    const code = execIn(c, ct, args.slice(i + 1), extra)
    return finish(code)
  }

  if (grp('stop') || grp('kill') || grp('start') || grp('restart')) {
    const refs = rest.filter((a) => !a.startsWith('-') && !/^\d+$/.test(a))
    let code = 0
    for (const ref of refs) {
      const ct = find(ref)
      if (!ct) { code = noSuch(ref); continue }
      if (sub === 'stop' || sub === 'restart') { if (ct.status === 'running' || ct.status === 'restarting') { const img = findImage(w, ct.image); ct.status = 'exited'; ct.exitCode = img?.kind === 'db' ? 0 : 143; ct.finishedAt = w.clock; ct.manualStop = true } }
      if (sub === 'kill') { ct.manualStop = true; if (ct.status !== 'running') { c.err(`Error response from daemon: cannot kill container: ${ref}: container ${short(ct.id)} is not running`); code = 1; continue } ct.status = 'exited'; ct.exitCode = 137; ct.finishedAt = w.clock }
      if ((sub === 'start' || sub === 'restart') && ct.status !== 'running') {
        const taken = ct.ports.find((p) => w.state.listeners[String(p.host)] && !d.containers.some((x) => x !== ct && x.ports.some((q) => q.host === p.host) && false))
        if (taken && !d.containers.some((x) => x === ct)) { code = 1; continue }
        ct.manualStop = false
        startContainer(w, ct)
        if (ct.status === 'exited') { c.err(`Error response from daemon: ${ct.logs[ct.logs.length - 1] ?? 'container exited'}`) }
      }
      c.out(ct.name)
    }
    return finish(code)
  }

  if (sub === 'rm') {
    const force = rest.some((a) => a === '-f' || a === '--force' || /^-\w*f/.test(a))
    const refs = rest.filter((a) => !a.startsWith('-'))
    let code = 0
    for (const ref of refs) {
      const ct = find(ref)
      if (!ct) { c.err(`Error response from daemon: No such container: ${ref}`); code = 1; continue }
      if (ct.status === 'running' && !force) { c.err(`Error response from daemon: cannot remove container "/${ct.name}": container is running: stop the container before removing or force remove`); code = 1; continue }
      d.containers = d.containers.filter((x) => x !== ct)
      c.out(ref)
    }
    return finish(code)
  }

  if (sub === 'inspect') {
    const fi = rest.findIndex((a) => a === '--format' || a === '-f'), fmt = fi >= 0 ? rest[fi + 1] : rest.find((a) => a.startsWith('--format='))?.slice(9)
    const refs = rest.filter((a, i) => !a.startsWith('-') && !(fi >= 0 && i === fi + 1))
    const objs: unknown[] = []
    for (const ref of refs) {
      const ct = find(ref)
      if (ct) { objs.push(inspectContainer(w, ct)); continue }
      const img = findImage(w, ref)
      if (img) { objs.push({ Id: `sha256:${img.id}`, RepoTags: [`${img.repo}:${img.tag}`], Size: img.sizeMB * MB, Config: { User: img.user, Entrypoint: img.entrypoint, Cmd: img.cmd, ExposedPorts: Object.fromEntries(img.expose.map((p) => [`${p}/tcp`, {}])) } }); continue }
      const v = d.volumes.find((x) => x.name === ref); if (v) { objs.push({ CreatedAt: new Date(v.created * 1000).toISOString(), Driver: 'local', Mountpoint: `/var/lib/docker/volumes/${v.name}/_data`, Name: v.name, Scope: 'local' }); continue }
      c.err(`Error: No such object: ${ref}`); return finish(1)
    }
    printJson(c, objs, fmt)
    return 0
  }

  if (sub === 'stats') {
    const rows = [['CONTAINER ID', 'NAME', 'CPU %', 'MEM USAGE / LIMIT', 'MEM %', 'NET I/O', 'BLOCK I/O', 'PIDS']]
    for (const ct of d.containers.filter((x) => x.status === 'running' && (!rest.filter((a) => !a.startsWith('-')).length || rest.includes(x.name)))) {
      const img = findImage(w, ct.image)
      const limit = ct.memBytes || 1.907 * 1024 * MB
      const over = img?.kind === 'app' && ct.memBytes > 0 && img.xmxMB !== null && img.xmxMB * MB > ct.memBytes
      const usedMB = img?.kind === 'db' ? 48 : over ? (ct.memBytes / MB) * 0.99 : Math.min(420, (limit / MB) * 0.7)
      const lim = limit / MB
      rows.push([short(ct.id), ct.name, img?.kind === 'db' ? '0.04%' : '1.82%', `${usedMB.toFixed(1)}MiB / ${lim >= 1024 ? (lim / 1024).toFixed(3) + 'GiB' : lim.toFixed(0) + 'MiB'}`, `${((usedMB / lim) * 100).toFixed(2)}%`, '1.2kB / 648B', '0B / 0B', img?.kind === 'db' ? '7' : '34'])
    }
    table(rows).forEach((l) => c.out(l)); return 0
  }

  if (sub === 'network') {
    const [act, ...a] = rest
    const names = a.filter((x) => !x.startsWith('-'))
    if (act === 'create') {
      const n = names[names.length - 1]
      if (!n) { c.err('"docker network create" requires exactly 1 argument.'); return 1 }
      if (d.networks.some((x) => x.name === n)) { c.err(`Error response from daemon: network with name ${n} already exists`); return 1 }
      const id = nextId(w); d.networks.push({ name: n, id, created: w.clock, driver: 'bridge' }); c.out(id); return 0
    }
    if (act === 'ls' || act === 'list') { table([['NETWORK ID', 'NAME', 'DRIVER', 'SCOPE'], ...d.networks.map((n) => [short(n.id), n.name, n.driver, 'local'])]).forEach((l) => c.out(l)); return 0 }
    if (act === 'inspect') {
      const fi = a.findIndex((x) => x === '--format' || x === '-f'), fmt = fi >= 0 ? a[fi + 1] : undefined
      const n = d.networks.find((x) => x.name === names.filter((q, i) => !(fi >= 0 && i === fi))[0] || x.id.startsWith(names[0] ?? '#'))
      if (!n) { c.err(`Error response from daemon: network ${names[0] ?? ''} not found`); return 1 }
      const members = d.containers.filter((x) => x.nets.includes(n.name) && x.status === 'running')
      printJson(c, [{ Name: n.name, Id: n.id, Created: new Date(n.created * 1000).toISOString(), Scope: 'local', Driver: n.driver, IPAM: { Config: [{ Subnet: n.name === 'bridge' ? '172.17.0.0/16' : '172.18.0.0/16', Gateway: n.name === 'bridge' ? '172.17.0.1' : '172.18.0.1' }] }, Containers: Object.fromEntries(members.map((m) => [m.id, { Name: m.name, EndpointID: hex(m.proxyPid), IPv4Address: `${ipOf(m, n.name, d.containers)}/16` }])) }], fmt)
      return 0
    }
    if (act === 'rm' || act === 'remove') {
      let code = 0
      for (const n of names) {
        const net = d.networks.find((x) => x.name === n)
        if (!net) { c.err(`Error response from daemon: network ${n} not found`); code = 1; continue }
        if (net.name === 'bridge') { c.err(`Error response from daemon: bridge is a pre-defined network and cannot be removed`); code = 1; continue }
        if (d.containers.some((x) => x.nets.includes(n) && x.status === 'running')) { c.err(`Error response from daemon: error while removing network: network ${n} id ${net.id} has active endpoints`); code = 1; continue }
        d.networks = d.networks.filter((x) => x !== net); c.out(n)
      }
      return code
    }
    c.err(`docker network: '${act ?? ''}' is not a docker network command.`); return 1
  }

  if (sub === 'volume') {
    const [act, ...a] = rest
    const names = a.filter((x) => !x.startsWith('-'))
    if (act === 'create') {
      const n = names[0] ?? hex(d.seq++).slice(0, 64)
      if (!d.volumes.some((x) => x.name === n)) d.volumes.push({ name: n, created: w.clock, initialized: false, tables: {} })
      c.out(n); return 0
    }
    if (act === 'ls' || act === 'list') { table([['DRIVER', 'VOLUME NAME'], ...d.volumes.map((v) => ['local', v.name])]).forEach((l) => c.out(l)); return 0 }
    if (act === 'inspect') {
      const fi = a.findIndex((x) => x === '--format' || x === '-f'), fmt = fi >= 0 ? a[fi + 1] : undefined
      const v = d.volumes.find((x) => x.name === names[0])
      if (!v) { c.err(`Error response from daemon: get ${names[0] ?? ''}: no such volume`); return 1 }
      printJson(c, [{ CreatedAt: new Date(v.created * 1000).toISOString(), Driver: 'local', Labels: null, Mountpoint: `/var/lib/docker/volumes/${v.name}/_data`, Name: v.name, Options: null, Scope: 'local' }], fmt); return 0
    }
    if (act === 'rm' || act === 'remove') {
      let code = 0
      for (const n of names) {
        const v = d.volumes.find((x) => x.name === n)
        if (!v) { c.err(`Error response from daemon: get ${n}: no such volume`); code = 1; continue }
        const user = d.containers.find((x) => x.mounts.some((m) => m.name === n))
        if (user) { c.err(`Error response from daemon: remove ${n}: volume is in use - [${user.id}]`); code = 1; continue }
        d.volumes = d.volumes.filter((x) => x !== v); c.out(n)
      }
      return code
    }
    c.err(`docker volume: '${act ?? ''}' is not a docker volume command.`); return 1
  }

  c.err(`docker: '${sub}' is not a docker command.`); c.err("See 'docker --help'")
  return 1
}

export const DOCKER: Record<string, CmdFn> = { docker }
void base; void can; void resolveLink; void dbStore

// The Docker model (Stage 4): images built from a Dockerfile, containers with ports / env / volumes / networks / memory limits,
// named volumes that keep a database's tables, user-defined networks with name lookup, and the failures the chaos labs need
// (OOMKilled exit 137, data lost with `docker rm`, the localhost trap). Pure model: the CLI lives in dockercmds.ts.
import { ORDERS } from './app'
import { hooks, isoMs, type World } from './world'
import type { Fs } from './fs'

// ---------- types ----------

export interface DLayer { cmd: string; sizeMB: number; createdBy?: string }
export interface DImage {
  id: string; repo: string; tag: string; sizeMB: number; created: number; layers: DLayer[]
  entrypoint: string[]; cmd: string[]; user: string; expose: number[]; env: Record<string, string>
  kind: 'app' | 'db' | 'tool' | 'web' | 'cache'; xmxMB: number | null
  /** From a registry image: the git commit it was built from, and what the code in it gets wrong (see ci.ts `bugsOf`). */
  gitSha?: string; bugs?: string[]
}
export interface DMount { type: 'volume' | 'bind'; name: string; src: string; dest: string }
export interface DContainer {
  id: string; name: string; image: string; status: 'running' | 'exited' | 'restarting'
  exitCode: number; oom: boolean; created: number; startedAt: number; finishedAt: number
  ports: { host: number; ctr: number }[]; env: Record<string, string>; nets: string[]; mounts: DMount[]
  memBytes: number; restart: string; restartCount: number; logs: string[]; tmp: Record<string, string[][]>   // tmp: tables of a db container without a volume
  cmd: string; proxyPid: number
  /** Compose: labels, DNS aliases on the project networks, the health check, when the database will accept connections, and a stop done by hand (no restart policy brings it back). */
  imageId?: string; labels?: Record<string, string>; aliases?: string[]; health?: { test: string[]; interval: number; timeout: number; retries: number; startPeriod: number }; readyAt?: number; manualStop?: boolean; degraded?: boolean
}
export interface DVolume { name: string; created: number; initialized: boolean; tables: Record<string, string[][]> }
export interface DNet { name: string; id: string; created: number; driver: 'bridge' }
export interface DockerState { installed: boolean; images: DImage[]; containers: DContainer[]; volumes: DVolume[]; networks: DNet[]; seq: number; cache: string[]; published: number[] }

export const emptyDocker = (): DockerState => ({ installed: false, images: [], containers: [], volumes: [], networks: [{ name: 'bridge', id: hex(900), created: 0, driver: 'bridge' }], seq: 1, cache: [], published: [] })

export function dk(w: World): DockerState {
  if (!w.x.docker) w.x.docker = emptyDocker()
  return w.x.docker
}

// ---------- ids ----------

export function hex(n: number): string {
  let h = 2166136261 ^ n, out = ''
  for (let i = 0; i < 8; i++) { h = Math.imul(h ^ (h >>> 13), 16777619) + n * 40503 + i; out += (h >>> 0).toString(16).padStart(8, '0') }
  return out.slice(0, 64)
}
export const short = (id: string) => id.slice(0, 12)
export function nextId(w: World): string { const d = dk(w); return hex(d.seq++) }

// ---------- the image catalog (what `docker pull` can fetch) ----------

interface CatalogEntry { sizeMB: number; kind: DImage['kind']; user?: string; entrypoint?: string[]; cmd?: string[]; expose?: number[]; env?: Record<string, string>; layers: string[] }
export const CATALOG: Record<string, CatalogEntry> = {
  'maven:3.9-eclipse-temurin-17': { sizeMB: 690, kind: 'tool', cmd: ['mvn'], layers: ['/bin/sh -c #(nop) ADD file:ubuntu-jammy rootfs', 'Install eclipse-temurin 17 JDK', 'Install Apache Maven 3.9'] },
  'eclipse-temurin:17-jre-alpine': { sizeMB: 148, kind: 'tool', cmd: ['jshell'], layers: ['/bin/sh -c #(nop) ADD file:alpine-3.20 rootfs', 'Install eclipse-temurin 17 JRE (alpine)'] },
  'eclipse-temurin:17-jdk': { sizeMB: 410, kind: 'tool', cmd: ['jshell'], layers: ['/bin/sh -c #(nop) ADD file:ubuntu-jammy rootfs', 'Install eclipse-temurin 17 JDK'] },
  'postgres:16-alpine': { sizeMB: 238, kind: 'db', user: 'postgres', entrypoint: ['docker-entrypoint.sh'], cmd: ['postgres'], expose: [5432], env: { PGDATA: '/var/lib/postgresql/data' }, layers: ['/bin/sh -c #(nop) ADD file:alpine-3.20 rootfs', 'Install PostgreSQL 16', 'VOLUME /var/lib/postgresql/data'] },
  'nginx:1.27-alpine': { sizeMB: 52, kind: 'web', entrypoint: ['/docker-entrypoint.sh'], cmd: ['nginx', '-g', 'daemon off;'], expose: [80], layers: ['/bin/sh -c #(nop) ADD file:alpine-3.20 rootfs', 'Install nginx 1.27'] },
  'redis:7-alpine': { sizeMB: 41, kind: 'cache', entrypoint: ['docker-entrypoint.sh'], cmd: ['redis-server'], expose: [6379], layers: ['/bin/sh -c #(nop) ADD file:alpine-3.20 rootfs', 'Install redis 7'] },
  'alpine:3.20': { sizeMB: 8, kind: 'tool', cmd: ['/bin/sh'], layers: ['/bin/sh -c #(nop) ADD file:alpine-3.20 rootfs'] },
  'nginx:alpine': { sizeMB: 52, kind: 'web', entrypoint: ['/docker-entrypoint.sh'], cmd: ['nginx', '-g', 'daemon off;'], expose: [80], layers: ['/bin/sh -c #(nop) ADD file:alpine-3.20 rootfs', 'Install nginx'] },
}
const normName = (n: string) => (/:/.test(n) ? n : `${n}:latest`)
export function splitRef(ref: string): { repo: string; tag: string } {
  const n = normName(ref.replace(/^docker\.io\/(library\/)?/, ''))
  const i = n.lastIndexOf(':')
  return { repo: n.slice(0, i), tag: n.slice(i + 1) }
}

export function findImage(w: World, ref: string): DImage | undefined {
  const { repo, tag } = splitRef(ref)
  return dk(w).images.find((i) => i.repo === repo && i.tag === tag) ?? dk(w).images.find((i) => i.id.startsWith(ref))
}

/** `docker pull` for a catalog image; returns false when the image does not exist anywhere. */
export function pullImage(w: World, ref: string, force = false): DImage | null {
  const { repo, tag } = splitRef(ref)
  // an image pushed by the pipeline lives in the registry; `force` (docker pull, pull_policy: always) replaces what is cached locally
  if (repo === 'registry.example.com/shop') {
    const reg = w.x.ci?.registry[tag]
    const have = findImage(w, ref)
    if (have && !force) return have
    if (!reg) return have ?? null
    const fresh: DImage = { id: nextId(w), repo, tag, sizeMB: 190, created: reg.at, layers: [{ cmd: 'FROM eclipse-temurin:17-jre-alpine', sizeMB: 148 }, { cmd: 'COPY app.jar', sizeMB: 42 }], entrypoint: ['java', '-jar', 'app.jar'], cmd: [], user: 'app', expose: [8080], env: {}, kind: 'app', xmxMB: null, gitSha: reg.sha, bugs: reg.bugs }
    dk(w).images = dk(w).images.filter((x) => !(x.repo === repo && x.tag === tag))
    dk(w).images.push(fresh)
    return fresh
  }
  const hit = findImage(w, ref)
  if (hit) return hit
  const e = CATALOG[`${repo}:${tag}`]
  if (!e) return null
  const img: DImage = {
    id: nextId(w), repo, tag, sizeMB: e.sizeMB, created: w.clock - 20 * 86400, layers: e.layers.map((c, i) => ({ cmd: c, sizeMB: i === 0 ? Math.round(e.sizeMB * 0.35) : Math.round((e.sizeMB * 0.65) / Math.max(1, e.layers.length - 1)) })),
    entrypoint: e.entrypoint ?? [], cmd: e.cmd ?? [], user: e.user ?? '', expose: e.expose ?? [], env: e.env ?? {}, kind: e.kind, xmxMB: null,
  }
  dk(w).images.push(img)
  return img
}

export const sizeLabel = (mb: number) => (mb >= 1000 ? `${(mb / 1000).toFixed(2)}GB` : `${mb.toFixed(mb < 10 ? 1 : 0)}MB`)

// ---------- building an image ----------

export interface BuildResult { ok: boolean; lines: string[]; err: string[]; image?: DImage }

interface Instr { op: string; arg: string; ln: number }
function parseDockerfile(text: string): Instr[] {
  const out: Instr[] = []
  const raw = text.replace(/\r/g, '').split('\n')
  for (let i = 0; i < raw.length; i++) {
    let l = raw[i]
    const ln = i + 1
    while (/\\\s*$/.test(l) && i + 1 < raw.length) l = l.replace(/\\\s*$/, ' ') + raw[++i].trim()
    l = l.trim()
    if (!l || l.startsWith('#')) continue
    const m = /^(\w+)\s*(.*)$/.exec(l)
    if (m) out.push({ op: m[1].toUpperCase(), arg: m[2], ln })
  }
  return out
}

const jsonArr = (s: string): string[] | null => { try { const v = JSON.parse(s); return Array.isArray(v) ? v.map(String) : null } catch { return null } }
const globRe = (g: string) => new RegExp('^' + g.replace(/[.+^${}()|\\[\]]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '.') + '$')

/** Files of the build context below `dir` (relative paths), minus what .dockerignore hides. */
function contextFiles(fs: Fs, dir: string, ignore: string[]): Record<string, { size: number; mtime: number; content: string }> {
  const out: Record<string, { size: number; mtime: number; content: string }> = {}
  const pre = dir === '/' ? '/' : dir + '/'
  const ign = ignore.map((g) => g.replace(/\/$/, '')).filter(Boolean)
  for (const [p, e] of Object.entries(fs)) {
    if (!p.startsWith(pre) || e.type !== 'file') continue
    const rel = p.slice(pre.length)
    if (ign.some((g) => rel === g || rel.startsWith(g + '/') || globRe(g).test(rel.split('/').pop() ?? '') || globRe(g).test(rel))) continue
    out[rel] = { size: e.size, mtime: e.mtime, content: e.content ?? '' }
  }
  return out
}

export function buildImage(w: World, fs: Fs, cwd: string, tag: string, dockerfilePath: string): BuildResult {
  const d = dk(w)
  const lines: string[] = [], err: string[] = []
  const df = fs[dockerfilePath]
  if (!df || df.type !== 'file') return { ok: false, lines, err: [`ERROR: failed to solve: failed to read dockerfile: open ${dockerfilePath.split('/').pop()}: no such file or directory`] }
  const ins = parseDockerfile(df.content ?? '')
  if (!ins.length || ins[0].op !== 'FROM') return { ok: false, lines, err: [`ERROR: failed to solve: dockerfile parse error on line ${ins[0]?.ln ?? 1}: no build stage in current context`] }
  const ignoreFile = fs[`${cwd}/.dockerignore`]?.content ?? ''
  const ignore = ignoreFile.split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'))
  const ctx = contextFiles(fs, cwd, ignore)
  const stages = ins.filter((i) => i.op === 'FROM').length
  // each stage: base, instructions
  interface Stage { name: string; idx: number; base: DImage; fsTree: Record<string, number>; workdir: string; hasPom: boolean; hasSrc: boolean; packaged: boolean; layers: DLayer[]; sizeMB: number; entrypoint: string[]; cmd: string[]; user: string; expose: number[]; env: Record<string, string> }
  const done: Stage[] = []
  let cur: Stage | null = null
  let t = 0, step = 0, cacheKey = ''
  const steps: string[] = []
  const total = ins.filter((i) => ['FROM', 'WORKDIR', 'COPY', 'ADD', 'RUN'].includes(i.op)).length
  let cached = 0
  const perStage: number[] = []
  { let n = 0; for (const i of ins) { if (i.op === 'FROM') { if (n) perStage.push(n); n = 1 } else if (['WORKDIR', 'COPY', 'ADD', 'RUN'].includes(i.op)) n++ } perStage.push(n) }
  let stageNo = -1, inStage = 0
  const label = () => { const s = cur!; return `${stages > 1 ? s.name : 'stage-0'} ${inStage}/${perStage[stageNo]}` }
  const fail = (msg: string, line: string): BuildResult => {
    return { ok: false, lines: [`[+] Building ${t.toFixed(1)}s (${step}/${total}) FAILED`, ...steps, ` => ERROR ${line}`, '------', ` > ${line}:`, '------'], err: [`ERROR: failed to solve: ${msg}`] }
  }
  const hit = (key: string) => { const was = d.cache.includes(key); if (!was) d.cache.push(key); return was }
  const add = (text: string, sec: number, isCached: boolean) => { step++; if (isCached) cached++; t += isCached ? 0 : sec; steps.push(` => ${isCached ? 'CACHED ' : ''}${text}`.padEnd(66) + (isCached ? '0.0s' : `${sec.toFixed(1)}s`)) }
  steps.push(' => [internal] load build definition from Dockerfile'.padEnd(66) + '0.0s', ` => => transferring dockerfile: ${(df.content ?? '').length}B`.padEnd(66) + '0.0s', ' => [internal] load .dockerignore'.padEnd(66) + '0.0s', ` => => transferring context: ${ignoreFile ? ignoreFile.length : 2}B`.padEnd(66) + '0.0s')

  for (const i of ins) {
    switch (i.op) {
      case 'FROM': {
        if (cur) done.push(cur)
        const m = /^(\S+)(?:\s+AS\s+(\S+))?$/i.exec(i.arg)
        if (!m) return fail(`dockerfile parse error on line ${i.ln}: FROM requires either one or three arguments`, 'FROM')
        const base = pullImage(w, m[1])
        if (!base) return fail(`${m[1]}: failed to resolve source metadata for docker.io/library/${m[1]}: docker.io/library/${m[1]}: not found`, `[internal] load metadata for docker.io/library/${m[1]}`)
        stageNo++; inStage = 1
        cur = { name: m[2] ?? `stage-${stageNo}`, idx: stageNo, base, fsTree: {}, workdir: '/', hasPom: false, hasSrc: false, packaged: false, layers: [], sizeMB: base.sizeMB, entrypoint: base.entrypoint, cmd: base.cmd, user: base.user, expose: base.expose, env: { ...base.env } }
        cacheKey = `FROM ${base.repo}:${base.tag}`
        add(`[${label()}] FROM docker.io/library/${base.repo}:${base.tag}`, 0.9, hit(cacheKey))
        break
      }
      case 'WORKDIR': {
        const s = cur!; inStage++
        s.workdir = i.arg.startsWith('/') ? i.arg : `${s.workdir.replace(/\/$/, '')}/${i.arg}`
        cacheKey += `|W${s.workdir}`
        add(`[${label()}] WORKDIR ${s.workdir}`, 0.1, hit(cacheKey))
        s.layers.push({ cmd: `WORKDIR ${s.workdir}`, sizeMB: 0 })
        break
      }
      case 'COPY': case 'ADD': {
        const s = cur!; inStage++
        const from = /--from=(\S+)/.exec(i.arg)?.[1]
        const parts = i.arg.replace(/--\S+\s*/g, '').trim().split(/\s+/)
        const dest = parts.pop() ?? '.'
        let size = 0, sig = ''
        for (const srcRaw of parts) {
          const src = srcRaw.replace(/^\.\//, '')
          if (from) {
            const st = done.find((x) => x.name === from) ?? null
            if (!st) return fail(`invalid from flag value ${from}: pull access denied, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed`, `[${label()}] COPY --from=${from}`)
            const jar = /\.jar$|\*\.jar$/.test(src) && src.startsWith(`${st.workdir}/target/`)
            if (!(st.packaged && jar)) return fail(`failed to compute cache key: failed to calculate checksum of ref ${hex(i.ln)}::${hex(i.ln + 1)}: "${src}": not found`, `[${label()}] COPY --from=${from} ${src} ${dest}`)
            size += 42; sig += `jar42`
            continue
          }
          const keys = Object.keys(ctx).filter((k) => k === src || k.startsWith(src.replace(/\/$/, '') + '/') || (src === '.' ) || (src.includes('*') && globRe(src).test(k)))
          if (!keys.length) return fail(`failed to compute cache key: failed to calculate checksum of ref ${hex(i.ln)}::${hex(i.ln + 1)}: "/${src}": not found`, `[${label()}] COPY ${src} ${dest}`)
          for (const k of keys) { size += ctx[k].size; sig += `${k}:${ctx[k].size}:${ctx[k].mtime}:${ctx[k].content.length};` }
          if (keys.some((k) => k === 'pom.xml')) s.hasPom = true
          if (keys.some((k) => k.startsWith('src/'))) s.hasSrc = true
        }
        cacheKey += `|C${i.arg}|${sig}`
        add(`[${label()}] COPY ${i.arg.replace(/--\S+\s*/, (m) => m)}`, 0.2, hit(cacheKey))
        s.layers.push({ cmd: `${i.op} ${i.arg}`, sizeMB: Math.max(0.1, Math.round(size / 1024 / 1024 * 10) / 10) })
        s.sizeMB += size / 1024 / 1024
        break
      }
      case 'RUN': {
        const s = cur!; inStage++
        const isMvn = /\bmvn\b/.test(i.arg)
        cacheKey += `|R${i.arg}`
        if (isMvn && !s.hasPom) return fail(`process "/bin/sh -c ${i.arg}" did not complete successfully: exit code: 1`, `[${label()}] RUN ${i.arg}`)
        const pkg = isMvn && /\bpackage\b/.test(i.arg)
        if (pkg && !s.hasSrc) return fail(`process "/bin/sh -c ${i.arg}" did not complete successfully: exit code: 1`, `[${label()}] RUN ${i.arg}`)
        const secs = pkg ? 31.4 : isMvn ? 21.4 : /adduser|addgroup/.test(i.arg) ? 0.4 : 0.8
        add(`[${label()}] RUN ${i.arg}`, secs, hit(cacheKey))
        const add_mb = pkg ? 42 : isMvn ? 90 : 0.1
        if (pkg) s.packaged = true
        s.layers.push({ cmd: `RUN /bin/sh -c ${i.arg} # buildkit`, sizeMB: add_mb })
        s.sizeMB += add_mb
        break
      }
      case 'ENTRYPOINT': { const s = cur!; s.entrypoint = jsonArr(i.arg) ?? ['/bin/sh', '-c', i.arg]; s.layers.push({ cmd: `ENTRYPOINT ${i.arg}`, sizeMB: 0 }); break }
      case 'CMD': { const s = cur!; s.cmd = jsonArr(i.arg) ?? ['/bin/sh', '-c', i.arg]; s.layers.push({ cmd: `CMD ${i.arg}`, sizeMB: 0 }); break }
      case 'USER': { const s = cur!; s.user = i.arg.trim(); s.layers.push({ cmd: `USER ${s.user}`, sizeMB: 0 }); break }
      case 'EXPOSE': { const s = cur!; s.expose.push(...i.arg.split(/\s+/).map((x) => parseInt(x, 10)).filter(Boolean)); s.layers.push({ cmd: `EXPOSE ${i.arg}`, sizeMB: 0 }); break }
      case 'ENV': { const s = cur!; const m = /^(\w+)[= ](.*)$/.exec(i.arg); if (m) s.env[m[1]] = m[2].replace(/^"|"$/g, ''); s.layers.push({ cmd: `ENV ${i.arg}`, sizeMB: 0 }); break }
      case 'ARG': case 'LABEL': case 'VOLUME': case 'HEALTHCHECK': break
      default: return fail(`dockerfile parse error on line ${i.ln}: unknown instruction: ${i.op}`, i.op)
    }
  }
  const final = cur!
  const { repo, tag: tg } = splitRef(tag)
  const jarInFinal = final.layers.some((l) => /\.jar/.test(l.cmd))
  const joined = [...final.entrypoint, ...final.cmd].join(' ')
  const xmx = /-Xmx(\d+)([mMgG])/.exec(joined)
  const img: DImage = {
    id: nextId(w), repo, tag: tg, sizeMB: Math.round(final.sizeMB), created: w.clock, layers: [...final.base.layers.map((l) => ({ ...l })), ...final.layers],
    entrypoint: final.entrypoint, cmd: final.cmd, user: final.user, expose: final.expose, env: final.env, kind: jarInFinal ? 'app' : final.base.kind,
    xmxMB: xmx ? Number(xmx[1]) * (/g/i.test(xmx[2]) ? 1024 : 1) : null,
  }
  d.images = d.images.filter((x) => !(x.repo === repo && x.tag === tg))
  d.images.push(img)
  steps.push(' => exporting to image'.padEnd(66) + '0.3s', ' => => exporting layers'.padEnd(66) + '0.3s', ` => => writing image sha256:${img.id.slice(0, 64)}`.padEnd(66) + '0.0s', ` => => naming to docker.io/library/${repo}:${tg}`.padEnd(66) + '0.0s')
  t += 0.4
  void cached
  const head = `[+] Building ${t.toFixed(1)}s (${step + 4}/${step + 4}) FINISHED`.padEnd(60) + 'docker:default'
  return { ok: true, lines: [head, ...steps], err, image: img }
}

// ---------- containers ----------

export const MB = 1024 * 1024
export function parseMem(s: string): number | null {
  const m = /^(\d+(?:\.\d+)?)([bkmgBKMG]?)$/.exec(s)
  if (!m) return null
  return Math.round(Number(m[1]) * ({ '': 1, b: 1, k: 1024, m: MB, g: 1024 * MB } as Record<string, number>)[m[2].toLowerCase()])
}

export const dbEnv = (c: DContainer) => ({ db: c.env.POSTGRES_DB ?? c.env.POSTGRES_USER ?? 'postgres', user: c.env.POSTGRES_USER ?? 'postgres', pw: c.env.POSTGRES_PASSWORD })

/** Where a db container keeps its tables: the named volume on /var/lib/postgresql/data, else a scratch space that dies with the container. */
export function dbStore(w: World, c: DContainer): { tables: Record<string, string[][]>; volume: DVolume | null } {
  const m = c.mounts.find((x) => x.dest === '/var/lib/postgresql/data' && x.type === 'volume')
  const v = m ? dk(w).volumes.find((x) => x.name === m.name) ?? null : null
  return { tables: v ? v.tables : c.tmp, volume: v }
}

const stamp = (w: World) => isoMs(w.clock, 502).replace(/ms.*/, '')
const logApp = (w: World, c: DContainer, text: string, thread = 'main', cls = 'com.shop.ShopApplication') => c.logs.push(`${isoMs(w.clock, 100 + c.logs.length * 7)}  INFO 1 --- [${thread}] ${cls.padEnd(40)} : ${text}`)

/** Start (or restart) a container: boot the process inside it and decide whether it stays up. */
export function startContainer(w: World, c: DContainer) {
  const img = findImage(w, c.image)
  c.status = 'running'; c.exitCode = 0; c.oom = false; c.startedAt = w.clock; c.finishedAt = 0; c.degraded = false
  const exit = (code: number) => { c.status = 'exited'; c.exitCode = code; c.finishedAt = w.clock }
  if (!img) { exit(127); return }
  if (img.kind === 'db') {
    const { db, user, pw } = dbEnv(c)
    const store = dbStore(w, c)
    c.readyAt = w.clock + (store.volume?.initialized ? 2 : 9)   // a first boot runs the init scripts, a later one only replays the log
    if (pw === undefined || pw === '') {
      c.logs.push('Error: Database is uninitialized and superuser password is not specified.', '       You must specify POSTGRES_PASSWORD to a non-empty value for the superuser. For example,', '       "-e POSTGRES_PASSWORD=password" on "docker run".')
      exit(1); return
    }
    if (store.volume?.initialized) c.logs.push('', 'PostgreSQL Database directory appears to contain a database; Skipping initialization', '')
    else {
      c.logs.push('The files belonging to this database system will be owned by user "postgres".', `selecting default time zone ... Etc/UTC`, `CREATE DATABASE ${db}`, `CREATE ROLE ${user}`, '', 'PostgreSQL init process complete; ready for start up.', '')
      if (store.volume) store.volume.initialized = true
    }
    c.logs.push(`${stamp(w)} UTC [1] LOG:  starting PostgreSQL 16.4 on x86_64-pc-linux-musl`, `${stamp(w)} UTC [1] LOG:  listening on IPv4 address "0.0.0.0", port 5432`, `${stamp(w)} UTC [1] LOG:  database system is ready to accept connections`)
    return
  }
  if (img.kind === 'app') {
    const url = c.env.DB_URL ?? 'jdbc:postgresql://localhost:5432/shopdb'   // (unset is handled just below)
    const m = /^jdbc:postgresql:\/\/([^:/]+)(?::(\d+))?\/(\w+)/.exec(url)
    logApp(w, c, 'Starting ShopApplication v1.0.0 using Java 17.0.13 with PID 1 (/app/app.jar started by app in /app)')
    logApp(w, c, 'The following 1 profile is active: "prod"')
    if (c.env.DB_URL === undefined) {   // no database configured: demo mode with the built-in in-memory database (Lab 4.1 runs the image on its own)
      logApp(w, c, 'No DB_URL set: using the in-memory H2 database (demo mode)', 'main', 'com.shop.config.DataSourceConfig')
      logApp(w, c, 'Tomcat started on port 8080 (http) with context path \'/\'', 'main', 'o.s.b.w.embedded.tomcat.TomcatWebServer')
      logApp(w, c, 'Started ShopApplication in 3.104 seconds (process running for 3.512)')
      return
    }
    logApp(w, c, 'Tomcat initialized with port 8080 (http)', 'main', 'o.s.b.w.embedded.tomcat.TomcatWebServer')
    logApp(w, c, 'HikariPool-1 - Starting...', 'main', 'com.zaxxer.hikari.HikariDataSource')
    const host = m?.[1] ?? 'localhost', port = m?.[2] ?? '5432'
    const reason = dbReachFailure(w, c, host, db_of(m), c.env.DB_USER, c.env.DB_PASSWORD)
    if (reason) {
      if (reason.kind === 'dns' && c.labels) {   // under compose the pool keeps retrying: the app stays up, the health page says DOWN
        c.logs.push(`${isoMs(w.clock, 700)}  WARN 1 --- [main] com.zaxxer.hikari.pool.PoolBase          : HikariPool-1 - Exception during pool initialization (retrying).`, `org.postgresql.util.PSQLException: The connection attempt failed.`, `Caused by: java.net.UnknownHostException: ${host}`)
        c.degraded = true
        return
      }
      if (reason.kind === 'auth' && reason.target) reason.target.logs.push(`${stamp(w)} UTC [${40 + reason.target.logs.length}] FATAL:  ${reason.msg}`, `${stamp(w)} UTC [${40 + reason.target.logs.length}] DETAIL:  Connection matched pg_hba.conf line 100: "host all all all scram-sha-256"`)
      c.logs.push(`${isoMs(w.clock, 700)}  WARN 1 --- [main] com.zaxxer.hikari.pool.PoolBase          : HikariPool-1 - Exception during pool initialization.`)
      if (reason.kind === 'refused') c.logs.push(`org.postgresql.util.PSQLException: Connection to ${host}:${port} refused. Check that the hostname and port are correct and that the postmaster is accepting TCP/IP connections.`, 'Caused by: java.net.ConnectException: Connection refused')
      else if (reason.kind === 'dns') c.logs.push(`org.postgresql.util.PSQLException: The connection attempt failed.`, `Caused by: java.net.UnknownHostException: ${host}`)
      else c.logs.push(`org.postgresql.util.PSQLException: FATAL: ${reason.msg}`)
      c.logs.push(`${isoMs(w.clock, 800)} ERROR 1 --- [main] o.s.boot.SpringApplication               : Application run failed`)
      exit(1); return
    }
    logApp(w, c, 'HikariPool-1 - Start completed.', 'main', 'com.zaxxer.hikari.HikariDataSource')
    logApp(w, c, 'Tomcat started on port 8080 (http) with context path \'/\'', 'main', 'o.s.b.w.embedded.tomcat.TomcatWebServer')
    logApp(w, c, 'Started ShopApplication in 4.812 seconds (process running for 5.274)')
    if (img.bugs?.includes('npe')) c.logs.push(`${isoMs(w.clock, 900)} ERROR 1 --- [nio-8080-exec-1] c.s.web.PromoController                  : java.lang.NullPointerException: Cannot invoke "String.length()" because "code" is null`, '\tat com.shop.web.PromoController.apply(PromoController.java:27)')
    return
  }
  if (img.kind === 'cache') { c.logs.push('1:C 24 Nov 2026 09:00:11.000 * oO0OoO0OoO0Oo Redis is starting oO0OoO0OoO0Oo', '1:M 24 Nov 2026 09:00:11.100 * Ready to accept connections tcp'); return }
  // anything else (nginx, alpine, tools): stays up when it is a server, exits at once when it is just a shell
  if (img.kind === 'web') { c.logs.push('/docker-entrypoint.sh: Configuration complete; ready for start up'); return }
  if (!c.cmd || /^\/bin\/sh$|^sh$|^jshell$|^mvn$/.test(c.cmd.trim())) { exit(0); return }
}

const db_of = (m: RegExpExecArray | null) => m?.[3] ?? 'shopdb'

/** Why the app container cannot reach its database, or null when it can. Mirrors real Docker: `localhost` is the container itself, names only resolve on a user-defined network. */
function dbReachFailure(w: World, app: DContainer, host: string, dbName: string, user: string | undefined, pw: string | undefined): { kind: 'refused' | 'dns' | 'auth'; msg?: string; target?: DContainer } | null {
  if (host === 'localhost' || host === '127.0.0.1') return { kind: 'refused' }
  const target = resolveContainer(w, app, host)
  const shared = target ? target.nets.find((n) => app.nets.includes(n) && n !== 'bridge') : undefined
  if (!target || !shared) return { kind: 'dns' }
  if (target.status !== 'running') return { kind: 'refused' }
  if (target.labels && !dbReady(w, target)) return { kind: 'refused' }   // compose: the database is up but still initialising
  const e = dbEnv(target)
  if (user !== e.user) return { kind: 'auth', msg: `role "${user ?? ''}" does not exist`, target }
  if (pw !== e.pw) return { kind: 'auth', msg: `password authentication failed for user "${user}"`, target }
  if (dbName !== e.db) return { kind: 'auth', msg: `database "${dbName}" does not exist`, target }
  return null
}

/** Called after every command and every time the clock moves: OOM kills, restart policies, host listeners. */
export function settleDocker(w: World) {
  const d = w.x.docker
  if (!d) return
  for (const c of d.containers) {
    const img = findImage(w, c.image)
    if (c.status === 'running' && img?.kind === 'app' && c.memBytes > 0 && img.xmxMB !== null && img.xmxMB * MB > c.memBytes && w.clock - c.startedAt >= 15) {
      // the JVM was told it may use more heap than the container may use: the kernel's OOM killer ends the container (137 = 128 + SIGKILL)
      c.logs.push(`${isoMs(w.clock, 311)}  INFO 1 --- [nio-8080-exec-3] com.shop.web.OrderController            : GET /api/orders -> 200 (212 ms)`)
      c.status = 'exited'; c.exitCode = 137; c.oom = true; c.finishedAt = w.clock
    }
    const wants = !!c.restart && c.restart !== 'no' && !c.manualStop && (c.restart === 'always' || c.restart === 'unless-stopped' || c.exitCode !== 0)
    if ((c.status === 'exited' || c.status === 'restarting') && wants && c.finishedAt) {
      c.status = 'restarting'
      if (w.clock - c.finishedAt >= 3) {
        c.restartCount++
        startContainer(w, c)
        if ((c.status as string) === 'exited' && (c.restart === 'always' || c.restart === 'unless-stopped' || c.exitCode !== 0)) c.status = 'restarting'
      }
    }
  }
  dockerListeners(w)   // so a port freed by `docker compose down` is free for the next command on the same line
}

/** Published ports show up as host listeners (docker-proxy). Runs after syncWorld has set the ports the host's own services own. */
export function dockerListeners(w: World) {
  const d = w.x.docker
  if (!d) return
  for (const p of d.published) if (!w.procs.some((x) => x.kind === 'app') || p !== 8080) w.state.listeners[String(p)] = null
  d.published = []
  for (const c of d.containers) for (const p of c.ports) if (c.status === 'running') { w.state.listeners[String(p.host)] = c.proxyPid; d.published.push(p.host) }
}

/** The service named `host` (or aliased so) that `from` can reach: same user-defined network. */
export function resolveContainer(w: World, from: DContainer, host: string): DContainer | undefined {
  return dk(w).containers.find((x) => x !== from && (x.name === host || x.aliases?.includes(host)) && x.nets.some((n) => n !== 'bridge' && from.nets.includes(n)))
}

/** Is the database inside `c` accepting connections yet? (Only compose containers model a start-up delay.) */
export function dbReady(w: World, c: DContainer): boolean {
  return c.readyAt === undefined || w.clock >= c.readyAt
}

/** '' (no health check), 'starting', 'healthy' or 'unhealthy'. */
export function healthOf(w: World, c: DContainer): '' | 'starting' | 'healthy' | 'unhealthy' {
  if (!c.health || c.status !== 'running') return ''
  const img = findImage(w, c.image)
  const elapsed = w.clock - c.startedAt
  if (elapsed < c.health.interval) return 'starting'
  const testCmd = c.health.test.slice(1).join(' ')
  const ready = /pg_isready/.test(testCmd) ? img?.kind === 'db' && dbReady(w, c) : /redis-cli/.test(testCmd) ? img?.kind === 'cache' : true
  if (ready) return 'healthy'
  return elapsed >= c.health.interval * c.health.retries + c.health.startPeriod ? 'unhealthy' : 'starting'
}

const BAD_GATEWAY = '<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n<hr><center>nginx/1.27.2</center>\r\n</body>\r\n</html>'

/** What a running container answers over HTTP on its own port. */
export function containerHttp(w: World, c: DContainer, path: string, depth = 0): { status: number; body: string } | null {
  const img = findImage(w, c.image)
  const j = (status: number, body: unknown) => ({ status, body: JSON.stringify(body) })
  if (img?.kind === 'app') {
    const bugs = img.bugs ?? []
    if (path === '/actuator/info') return j(200, { git: { sha: (img.gitSha ?? 'unknown').slice(0, 7) }, build: { version: '1.0.0' } })
    if (bugs.includes('health503') && (path === '/api/health' || path === '/actuator/health')) return j(503, { status: 'DOWN' })
    if (bugs.includes('npe') && (path === '/api/health' || path === '/actuator/health' || path === '/api/promos')) return j(500, { status: 500, error: 'Internal Server Error', path })
    if (c.degraded) return path === '/' ? j(200, { service: 'shop-app', version: '1.0.0' }) : j(503, { status: 'DOWN' })
    if (path === '/') return j(200, { service: 'shop-app', version: '1.0.0' })
    if (path === '/api/health' || path === '/actuator/health') return j(200, { status: 'UP' })
    if (path === '/api/orders') return j(200, ORDERS)
    return j(404, { status: 404, error: 'Not Found', path })
  }
  if (img?.kind === 'web') {
    const conf = c.mounts.find((m) => m.type === 'bind' && m.dest === '/etc/nginx/conf.d')
    if (!conf) return { status: 200, body: '<!DOCTYPE html>\n<html><head><title>Welcome to nginx!</title></head>\n<body><h1>Welcome to nginx!</h1></body></html>' }
    const text = w.fs.remote[`${conf.src}/default.conf`]?.content ?? ''
    const m = /proxy_pass\s+http:\/\/([\w.-]+)(?::(\d+))?/.exec(text)
    if (!m) return { status: 404, body: '<html>\r\n<head><title>404 Not Found</title></head>\r\n<body>\r\n<center><h1>404 Not Found</h1></center>\r\n<hr><center>nginx/1.27.2</center>\r\n</body>\r\n</html>' }
    const target = resolveContainer(w, c, m[1])
    if (!target || target.status !== 'running' || depth > 2) return { status: 502, body: BAD_GATEWAY }
    return containerHttp(w, target, path, depth + 1) ?? { status: 502, body: BAD_GATEWAY }
  }
  return null
}

/** The HTTP service a container publishes on a host port (what `curl localhost:8080` reaches). */
export function dockerHttp(w: World, port: number, path: string): { status: number; body: string } | null {
  const c = w.x.docker?.containers.find((x) => x.status === 'running' && x.ports.some((p) => p.host === port))
  return c ? containerHttp(w, c, path) : null
}

// ---------- a tiny SQL for `docker exec db psql -c "..."` ----------

export function dockerSql(w: World, c: DContainer, sql: string, user: string, dbName: string): { out: string[]; err: string[] } {
  const e = dbEnv(c)
  if (user !== e.user) return { out: [], err: [`psql: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: FATAL:  role "${user}" does not exist`] }
  if (dbName !== e.db && dbName !== 'postgres') return { out: [], err: [`psql: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: FATAL:  database "${dbName}" does not exist`] }
  const store = dbStore(w, c)
  const out: string[] = [], err: string[] = []
  for (const raw of sql.split(/;\s*/).map((s) => s.trim()).filter(Boolean)) {
    let m: RegExpExecArray | null
    if ((m = /^CREATE TABLE (\w+)\s*\(/i.exec(raw))) {
      if (store.tables[m[1]]) { err.push(`ERROR:  relation "${m[1]}" already exists`); continue }
      store.tables[m[1]] = []; out.push('CREATE TABLE')
    } else if ((m = /^INSERT INTO (\w+)\s+VALUES\s*(.+)$/is.exec(raw))) {
      const t = store.tables[m[1]]
      if (!t) { err.push(`ERROR:  relation "${m[1]}" does not exist`, `LINE 1: INSERT INTO ${m[1]} VALUES${m[2].slice(0, 12)}`, '                    ^'); continue }
      const rows = [...m[2].matchAll(/\(([^)]*)\)/g)].map((r) => r[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')))
      t.push(...rows); out.push(`INSERT 0 ${rows.length}`)
    } else if ((m = /^SELECT \* FROM (\w+)$/i.exec(raw))) {
      const t = store.tables[m[1]]
      if (!t) { err.push(`ERROR:  relation "${m[1]}" does not exist`, `LINE 1: SELECT * FROM ${m[1]};`, '                      ^'); continue }
      const w0 = Math.max(2, ...t.map((r) => (r[0] ?? '').length))
      out.push(` ${'id'.padStart(w0)} `, `-${'-'.repeat(w0)}-`, ...t.map((r) => ` ${(r[0] ?? '').padStart(w0)} `), `(${t.length} row${t.length === 1 ? '' : 's'})`, '')
    } else if ((m = /^SELECT COUNT\(\*\) FROM (\w+)$/i.exec(raw))) {
      const t = store.tables[m[1]]
      if (!t) { err.push(`ERROR:  relation "${m[1]}" does not exist`); continue }
      out.push(' count ', '-------', ` ${String(t.length).padStart(5)} `, '(1 row)', '')
    } else if (/^SELECT 1$/i.test(raw)) out.push(' ?column? ', '----------', '        1 ', '(1 row)', '')
    else if (/^\\dt$/.test(raw)) { const names = Object.keys(store.tables); out.push(names.length ? 'List of relations' : 'Did not find any relations.', ...names.map((n) => ` public | ${n} | table | ${e.user}`)) }
    else err.push(`ERROR:  syntax error at or near "${raw.split(/\s+/)[0]}"`)
  }
  return { out, err }
}

/** Create and start a container the way `docker run -d` does (used by the incident builders, not by the CLI). */
export function runContainer(w: World, o: { name: string; image: string; env?: Record<string, string>; net?: string; ports?: { host: number; ctr: number }[]; volume?: string; mem?: number }): DContainer {
  const d = dk(w)
  const img = findImage(w, o.image) ?? pullImage(w, o.image)
  if (!img) throw new Error(`no image ${o.image}`)
  const mounts: DMount[] = []
  if (o.volume) { if (!d.volumes.some((v) => v.name === o.volume)) d.volumes.push({ name: o.volume, created: w.clock, initialized: false, tables: {} }); mounts.push({ type: 'volume', name: o.volume, src: '', dest: '/var/lib/postgresql/data' }) }
  const ct: DContainer = {
    id: nextId(w), name: o.name, image: `${img.repo}:${img.tag}`, status: 'running', exitCode: 0, oom: false, created: w.clock, startedAt: w.clock, finishedAt: 0,
    ports: o.ports ?? [], env: o.env ?? {}, nets: [o.net ?? 'bridge'], mounts, memBytes: o.mem ?? 0, restart: 'no', restartCount: 0, logs: [], tmp: {}, cmd: '', proxyPid: 3100 + d.containers.length,
  }
  d.containers.push(ct)
  startContainer(w, ct)
  return ct
}

export function addNetwork(w: World, name: string) {
  const d = dk(w)
  if (!d.networks.some((n) => n.name === name)) d.networks.push({ name, id: nextId(w), created: w.clock, driver: 'bridge' })
}

hooks.listeners = dockerListeners
hooks.http = dockerHttp

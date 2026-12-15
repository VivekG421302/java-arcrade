// The terminal of the Mule Lab: a small shell over the learner's laptop filesystem, plus curl, a simulated mvn, and lab commands.
import { compileApp, type FileRun, type HttpResult, type Runtime } from './runtime'
import { base, join, norm, parentOf, type Vfs } from './vfs'

export interface ShellEnv {
  local: Vfs; server: Vfs; rt: Runtime
  openEditor: (path: string) => void
  deploy: () => { ok: boolean; problems: { file: string; line: number; message: string }[] }
  stop: () => void
  changed: () => void
  /** Called with every HTTP request and file run made from the terminal, so the UI can show its trace. */
  onHttp?: (r: HttpResult, label: string) => void
  onRuns?: (runs: FileRun[]) => void
}
export interface ShellOut { out: string; clear?: boolean }

export const HOME = '/home/dev'
function tokenize(line: string): string[] {
  const out: string[] = []; let cur = '', q = '', has = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (q) { if (c === q) q = ''; else if (c === '\\' && q === '"' && i + 1 < line.length) cur += line[++i]; else cur += c }
    else if (c === '"' || c === "'") { q = c; has = true }
    else if (/\s/.test(c)) { if (cur || has) { out.push(cur); cur = ''; has = false } }
    else cur += c
  }
  if (cur || has) out.push(cur)
  return out
}
const pad = (s: string, n: number) => s.padEnd(n)
const PRETTY = (body: string) => { try { return JSON.stringify(JSON.parse(body), null, 2) } catch { return body } }

export class Shell {
  cwd = `${HOME}/${'project'}`
  history: string[] = []
  /** Shell variables set with `export NAME=value`; `$NAME` is replaced only for names that are set. anypoint-cli-v4 reads ANYPOINT_* from here. */
  vars: Record<string, string> = {}
  constructor(private env: ShellEnv, cwd: string) { this.cwd = cwd }
  prompt() { return `dev@laptop:${this.cwd.startsWith(HOME) ? '~' + this.cwd.slice(HOME.length) : this.cwd}$` }
  private abs(p: string) { return norm(p.startsWith('~') ? HOME + p.slice(1) : p, this.cwd) }
  private projectRoot(): string | null { let d = this.cwd; for (;;) { if (this.env.local.isFile(join(d, 'pom.xml'))) return d; if (d === '/') return null; d = parentOf(d) } }

  run(line: string): ShellOut {
    const raw = line.trim()
    if (!raw) return { out: '' }
    this.history.push(raw)
    const text = raw.replace(/\$(?:\{(\w+)\}|(\w+))/g, (m, a, b) => (this.vars[a ?? b] !== undefined ? this.vars[a ?? b] : m))
    // simple redirection: echo "x" > file, echo "x" >> file
    const redir = /^(.*?)\s*(>>|>)\s*(\S+)\s*$/.exec(text)
    if (redir && /^echo\b/.test(text)) {
      const args = tokenize(redir[1]).slice(1), path = this.abs(redir[3])
      const content = args.join(' ') + '\n'
      this.env.local.write(path, redir[2] === '>>' ? (this.env.local.read(path) ?? '') + content : content); this.env.changed(); return { out: '' }
    }
    const a = tokenize(text), cmd = a[0], args = a.slice(1)
    const L = this.env.local
    switch (cmd) {
      case 'help': return { out: HELP }
      case 'clear': return { out: '', clear: true }
      case 'pwd': return { out: this.cwd }
      case 'whoami': return { out: 'dev' }
      case 'history': return { out: this.history.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`).join('\n') }
      case 'echo': return { out: args.join(' ') }
      case 'cd': { const t = this.abs(args[0] ?? '~'); if (!L.isDir(t)) return { out: `cd: ${args[0]}: No such directory` }; this.cwd = t; return { out: '' } }
      case 'ls': {
        const flags = args.filter((x) => x.startsWith('-')).join(''), paths = args.filter((x) => !x.startsWith('-'))
        const t = this.abs(paths[0] ?? '.')
        if (L.isFile(t)) return { out: base(t) }
        if (!L.isDir(t)) return { out: `ls: cannot access '${paths[0]}': No such file or directory` }
        const es = L.list(t)
        return { out: flags.includes('l') ? es.map((e) => `${e.type === 'dir' ? 'drwxr-xr-x' : '-rw-r--r--'} dev ${pad(String(e.size), 7)} ${e.name}${e.type === 'dir' ? '/' : ''}`).join('\n') : es.map((e) => e.name + (e.type === 'dir' ? '/' : '')).join('  ') }
      }
      case 'tree': {
        const t = this.abs(args[0] ?? '.'); const lines = [base(t) === '/' ? '/' : base(t)]
        const walk = (d: string, pre: string) => { const es = L.list(d); es.forEach((e, i) => { const last = i === es.length - 1; lines.push(`${pre}${last ? '└── ' : '├── '}${e.name}`); if (e.type === 'dir') walk(join(d, e.name), pre + (last ? '    ' : '│   ')) }) }
        if (!L.isDir(t)) return { out: `tree: ${args[0]}: No such directory` }
        walk(t, ''); return { out: lines.join('\n') }
      }
      case 'cat': { if (!args.length) return { out: 'cat: missing file' }; return { out: args.map((f) => { const t = L.read(this.abs(f)); return t === null ? `cat: ${f}: No such file` : t.replace(/\n$/, '') }).join('\n') } }
      case 'head': case 'tail': {
        const ni = args.indexOf('-n'), n = ni >= 0 ? Number(args[ni + 1]) : 10, f = args.filter((x, i) => !x.startsWith('-') && i !== ni + 1)[0]
        const t = f ? L.read(this.abs(f)) : null; if (t === null) return { out: `${cmd}: ${f ?? ''}: No such file` }
        const ls = t.replace(/\n$/, '').split('\n'); return { out: (cmd === 'head' ? ls.slice(0, n) : ls.slice(-n)).join('\n') }
      }
      case 'grep': {
        const flags = args.filter((x) => x.startsWith('-')).join(''), rest = args.filter((x) => !x.startsWith('-')), pat = rest[0], files = rest.slice(1)
        if (!pat || !files.length) return { out: 'usage: grep [-n] [-i] pattern file...' }
        const re = new RegExp(pat, flags.includes('i') ? 'i' : ''); const out: string[] = []
        for (const f of files) { const t = L.read(this.abs(f)); if (t === null) { out.push(`grep: ${f}: No such file`); continue } t.split('\n').forEach((l, i) => { if (re.test(l)) out.push(`${files.length > 1 ? f + ':' : ''}${flags.includes('n') ? i + 1 + ':' : ''}${l}`) }) }
        return { out: out.join('\n') }
      }
      case 'mkdir': for (const d of args.filter((x) => !x.startsWith('-'))) L.mkdirp(this.abs(d)); this.env.changed(); return { out: '' }
      case 'touch': for (const f of args) { const t = this.abs(f); if (!L.exists(t)) L.write(t, '') } this.env.changed(); return { out: '' }
      case 'rm': {
        const rec = args.some((x) => /^-.*[rR]/.test(x)), out: string[] = []
        for (const f of args.filter((x) => !x.startsWith('-'))) { const t = this.abs(f); if (!L.exists(t)) out.push(`rm: cannot remove '${f}': No such file or directory`); else if (!L.rm(t, rec)) out.push(`rm: cannot remove '${f}': Is a directory (use -r)`) }
        this.env.changed(); return { out: out.join('\n') }
      }
      case 'cp': case 'mv': {
        const rest = args.filter((x) => !x.startsWith('-')); if (rest.length < 2) return { out: `usage: ${cmd} source target` }
        const from = this.abs(rest[0]); let to = this.abs(rest[1]); if (L.isDir(to)) to = join(to, base(from))
        if (!L.exists(from)) return { out: `${cmd}: cannot stat '${rest[0]}': No such file or directory` }
        if (cmd === 'cp') L.cp(from, to); else L.mv(from, to); this.env.changed(); return { out: '' }
      }
      case 'nano': case 'vi': case 'vim': case 'code': { if (!args[0]) return { out: `usage: ${cmd} file` }; const t = this.abs(args[0]); if (!L.exists(t)) L.write(t, ''); this.env.changed(); this.env.openEditor(t); return { out: `Opening ${base(t)} in the editor…` } }
      case 'java': return { out: args[0] === '-version' ? 'openjdk version "17.0.12" 2024-07-16\nOpenJDK Runtime Environment (build 17.0.12+7)\nOpenJDK 64-Bit Server VM (build 17.0.12+7, mixed mode)' : 'usage: java -version' }
      case 'mvn': return { out: this.mvn(args) }
      case 'curl': return { out: this.curl(args) }
      case 'deploy': case 'run': { const r = this.env.deploy(); return { out: r.ok ? 'Application deployed. Send a request with curl or the Request tab.' : 'DEPLOYMENT FAILED\n' + r.problems.map((p) => `  ${base(p.file)}:${p.line}  ${p.message}`).join('\n') } }
      case 'stop': case 'undeploy': this.env.stop(); return { out: 'Application stopped.' }
      case 'logs': { const n = Number(args[args.indexOf('-n') + 1]) || 20; return { out: this.env.rt.logs.slice(-n).map((l) => `${l.level.padEnd(5)} [${l.thread}] ${l.where ? l.where + ': ' : ''}${l.msg}`).join('\n') || '(no logs yet)' } }
      case 'export': { for (const t of args) { const k = t.indexOf('='); if (k < 1 || !/^\w+$/.test(t.slice(0, k))) return { out: `export: use NAME=value (got '${t}')` }; this.vars[t.slice(0, k)] = t.slice(k + 1) } return { out: '' } }
      case 'anypoint-cli-v4': {
        const cloud = this.env.rt.cloud
        if (!cloud.def.credentials.clientId) return { out: 'anypoint-cli-v4: this lab has no Anypoint Platform organization to talk to.' }
        const out = cloud.cli(args, { env: this.vars, fs: L, cwd: this.cwd }); this.env.changed(); return { out }
      }
      case 'systems': return { out: this.systems(args) }
      case 'poll': { const runs = this.env.rt.poll(); this.env.changed(); if (runs.length) this.env.onRuns?.(runs); return { out: runs.length ? runs.map((r) => `${r.ok ? 'processed' : 'FAILED   '} ${r.file}${r.error ? '  ' + r.error.type : ''}`).join('\n') : 'No new files in the watched directories.' } }
      default: return { out: `${cmd}: command not found. Type 'help' to see what this lab terminal supports.` }
    }
  }

  private curl(args: string[]): string {
    let method = '', body: string | undefined, inc = false; const headers: Record<string, string> = {}; let url = ''
    for (let i = 0; i < args.length; i++) {
      const x = args[i]
      if (x === '-X' || x === '--request') method = args[++i]
      else if (x === '-H' || x === '--header') { const h = args[++i] ?? ''; const k = h.indexOf(':'); if (k > 0) headers[h.slice(0, k).trim()] = h.slice(k + 1).trim() }
      else if (x === '-d' || x === '--data' || x === '--data-raw') body = args[++i]
      else if (x === '-i' || x === '--include') inc = true
      else if (x === '-s' || x === '-v' || x === '-S') continue
      else if (!x.startsWith('-')) url = x
    }
    if (!url) return 'curl: try: curl http://localhost:8081/hello'
    const m = /^(?:https?:\/\/)?([^/:]+)(?::(\d+))?(\/[^?]*)?(?:\?(.*))?$/.exec(url)
    if (!m) return `curl: (3) URL rejected: ${url}`
    const host = m[1], port = Number(m[2] ?? 80), path = m[3] ?? '/'
    const query: Record<string, string> = {}; if (m[4]) for (const kv of m[4].split('&')) { const [k, v = ''] = kv.split('='); query[decodeURIComponent(k)] = decodeURIComponent(v) }
    const meth = (method || (body !== undefined ? 'POST' : 'GET')).toUpperCase()
    if (body !== undefined && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/x-www-form-urlencoded'
    let res: { status: number; headers: Record<string, string>; body: string }
    if (host !== 'localhost' && host !== '127.0.0.1') return `curl: (6) Could not resolve host: ${host}. This lab only reaches localhost.`
    if (port === 8081) { const hr = this.env.rt.request({ method: meth, path, query, headers, body }); res = hr; if (hr.steps.length) this.env.onHttp?.(hr, `${meth} ${path}`) }
    else {
      const svc = this.env.rt.systems.find((s) => s.port === port)
      if (!svc || !svc.up) return `curl: (7) Failed to connect to localhost port ${port}: Connection refused`
      let b: unknown = body; if (typeof b === 'string') { try { b = JSON.parse(b) } catch { /* keep */ } }
      const r = svc.handle({ method: meth, path, query, headers, body: b }, svc); svc.calls++
      res = { status: r.status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(r.body) }
    }
    if (res.status === 0) return res.body
    const reason: Record<number, string> = { 200: 'OK', 201: 'Created', 400: 'Bad Request', 401: 'Unauthorized', 404: 'Not Found', 405: 'Method Not Allowed', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable' }
    const head = inc ? `HTTP/1.1 ${res.status} ${reason[res.status] ?? ''}\n${Object.entries(res.headers).map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n` : ''
    return head + PRETTY(res.body)
  }

  private systems(args: string[]): string {
    const rt = this.env.rt, [sub, id, n] = args
    if (!sub || sub === 'list') return rt.systems.map((s) => `${pad(s.id, 15)} :${s.port}  ${s.up ? (s.slow ? 'UP (slow)' : s.failNext ? `UP (next ${s.failNext} calls fail)` : 'UP') : 'DOWN'}  calls=${s.calls}`).join('\n')
    if (sub === 'reset') { rt.systems.forEach((s) => { s.up = true; s.slow = false; s.failNext = 0 }); return 'All systems are up.' }
    const s = rt.systems.find((x) => x.id === id || x.id.startsWith(id ?? '\0'))
    if (!s) return `systems: no system '${id ?? ''}'. Try: systems list`
    if (sub === 'down') s.up = false; else if (sub === 'up') { s.up = true; s.slow = false; s.failNext = 0 } else if (sub === 'slow') s.slow = true
    else if (sub === 'fail') s.failNext = Number(n) || 1; else return 'usage: systems [list | down <id> | up <id> | slow <id> | fail <id> <n> | reset]'
    this.env.changed(); return `${s.id} is now ${s.up ? (s.slow ? 'UP (slow)' : s.failNext ? `UP (next ${s.failNext} calls fail)` : 'UP') : 'DOWN'}`
  }

  private mvn(args: string[]): string {
    if (args[0] === '-v' || args[0] === '--version') return 'Apache Maven 3.9.9\nJava version: 17.0.12, vendor: Eclipse Adoptium'
    const root = this.projectRoot(); const goals = args.filter((x) => !x.startsWith('-'))
    if (!goals.length) return 'usage: mvn clean package | mvn clean test'
    if (!root) return '[ERROR] The goal you specified requires a project to execute but there is no POM in this directory. Move into a project folder (the one with pom.xml).'
    const L = this.env.local, app = compileApp(L, root), lines = ['[INFO] Scanning for projects...', `[INFO] ------------------< ${app.name} >------------------`, `[INFO] Building ${app.name} 1.0.0-SNAPSHOT`]
    const t0 = 1.4
    if (goals.includes('clean')) { L.rm(join(root, 'target'), true); lines.push('[INFO] --- clean: Deleting target ---') }
    if (goals.includes('deploy') || goals.includes('install')) return [...lines, '[ERROR] This lab terminal builds and tests only. Deploying to Anypoint Platform needs a real account; use `mvn clean package` here.'].join('\n')
    if (goals.includes('test')) {
      lines.push('[INFO] --- mule-maven-plugin: validate the Mule configuration ---')
      if (app.problems.length) return [...lines, ...app.problems.map((p) => `[ERROR] ${base(p.file)}:${p.line}  ${p.message}`), '[INFO] BUILD FAILURE', `[INFO] Total time: ${t0} s`].join('\n')
      const tests = L.allFiles(join(root, 'src/test/munit')).filter((f) => f.endsWith('.xml'))
      lines.push(tests.length ? `[INFO] Found ${tests.length} MUnit test file(s). (This lab does not execute MUnit tests.)` : '[INFO] No MUnit test suites found in src/test/munit.')
      return [...lines, '[INFO] BUILD SUCCESS', `[INFO] Total time: ${t0} s`].join('\n')
    }
    if (goals.includes('package') || goals.includes('compile')) {
      lines.push('[INFO] --- mule-maven-plugin: process Mule sources and validate configuration ---')
      if (app.problems.length) return [...lines, ...app.problems.map((p) => `[ERROR] ${base(p.file)}:${p.line}  ${p.message}`), '[ERROR] Failed to execute goal mule-maven-plugin: the Mule application is not valid.', '[INFO] BUILD FAILURE', `[INFO] Total time: ${t0} s`].join('\n')
      if (goals.includes('package')) { const jar = join(root, 'target', `${app.name}-1.0.0-SNAPSHOT-mule-application.jar`); L.write(jar, 'PK (simulated Mule application archive)'); lines.push(`[INFO] Building archive: ${jar.replace(HOME, '~')}`); this.env.changed() }
      return [...lines, '[INFO] BUILD SUCCESS', `[INFO] Total time: ${t0} s`].join('\n')
    }
    return `[ERROR] Unknown lifecycle phase "${goals.join(' ')}". This lab supports: clean, test, package.`
  }
}

const HELP = `Files:   ls [-l]  cd  pwd  cat  head/tail -n N  grep [-n -i]  mkdir  touch  rm [-r]  cp  mv  tree  echo "x" > file  nano <file>
Build:   mvn clean test    mvn clean package    java -version
Run:     deploy (start the app)   stop   logs [-n 30]   poll (check watched directories)
Call:    curl [-i] [-X POST] [-H "Name: value"] [-d '{"json":1}'] http://localhost:8081/path
Platform: anypoint-cli-v4 conf <client_id|client_secret|organization> <value> | runtime-mgr:application:list|describe|deploy|modify|start|stop|logs|download-logs|delete    export NAME=value   (labs with a platform)
Systems: systems list | down <id> | up <id> | slow <id> | fail <id> <n> | reset      (ids: customers-api, orders-api, inventory-api, payments-api)
This is a simulated Mule runtime for learning. Type any command above; 'clear' empties the screen.`

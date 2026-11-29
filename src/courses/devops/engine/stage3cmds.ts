// Stage 3 commands: rsync (idempotent copies, local or laptop -> server over ssh) and du (where did the disk go?).
import { authenticate, reach, splitRemote } from './netcmds'
import { flagsOf } from './corecmds'
import { base, can, glob, join, parent, realpath, writeFile } from './fs'
import { CRON_DIR, crontabPath, validateCrontab } from './cron'
import { dumpText } from './pgdump'
import { pgPassword } from './svccmds'
import { pgAccepting } from './world'
import { DISK_BYTES, HOME } from './world'
import type { CmdCtx, CmdFn, OutLine } from './shellTypes'
import type { Fs, FsEntry } from './fs'

const num = (n: number) => Math.round(n).toLocaleString('en-US')

// ---------- rsync ----------

interface Side { fs: Fs; user: string; path: string; remote: boolean }

const sameFile = (a: FsEntry, b: FsEntry | undefined) => !!b && b.type === 'file' && a.type === 'file' && a.size === b.size && (a.content ?? '') === (b.content ?? '') && a.mtime === b.mtime

const rsync: CmdFn = (c) => {
  const { flags, operands, long, values } = flagsOf(c.argv.slice(1), ['e'])
  const dry = flags.has('n') || long.includes('--dry-run')
  const recursive = flags.has('a') || flags.has('r')
  const verbose = flags.has('v') || long.includes('--progress') || long.includes('--stats')
  const del = long.includes('--delete')
  const archive = flags.has('a')
  if (operands.length < 2) { c.err('Usage: rsync [OPTION]... SRC [SRC]... DEST'); c.err('rsync error: syntax or usage error (code 1) at main.c(1308) [client=3.2.7]'); return 1 }
  const destArg = operands[operands.length - 1], srcArgs = operands.slice(0, -1)
  const rs = srcArgs.map(splitRemote), rd = splitRemote(destArg)
  const remoteEnd = rd ?? rs.find(Boolean) ?? null
  if (remoteEnd) {
    if (c.host === 'remote') { c.err('rsync: the server has no route to another machine in this simulator: run it from your laptop, or copy between folders on the server'); return 1 }
    if (rs.some(Boolean) && rd) { c.err('rsync: please give exactly one remote side, like ubuntu@203.0.113.10:/tmp/upload/'); return 1 }
    if (!reach(c, remoteEnd.host, 'ssh')) { c.err('rsync: connection unexpectedly closed (0 bytes received so far) [sender]'); c.err('rsync error: unexplained error (code 255) at io.c(231) [sender=3.2.7]'); return 255 }
    const key = /-i\s+(\S+)/.exec(values.e ?? '')?.[1] ?? null
    const fail = authenticate(c, key, remoteEnd.user, remoteEnd.host)
    if (fail) { fail.forEach((l) => c.err(l)); c.err('rsync: connection unexpectedly closed (0 bytes received so far) [sender]'); c.err('rsync error: unexplained error (code 255) at io.c(231) [sender=3.2.7]'); return 255 }
  }
  const mine: Side = { fs: c.fs, user: c.user, path: '', remote: c.host === 'remote' }   // `remote` = lives on the server's disk (the one that can fill up)
  const server = (path: string): Side => ({ fs: c.w.fs.remote, user: remoteEnd?.user ?? 'ubuntu', path: path.startsWith('/') ? path : join(HOME.remote, path), remote: true })
  const laptop = (arg: string): Side => ({ fs: c.w.fs.local, user: c.user, path: c.abs(arg), remote: false })
  const place = (arg: string, r: ReturnType<typeof splitRemote>): Side => (r ? server(r.path) : remoteEnd ? laptop(arg) : { ...mine, path: c.abs(arg) })
  const dst = place(destArg, rd)
  const dstTrailing = /\/$/.test(rd ? rd.path : destArg)

  const lines: string[] = []
  let sent = 0, total = 0, errors = 0
  const errs: string[] = []
  const copyOne = (src: Side, rel: string, e: FsEntry, destPath: string) => {
    if (e.type === 'dir') {
      if (!dst.fs[destPath]) { if (!dry) dst.fs[destPath] = { ...e, owner: archive ? e.owner : dst.user, mtime: archive ? e.mtime : c.w.clock }; lines.push(rel.endsWith('/') ? rel : rel + '/') }
      return
    }
    total += e.size
    const cur = dst.fs[destPath]
    if (sameFile(e, cur)) return
    if (!can(src.fs[parent(src.path)] ?? e, src.user, 'r') && !can(e, src.user, 'r')) { errs.push(`rsync: [sender] send_files failed to open "${src.path}": Permission denied (13)`); errors++; return }
    const par = dst.fs[parent(destPath)]
    if (!par) { errs.push(`rsync: [Receiver] mkdir "${parent(destPath)}" failed: No such file or directory (2)`); errors++; return }
    if (!can(par, dst.user, 'w')) { errs.push(`rsync: [receiver] mkstemp "${parent(destPath)}/.${base(destPath)}.XXXXXX" failed: Permission denied (13)`); errors++; return }
    if (dst.remote && c.w.state.disks.rootUsedPct + (e.size / DISK_BYTES) * 100 > 100) {
      errs.push(`rsync: [receiver] write failed on "${destPath}": No space left on device (28)`)
      errs.push('rsync error: error in file IO (code 11) at receiver.c(378) [receiver=3.2.7]')
      errors = -1
      return
    }
    lines.push(rel)
    sent += e.size
    if (!dry) dst.fs[destPath] = { ...e, owner: archive ? e.owner : dst.user, mtime: archive ? e.mtime : c.w.clock }
  }

  for (let i = 0; i < srcArgs.length && errors >= 0; i++) {
    const arg = srcArgs[i], r = rs[i]
    const src: Side = r ? { ...server(r.path), path: server(r.path).path } : remoteEnd ? laptop(arg) : { ...mine, path: c.abs(arg) }
    const real = realpath(src.fs, src.path) ?? src.path
    const e = src.fs[real]
    if (!e) { errs.push(`rsync: [sender] link_stat "${src.path}" failed: No such file or directory (2)`); errors++; continue }
    src.path = real
    const contents = /\/$/.test(r ? r.path : arg)
    if (e.type === 'dir') {
      if (!recursive) { lines.push(`skipping directory ${arg.replace(/\/$/, '')}`); continue }
      const root = contents ? dst.path : join(dst.path, base(real))
      if (!dst.fs[parent(root)] && !(contents && dst.fs[dst.path])) { errs.push(`rsync: [Receiver] mkdir "${root}" failed: No such file or directory (2)`); errors++; continue }
      if (!dst.fs[root]) { if (!dry) dst.fs[root] = { ...e, owner: dst.user, mtime: c.w.clock }; lines.push(contents ? './' : base(real) + '/') }
      else if (contents) lines.push('./')
      const kids = Object.keys(src.fs).filter((p) => p.startsWith(real + '/')).sort()
      for (const p of kids) { const rel = (contents ? '' : base(real) + '/') + p.slice(real.length + 1); copyOne({ ...src, path: p }, rel, src.fs[p], join(root, p.slice(real.length + 1))) }
      if (del) {
        const have = new Set(kids.map((p) => p.slice(real.length + 1)))
        for (const p of Object.keys(dst.fs).filter((q) => q.startsWith(root + '/')).sort()) { const rel = p.slice(root.length + 1); if (!have.has(rel)) { lines.push(`deleting ${rel}`); if (!dry) delete dst.fs[p] } }
      }
    } else {
      const dEntry = dst.fs[realpath(dst.fs, dst.path) ?? dst.path]
      const destPath = dEntry?.type === 'dir' || (dstTrailing && !dEntry) ? join(realpath(dst.fs, dst.path) ?? dst.path, base(real)) : (realpath(dst.fs, dst.path, false) ?? dst.path)
      if (dstTrailing && !dEntry) {
        if (!dst.fs[parent(dst.path)]) { errs.push(`rsync: [Receiver] mkdir "${dst.path}" failed: No such file or directory (2)`); errors++; continue }
        if (!dry) dst.fs[dst.path] = { type: 'dir', mode: '755', owner: dst.user, size: 4096, mtime: c.w.clock }
      }
      copyOne(src, base(real), e, destPath)
    }
  }

  const out = (s: string) => c.out(s)
  if (verbose || errs.length === 0) {
    if (verbose) { out('sending incremental file list'); lines.forEach(out) }
  }
  errs.forEach((s) => c.err(s))
  if (errors === -1) return 11
  if (errors > 0) { c.err('rsync error: some files/attrs were not transferred (see previous errors) (code 23) at main.c(1338) [sender=3.2.7]'); return 23 }
  if (verbose) {
    const overhead = 48 + lines.reduce((n, l) => n + l.length, 0), recv = 35 + lines.length * 2
    const tot = sent + overhead + recv
    out('')
    out(`sent ${num(sent + overhead)} bytes  received ${num(recv)} bytes  ${(tot / 1.5).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} bytes/sec`)
    out(`total size is ${num(total)}  speedup is ${(total / tot).toFixed(2)}${dry ? ' (DRY RUN)' : ''}`)
  }
  void ({} as OutLine)
  return 0
}

// ---------- du ----------

const kb = (n: number) => Math.ceil(n / 4096) * 4   // disk usage in 1K blocks, rounded up to 4K blocks like a real file system

function fmt(k: number, human: boolean) {
  if (!human) return String(k)
  if (k < 1024) return `${k}K`
  const m = k / 1024
  if (m < 1024) return m < 10 ? `${(Math.ceil(m * 10) / 10).toFixed(1)}M` : `${Math.ceil(m)}M`
  const g = m / 1024
  return g < 10 ? `${(Math.ceil(g * 10) / 10).toFixed(1)}G` : `${Math.ceil(g)}G`
}

const du: CmdFn = (c) => {
  const { flags, operands } = flagsOf(c.argv.slice(1))
  const human = flags.has('h'), summary = flags.has('s'), all = flags.has('a'), grand = flags.has('c')
  let code = 0, sum = 0
  const sizeOf = (p: string): number => {
    const e = c.fs[p]
    if (!e) return 0
    let t = kb(e.size)
    if (e.type === 'dir') for (const q of Object.keys(c.fs)) if (parent(q) === p && q !== p) t += e.link ? 0 : sizeOf(q)
    return t
  }
  const walk = (p: string, shown: string, top: boolean) => {
    const e = c.fs[p]
    if (e?.type === 'dir' && !e.link) {
      const kids = Object.keys(c.fs).filter((q) => parent(q) === p && q !== p).sort()
      if (!summary) for (const q of kids) { if (c.fs[q].type === 'dir' && !c.fs[q].link) walk(q, join(shown, base(q)), false); else if (all) c.out(`${fmt(kb(c.fs[q].size), human)}\t${join(shown, base(q))}`) }
    }
    void top
    c.out(`${fmt(sizeOf(p), human)}\t${shown}`)
  }
  for (const o of operands.length ? operands : ['.']) {
    const p = c.abs(o)
    if (!c.fs[p]) { c.err(`du: cannot access '${o}': No such file or directory`); code = 1; continue }
    if (!can(c.fs[p], c.user, 'r') && c.fs[p].type === 'dir') { c.err(`du: cannot read directory '${o}': Permission denied`); code = 1; continue }
    sum += sizeOf(p)
    walk(p, o.replace(/(.)\/$/, '$1'), true)
  }
  if (grand) c.out(`${fmt(sum, human)}\ttotal`)
  return code
}

// ---------- gzip / gunzip / zcat ----------
// The simulator keeps the text itself; a .gz file just reports a smaller size (see writeFile in fs.ts), so `gunzip -c file.gz | psql` works.

const textLines = (s: string) => s.replace(/\n$/, '').split('\n')

const gzip: CmdFn = (c) => {
  const { flags, operands } = flagsOf(c.argv.slice(1))
  const prog = c.argv[0]
  const decompress = prog === 'gunzip' || prog === 'zcat' || flags.has('d')
  const toOut = prog === 'zcat' || flags.has('c')
  if (!operands.length) {
    if (c.stdin === null) { c.err(`${prog}: compressed data not read from a terminal. Use -f to force ${decompress ? 'decompression' : 'compression'}.`); return 1 }
    textLines(c.stdin).forEach((l) => c.out(l))   // a pipe: the "compressed bytes" are the same text, the next command un-gzips it
    return 0
  }
  let code = 0
  for (const f of operands) {
    const p = c.abs(f), e = c.fs[p]
    if (!e) { c.err(`${prog}: ${f}: No such file or directory`); code = 1; continue }
    if (e.type === 'dir') { c.err(`${prog}: ${f} is a directory -- ignored`); code = 1; continue }
    if (!can(e, c.user, 'r')) { c.err(`${prog}: ${f}: Permission denied`); code = 1; continue }
    if (decompress) {
      if (!f.endsWith('.gz')) { c.err(`${prog}: ${f}: unknown suffix -- ignored`); code = 2; continue }
      if (toOut) { textLines(e.content ?? '').forEach((l) => c.out(l)); continue }
      const dest = p.slice(0, -3)
      if (c.fs[dest]) { c.err(`${prog}: ${dest} already exists; not overwritten`); code = 2; continue }
      if (!can(c.fs[parent(p)], c.user, 'w')) { c.err(`${prog}: ${f}: Permission denied`); code = 1; continue }
      c.fs[dest] = { ...e, size: (e.content ?? '').length || e.size, mtime: e.mtime }
      delete c.fs[p]
    } else {
      if (f.endsWith('.gz')) { c.err(`${prog}: ${f} already has .gz suffix -- unchanged`); code = 2; continue }
      if (toOut) { textLines(e.content ?? '').forEach((l) => c.out(l)); continue }
      const dest = p + '.gz'
      if (c.fs[dest]) { c.err(`${prog}: ${dest} already exists; not overwritten`); code = 2; continue }
      if (!can(c.fs[parent(p)], c.user, 'w')) { c.err(`${prog}: ${f}.gz: Permission denied`); code = 1; continue }
      c.fs[dest] = { ...e, size: Math.ceil(e.size * (e.content === undefined ? 0.1 : 0.25)) + 20, mtime: e.mtime }
      if (!flags.has('k')) delete c.fs[p]
    }
  }
  return code
}

// ---------- pg_dump ----------

const pgDump: CmdFn = (c) => {
  const w = c.w
  if (c.host === 'local' || !w.x.pg.installed) {
    c.err("Command 'pg_dump' not found, but can be installed with:"); c.err(''); c.err('sudo apt install postgresql-client-common')
    return 127
  }
  const { values, operands } = flagsOf(c.argv.slice(1), ['h', 'U', 'd', 'p', 'f', 'F', 'T', 't', 'n'])
  const host = values.h, user = values.U ?? c.user
  const db = values.d ?? operands[0] ?? user
  const sock = 'connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed:'
  const tcp = `connection to server at "${host}" (127.0.0.1), port 5432 failed:`
  if (!host) {
    if (!(c.user === 'postgres' && user === 'postgres')) {
      if (user !== c.user) { c.err(`pg_dump: error: ${sock} FATAL:  Peer authentication failed for user "${user}"`); return 1 }
      if (!(user in w.x.pg.users)) { c.err(`pg_dump: error: ${sock} FATAL:  role "${user}" does not exist`); return 1 }
    }
  } else {
    if (!pgAccepting(w)) { c.err(`pg_dump: error: ${tcp} Connection refused`); c.err('\tIs the server running on that host and accepting TCP/IP connections?'); return 1 }
    const pw = pgPassword(c, host, user, db, 'pg_dump')
    if (pw === undefined) { c.err(`pg_dump: error: ${tcp} fe_sendauth: no password supplied`); c.tip('A script or cron job cannot type a password. Give it one without a prompt: a ~/.pgpass file (mode 600) or the PGPASSWORD variable.'); return 1 }
    if (w.x.pg.users[user] === undefined || w.x.pg.users[user] !== pw) { c.err(`pg_dump: error: ${tcp} FATAL:  password authentication failed for user "${user}"`); return 1 }
  }
  if (!(db in w.x.pg.dbs) && db !== 'postgres') { c.err(`pg_dump: error: ${host ? tcp : sock} FATAL:  database "${db}" does not exist`); return 1 }
  const text = dumpText(w, db)
  if (values.f !== undefined) {
    const p = c.abs(values.f)
    if (!c.fs[parent(p)] || !can(c.fs[parent(p)], c.user, 'w')) { c.err(`pg_dump: error: could not open output file "${values.f}": Permission denied`); return 1 }
    writeFile(c.fs, p, text, c.user, w.clock)
    return 0
  }
  textLines(text).forEach((l) => c.out(l))
  return 0
}

// ---------- crontab ----------

const crontab: CmdFn = (c) => {
  const { flags, operands, values } = flagsOf(c.argv.slice(1), ['u'])
  const owner = values.u ?? c.user
  if (values.u && values.u !== c.user && c.user !== 'root') { c.err(`must be privileged to use -u`); return 1 }
  const p = crontabPath(owner)
  const have = c.fs[p]
  if (flags.has('l')) {
    if (!have) { c.err(`no crontab for ${owner}`); return 1 }
    textLines(have.content ?? '').forEach((l) => c.out(l))
    return 0
  }
  if (flags.has('r')) {
    if (!have) { c.err(`no crontab for ${owner}`); return 1 }
    delete c.fs[p]
    return 0
  }
  if (flags.has('e')) {
    if (!have) c.out(`no crontab for ${owner} - using an empty one`)
    if (!c.fs[CRON_DIR]) { c.w.fs.remote[CRON_DIR] = { type: 'dir', mode: '1730', owner: 'root', size: 4096, mtime: c.w.clock } }
    c.result.edit = { host: c.host, path: p, sudo: true }
    return 0
  }
  if (operands.length === 1 && !flags.size) {   // crontab file: install it
    const src = c.fs[c.abs(operands[0])]
    if (!src) { c.err(`${operands[0]}: No such file or directory`); return 1 }
    const bad = validateCrontab(src.content ?? '')
    if (bad) { c.err(`"${operands[0]}":${bad.replace('line ', '')}`); c.err('errors in crontab file, can\'t install.'); return 1 }
    writeFile(c.fs, p, src.content ?? '', owner, c.w.clock, '600')
    if (c.w.x.cron) c.w.x.cron.lastMinute = Math.floor(c.w.clock / 60)
    return 0
  }
  c.err('usage:\tcrontab [-u user] file'); c.err('\tcrontab [-u user] [ -e | -l | -r ]'); return 1
}

// ---------- logrotate ----------

interface LrBlock { patterns: string[]; period: 'daily' | 'weekly' | 'monthly' | null; rotate: number; compress: boolean; missingok: boolean; notifempty: boolean; copytruncate: boolean; delaycompress: boolean; maxsize: number | null }

const sizeOfSpec = (s: string) => { const m = /^(\d+)([kKmMgG]?)$/.exec(s); if (!m) return null; return Number(m[1]) * ({ '': 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 } as Record<string, number>)[m[2].toLowerCase()] }

function parseLogrotate(text: string): { blocks: LrBlock[]; err?: string } {
  const blocks: LrBlock[] = []
  let cur: LrBlock | null = null, head = ''
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/#.*$/, '').trim()
    if (!l) continue
    if (!cur) {
      if (l.endsWith('{')) { head += ' ' + l.slice(0, -1); cur = { patterns: head.trim().split(/\s+/).filter(Boolean).map((x) => x.replace(/^"|"$/g, '')), period: null, rotate: 4, compress: false, missingok: false, notifempty: false, copytruncate: false, delaycompress: false, maxsize: null }; head = '' }
      else if (/^(include|compress|weekly|daily|monthly|rotate|create|dateext|missingok|notifempty)\b/.test(l)) continue   // global defaults are ignored in this simulator
      else head += ' ' + l
      continue
    }
    if (l === '}') { blocks.push(cur); cur = null; continue }
    const [k, v] = l.split(/\s+/)
    switch (k) {
      case 'daily': case 'weekly': case 'monthly': cur.period = k; break
      case 'rotate': cur.rotate = Number(v) || 0; break
      case 'compress': cur.compress = true; break
      case 'nocompress': cur.compress = false; break
      case 'missingok': cur.missingok = true; break
      case 'notifempty': cur.notifempty = true; break
      case 'copytruncate': cur.copytruncate = true; break
      case 'delaycompress': cur.delaycompress = true; break
      case 'maxsize': case 'size': cur.maxsize = sizeOfSpec(v ?? ''); break
      case 'create': case 'dateext': case 'sharedscripts': case 'su': case 'olddir': break
      default: return { blocks, err: `error: ${'/etc/logrotate.d'}:${i + 1}: unknown option '${k}' -- ignoring line` }
    }
  }
  if (cur) return { blocks, err: 'error: found end of file while inside a block' }
  return { blocks }
}

const stamp = (t: number) => { const d = new Date(t * 1000); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}` }
const PERIOD: Record<string, number> = { daily: 86400, weekly: 604800, monthly: 2592000 }

const logrotate: CmdFn = (c) => {
  const { flags, operands } = flagsOf(c.argv.slice(1), ['s'])
  const debug = flags.has('d'), force = flags.has('f'), verbose = flags.has('v') || debug
  if (!operands.length) { c.err('logrotate 3.19.0 - Copyright (C) 1995-2001 Red Hat, Inc.'); c.err('Usage: logrotate [-dfv?] [-m command] [-s statefile] <config_file>+'); return 1 }
  if (c.user !== 'root' && !debug) { c.err('error: error creating temp state file /var/lib/logrotate/status.tmp: Permission denied'); c.tip('logrotate writes to /var/lib and /var/log: run it with sudo.'); return 1 }
  const w = c.w
  const cr = (w.x.cron ??= { lastMinute: Math.floor(w.clock / 60), rotated: {} })
  const say = (s: string) => { if (verbose) c.out(s) }
  let code = 0
  for (const arg of operands) {
    const cp = c.abs(arg), ce = c.fs[cp]
    if (!ce) { c.err(`error: cannot open ${arg}: No such file or directory`); code = 1; continue }
    const cfgFiles = ce.type === 'dir' ? Object.keys(c.fs).filter((q) => parent(q) === cp && c.fs[q].type === 'file').sort() : [cp]
    for (const cf of cfgFiles) {
      const { blocks, err } = parseLogrotate(c.fs[cf].content ?? '')
      say(`reading config file ${cf}`)
      if (err) { c.err(err.replace('/etc/logrotate.d', cf)); code = 1; continue }
      say('Reading state from file: /var/lib/logrotate/status'); say('Allocating hash table for state file, size 64 entries'); say('')
      say(`Handling ${blocks.length} log${blocks.length === 1 ? '' : 's'}`); say('')
      for (const b of blocks) {
        say(`rotating pattern: ${b.patterns.join(' ')}  ${force ? 'forced from command line' : b.maxsize ? `${b.maxsize} bytes` : b.period ?? 'weekly'} (${b.rotate} rotations)`)
        say(`empty log files are ${b.notifempty ? 'not ' : ''}rotated, old logs are removed`)
        const files = b.patterns.flatMap((pat) => glob(c.fs, pat, '/', '/')).filter((f) => c.fs[f]?.type === 'file' && !/\.(\d+)(\.gz)?$/.test(f))
        if (!files.length) { if (!b.missingok) { c.err(`error: stat of ${b.patterns[0]} failed: No such file or directory`); code = 1 } else say(`log ${b.patterns[0]} does not exist -- skipping`); continue }
        for (const f of files) {
          const e = c.fs[f]
          const last = cr.rotated[f] ?? w.clock
          say(`considering log ${f}`); say(`  Now: ${stamp(w.clock)}`); say(`  Last rotated at ${stamp(last)}`)
          let need = force, why = 'log needs rotating'
          if (!need && b.notifempty && e.size === 0) { say('  log does not need rotating (log is empty)'); continue }
          if (!need && b.maxsize && e.size > b.maxsize) { need = true; why = `log needs rotating (log size ${e.size} is larger than max size ${b.maxsize})` }
          if (!need && w.clock - last >= PERIOD[b.period ?? 'weekly']) need = true
          if (!need) { say('  log does not need rotating'); continue }
          if (b.notifempty && e.size === 0) { say('  log does not need rotating (log is empty)'); continue }
          say(`  ${why}`)
          say(`rotating log ${f}, log->rotateCount is ${b.rotate}, log->logStart is 1`)
          if (debug) continue
          const ext = (n: number) => `${f}.${n}${b.compress ? '.gz' : ''}`
          for (let n = b.rotate; n >= 1; n--) {
            for (const sfx of ['', '.gz']) {
              const from = `${f}.${n}${sfx}`
              if (!c.fs[from]) continue
              if (n >= b.rotate) { delete c.fs[from]; say(`removing old log ${from}`) } else { c.fs[`${f}.${n + 1}${sfx}`] = c.fs[from]; delete c.fs[from] }
            }
          }
          if (b.rotate > 0) {
            const copy = { ...e, mtime: w.clock, size: b.compress ? Math.ceil(e.size * 0.1) + 20 : e.size }
            c.fs[b.compress && !b.delaycompress ? ext(1) : `${f}.1`] = copy
            say(`copying ${f} to ${f}.1`)
          }
          if (b.copytruncate) { c.fs[f] = { ...e, size: 0, content: '', mtime: w.clock }; say(`truncating ${f}`) }
          else { c.fs[f] = { ...e, size: 0, content: '', mtime: w.clock } }
          if (b.compress && !b.delaycompress) say(`compressing log with: /bin/gzip`)
          cr.rotated[f] = w.clock
        }
      }
    }
  }
  return code
}

export const STAGE3: Record<string, CmdFn> = { rsync, du, gzip, gunzip: gzip, zcat: gzip, pg_dump: pgDump, crontab, logrotate }
export type { CmdCtx }

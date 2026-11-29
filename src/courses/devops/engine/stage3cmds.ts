// Stage 3 commands: rsync (idempotent copies, local or laptop -> server over ssh) and du (where did the disk go?).
import { authenticate, reach, splitRemote } from './netcmds'
import { flagsOf } from './corecmds'
import { base, can, join, parent, realpath } from './fs'
import { HOME } from './world'
import type { CmdCtx, CmdFn, OutLine } from './shellTypes'
import type { Fs, FsEntry } from './fs'

const num = (n: number) => Math.round(n).toLocaleString('en-US')
const DISK_BYTES = 19 * 1024 ** 3   // `df -h` shows a 19G root disk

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

export const STAGE3: Record<string, CmdFn> = { rsync, du }
export type { CmdCtx }

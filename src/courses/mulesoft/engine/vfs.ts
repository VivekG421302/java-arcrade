// A tiny in-memory filesystem used for the learner's laptop (project, samples) and for the server (SFTP inbox).
export interface Entry { name: string; type: 'file' | 'dir'; size: number }
export const base = (p: string) => p.replace(/\/+$/, '').split('/').pop() || '/'
export const parentOf = (p: string) => { const a = p.replace(/\/+$/, '').split('/'); a.pop(); return a.join('/') || '/' }
export const join = (...parts: string[]) => norm(parts.join('/'))
export function norm(p: string, cwd = '/'): string {
  const abs = p.startsWith('/') ? p : `${cwd}/${p}`
  const out: string[] = []
  for (const seg of abs.split('/')) { if (!seg || seg === '.') continue; if (seg === '..') out.pop(); else out.push(seg) }
  return '/' + out.join('/')
}
export class Vfs {
  files: Record<string, string> = {}
  dirs = new Set<string>(['/'])
  mtimes: Record<string, number> = {}
  private clock = 1
  constructor(init?: Record<string, string>) { if (init) for (const [p, c] of Object.entries(init)) this.write(p, c) }
  clone(): Vfs { const v = new Vfs(); v.files = { ...this.files }; v.dirs = new Set(this.dirs); v.mtimes = { ...this.mtimes }; v.clock = this.clock; return v }
  toJSON() { return { files: this.files, dirs: [...this.dirs], mtimes: this.mtimes, clock: this.clock } }
  static fromJSON(j: { files: Record<string, string>; dirs: string[]; mtimes?: Record<string, number>; clock?: number }): Vfs { const v = new Vfs(); v.files = { ...j.files }; v.dirs = new Set(j.dirs); v.mtimes = { ...(j.mtimes ?? {}) }; v.clock = j.clock ?? 1; return v }
  exists(p: string) { return p in this.files || this.dirs.has(p) }
  isDir(p: string) { return this.dirs.has(p) }
  isFile(p: string) { return p in this.files }
  read(p: string): string | null { return this.files[p] ?? null }
  mtime(p: string) { return this.mtimes[p] ?? 0 }
  mkdirp(p: string) { let cur = ''; for (const seg of p.split('/').filter(Boolean)) { cur += '/' + seg; this.dirs.add(cur) } this.dirs.add('/') }
  write(p: string, content: string) { this.mkdirp(parentOf(p)); this.files[p] = content; this.mtimes[p] = this.clock++ }
  list(dir: string): Entry[] {
    const d = dir === '/' ? '' : dir
    const out = new Map<string, Entry>()
    for (const p of Object.keys(this.files)) if (p.startsWith(d + '/')) { const rest = p.slice(d.length + 1); const name = rest.split('/')[0]; if (rest.includes('/')) out.set(name, { name, type: 'dir', size: 0 }); else out.set(name, { name, type: 'file', size: this.files[p].length }) }
    for (const x of this.dirs) if (x !== dir && x.startsWith(d + '/')) { const name = x.slice(d.length + 1).split('/')[0]; if (!out.has(name)) out.set(name, { name, type: 'dir', size: 0 }) }
    return [...out.values()].sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1))
  }
  allFiles(dir: string): string[] { const d = dir === '/' ? '' : dir; return Object.keys(this.files).filter((p) => p.startsWith(d + '/')).sort() }
  rm(p: string, recursive = false): boolean {
    if (p in this.files) { delete this.files[p]; delete this.mtimes[p]; return true }
    if (this.dirs.has(p) && p !== '/') {
      const inside = this.allFiles(p), sub = [...this.dirs].filter((x) => x.startsWith(p + '/'))
      if ((inside.length || sub.length) && !recursive) return false
      inside.forEach((f) => { delete this.files[f]; delete this.mtimes[f] }); sub.forEach((x) => this.dirs.delete(x)); this.dirs.delete(p); return true
    }
    return false
  }
  mv(from: string, to: string): boolean {
    if (from in this.files) { const c = this.files[from]; this.rm(from); this.write(to, c); return true }
    if (this.dirs.has(from)) { this.mkdirp(to); for (const f of this.allFiles(from)) { this.write(to + f.slice(from.length), this.files[f]) } this.rm(from, true); return true }
    return false
  }
  cp(from: string, to: string): boolean {
    if (from in this.files) { this.write(to, this.files[from]); return true }
    if (this.dirs.has(from)) { this.mkdirp(to); for (const f of this.allFiles(from)) this.write(to + f.slice(from.length), this.files[f]); return true }
    return false
  }
}

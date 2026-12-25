// Line diff and three-way merge for the pretend repository.

export const toLines = (s: string): string[] => (s === '' ? [] : s.replace(/\n$/, '').split('\n'))
export const fromLines = (l: string[]): string => (l.length ? l.join('\n') + '\n' : '')

/** Pairs [i, j] of lines that a and b keep in common (longest common subsequence). */
export function matches(a: string[], b: string[]): [number, number][] {
  const n = a.length, m = b.length
  const t = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
  const out: [number, number][] = []
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] === b[j]) { out.push([i, j]); i++; j++ }
    else if (t[i + 1][j] >= t[i][j + 1]) i++
    else j++
  }
  return out
}

/** Unified-style listing: ' ' kept, '-' removed, '+' added. */
export function diffLines(a: string, b: string): string[] {
  const x = toLines(a), y = toLines(b), out: string[] = []
  let i = 0, j = 0
  for (const [p, q] of [...matches(x, y), [x.length, y.length] as [number, number]]) {
    while (i < p) out.push('-' + x[i++])
    while (j < q) out.push('+' + y[j++])
    if (p < x.length) { out.push(' ' + x[p]); i++; j++ }
  }
  return out
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i])

export interface Merged { text: string; conflict: boolean }

export function merge3(base: string, ours: string, theirs: string, ourName: string, theirName: string): Merged {
  if (ours === theirs) return { text: ours, conflict: false }
  if (ours === base) return { text: theirs, conflict: false }
  if (theirs === base) return { text: ours, conflict: false }
  const o = toLines(base), a = toLines(ours), b = toLines(theirs)
  const inA = new Map(matches(o, a)), inB = new Map(matches(o, b))
  const out: string[] = []
  let conflict = false, oi = 0, ai = 0, bi = 0
  const chunk = (oe: number, ae: number, be: number) => {
    const co = o.slice(oi, oe), ca = a.slice(ai, ae), cb = b.slice(bi, be)
    if (same(ca, co)) out.push(...cb)
    else if (same(cb, co) || same(ca, cb)) out.push(...ca)
    else {
      // Like git, keep lines both sides agree on outside the markers.
      let s = 0, e = 0
      while (s < ca.length && s < cb.length && ca[s] === cb[s]) s++
      while (e < ca.length - s && e < cb.length - s && ca[ca.length - 1 - e] === cb[cb.length - 1 - e]) e++
      conflict = true
      out.push(...ca.slice(0, s), `<<<<<<< ${ourName}`, ...ca.slice(s, ca.length - e), '=======',
        ...cb.slice(s, cb.length - e), `>>>>>>> ${theirName}`, ...ca.slice(ca.length - e))
    }
  }
  for (let k = 0; k < o.length; k++) {
    const p = inA.get(k), q = inB.get(k)
    if (p === undefined || q === undefined) continue
    chunk(k, p, q)
    out.push(o[k])
    oi = k + 1; ai = p + 1; bi = q + 1
  }
  chunk(o.length, a.length, b.length)
  return { text: fromLines(out), conflict }
}

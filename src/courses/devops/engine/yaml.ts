// A small YAML subset for docker-compose.yml: block maps and lists, flow lists/maps, quoted and plain scalars, comments.
// Errors read like the real thing ("yaml: line 7: ...") because a broken compose file is part of the lesson.

export type Y = null | boolean | number | string | Y[] | { [k: string]: Y }

interface Line { n: number; indent: number; text: string }

class YamlError extends Error { constructor(n: number, msg: string) { super(`yaml: line ${n}: ${msg}`) } }

/** Cuts a trailing comment that is outside quotes. */
function stripComment(s: string): string {
  let q = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) { if (ch === '\\' && q === '"') i++; else if (ch === q) q = ''; continue }
    if (ch === '"' || ch === "'") { if (i === 0 || /[\s[{,:]/.test(s[i - 1])) q = ch; continue }
    if (ch === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i)
  }
  return s
}

function scalar(raw: string, n: number): Y {
  const s = raw.trim()
  if (s === '' || s === '~' || s === 'null' || s === 'Null') return null
  if (s === 'true' || s === 'True') return true
  if (s === 'false' || s === 'False') return false
  if (/^-?\d+$/.test(s)) return Number(s)
  if (/^-?\d+\.\d+$/.test(s)) return Number(s)
  if (s[0] === '"') {
    if (!s.endsWith('"') || s.length < 2) throw new YamlError(n, 'found unexpected end of stream while scanning a quoted scalar')
    return s.slice(1, -1).replace(/\\(["\\nt])/g, (_m, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : c))
  }
  if (s[0] === "'") {
    if (!s.endsWith("'") || s.length < 2) throw new YamlError(n, 'found unexpected end of stream while scanning a quoted scalar')
    return s.slice(1, -1).replace(/''/g, "'")
  }
  return s
}

/** `[a, "b", [c]]` and `{k: v}` */
function flow(src: string, n: number): Y {
  let i = 0
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i++ }
  const item = (): Y => {
    ws()
    if (src[i] === '[') {
      i++; const out: Y[] = []
      for (;;) {
        ws()
        if (src[i] === ']') { i++; return out }
        if (i >= src.length) throw new YamlError(n, 'did not find expected \',\' or \']\'')
        out.push(item()); ws()
        if (src[i] === ',') i++
      }
    }
    if (src[i] === '{') {
      i++; const out: { [k: string]: Y } = {}
      for (;;) {
        ws()
        if (src[i] === '}') { i++; return out }
        if (i >= src.length) throw new YamlError(n, 'did not find expected \',\' or \'}\'')
        const k = String(item()); ws()
        if (src[i] !== ':') throw new YamlError(n, 'did not find expected key')
        i++; out[k] = item(); ws()
        if (src[i] === ',') i++
      }
    }
    let start = i
    if (src[i] === '"' || src[i] === "'") {
      const q = src[i++]
      while (i < src.length && src[i] !== q) { if (src[i] === '\\' && q === '"') i++; i++ }
      i++
      return scalar(src.slice(start, i), n)
    }
    while (i < src.length && !/[,\]}]/.test(src[i]) && !(src[i] === ':' && /\s/.test(src[i + 1] ?? ' '))) i++
    return scalar(src.slice(start, i), n)
  }
  const v = item(); ws()
  if (i < src.length) throw new YamlError(n, 'did not find expected <document start>')
  return v
}

function value(raw: string, n: number): Y {
  const s = raw.trim()
  if (s.startsWith('[') || s.startsWith('{')) return flow(s, n)
  return scalar(s, n)
}

/** Splits `key: rest`; the colon must be followed by a space or the end of the line. */
function splitKey(text: string): { key: string; rest: string } | null {
  let q = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) { if (ch === q) q = ''; continue }
    if ((ch === '"' || ch === "'") && i === 0) { q = ch; continue }
    if (ch === ':' && (i === text.length - 1 || text[i + 1] === ' ')) {
      const k = text.slice(0, i).trim()
      return { key: /^["'].*["']$/.test(k) ? k.slice(1, -1) : k, rest: text.slice(i + 1).trim() }
    }
  }
  return null
}

/** A file with several documents separated by `---` lines (kubectl apply -f). Empty documents are skipped. */
export function parseYamlAll(text: string): Y[] {
  const docs: Y[] = []
  let cur: string[] = [], start = 0
  const lines = text.replace(/\r/g, '').split('\n')
  const flush = (upto: number) => { if (cur.some((l) => l.trim() && !l.trim().startsWith('#'))) { try { docs.push(parseYaml(cur.join('\n'))) } catch (e) { throw new Error((e as Error).message.replace(/line (\d+)/, (_m, n: string) => `line ${Number(n) + start}`)) } } cur = []; start = upto }
  lines.forEach((l, i) => { if (/^---\s*$/.test(l)) flush(i + 1); else cur.push(l) })
  flush(lines.length)
  return docs
}

export function parseYaml(text: string): Y {
  const lines: Line[] = []
  const raws = text.replace(/\r/g, '').split('\n')
  for (let i = 0; i < raws.length; i++) {
    const raw = raws[i]
    if (/^\s*\t/.test(raw)) throw new YamlError(i + 1, 'found character that cannot start any token')
    // a block scalar (`script: |` or `run: >`): the indented lines below become one quoted string
    const bm = /^(\s*-?\s*(?:[^\s:#][^:]*:\s+)?)([|>])([-+]?)\s*$/.exec(raw)
    if (bm) {
      const base = raw.length - raw.trimStart().length
      const body: string[] = []
      let j = i + 1
      for (; j < raws.length; j++) { const r = raws[j]; if (r.trim() === '' ) { body.push(''); continue } if (r.length - r.trimStart().length <= base) break; body.push(r) }
      while (body.length && body[body.length - 1] === '') body.pop()
      const inner = Math.min(...body.filter((x) => x.trim() !== '').map((x) => x.length - x.trimStart().length), 1e9)
      const content = body.map((x) => (x.trim() === '' ? '' : x.slice(inner === 1e9 ? 0 : inner)))
      const textVal = bm[2] === '|' ? content.join('\n') + (bm[3] === '-' ? '' : '\n') : content.join(' ').trim()
      const t0 = `${bm[1]}${JSON.stringify(textVal)}`
      lines.push({ n: i + 1, indent: t0.length - t0.trimStart().length, text: t0.trim() })
      i = j - 1
      continue
    }
    const t = stripComment(raw).replace(/\s+$/, '')
    if (!t.trim() || t.trim() === '---') continue
    lines.push({ n: i + 1, indent: t.length - t.trimStart().length, text: t.trim() })
  }
  if (!lines.length) return null
  let p = 0

  const block = (indent: number): Y => {
    const first = lines[p]
    if (first.text.startsWith('- ') || first.text === '-') return seq(first.indent)
    return map(first.indent)
  }

  const seq = (indent: number): Y => {
    const out: Y[] = []
    while (p < lines.length && lines[p].indent === indent && (lines[p].text.startsWith('- ') || lines[p].text === '-')) {
      const l = lines[p]
      const rest = l.text === '-' ? '' : l.text.slice(2).trim()
      if (!rest) {
        p++
        out.push(p < lines.length && lines[p].indent > indent ? block(lines[p].indent) : null)
      } else if (splitKey(rest) && !rest.startsWith('[') && !rest.startsWith('{') && !/^["'].*["']$/.test(rest)) {
        // "- key: value" starts a map whose keys line up after the dash
        lines[p] = { n: l.n, indent: indent + 2, text: rest }
        out.push(map(indent + 2))
      } else { p++; out.push(value(rest, l.n)) }
    }
    if (p < lines.length && lines[p].indent > indent) throw new YamlError(lines[p].n, 'did not find expected \'-\' indicator')
    return out
  }

  const map = (indent: number): Y => {
    const out: { [k: string]: Y } = {}
    while (p < lines.length && lines[p].indent === indent) {
      const l = lines[p]
      if (l.text.startsWith('- ')) throw new YamlError(l.n, 'did not find expected key')
      const kv = splitKey(l.text)
      if (!kv) throw new YamlError(l.n, 'could not find expected \':\'')
      if (kv.key in out) throw new YamlError(l.n, `mapping key "${kv.key}" already defined at line ${l.n}`)
      p++
      if (kv.rest) {
        if (p < lines.length && lines[p].indent > indent) throw new YamlError(lines[p].n, 'mapping values are not allowed in this context')
        out[kv.key] = value(kv.rest, l.n)
      } else if (p < lines.length && lines[p].indent > indent) out[kv.key] = block(lines[p].indent)
      else if (p < lines.length && lines[p].indent === indent && (lines[p].text.startsWith('- ') || lines[p].text === '-')) out[kv.key] = seq(indent)   // a list at the same indent as its key
      else out[kv.key] = null
    }
    if (p < lines.length && lines[p].indent > indent) throw new YamlError(lines[p].n, 'mapping values are not allowed in this context')
    return out
  }

  const v = block(lines[0].indent)
  if (p < lines.length) throw new YamlError(lines[p].n, 'did not find expected key')
  return v
}

// ---------- dumping ----------

function dumpScalar(v: Y): string {
  if (v === null) return 'null'
  if (typeof v === 'boolean' || typeof v === 'number') return String(v)
  const s = String(v)
  const needs = s === '' || /^(true|false|null|yes|no|on|off|~)$/i.test(s) || /^-?\d+(\.\d+)?$/.test(s) || /^[\s{[*&!%@`|>'"#?-]/.test(s) || /:\s|\s#|\s$/.test(s) || /^-/.test(s)
  return needs ? JSON.stringify(s) : s
}

export function dumpYaml(v: Y, indent = 0): string[] {
  const pad = ' '.repeat(indent)
  if (Array.isArray(v)) {
    return v.flatMap((x) => {
      if (x !== null && typeof x === 'object') {
        const inner = dumpYaml(x, indent + 2)
        return [`${pad}- ${inner[0].trimStart()}`, ...inner.slice(1)]
      }
      return [`${pad}- ${dumpScalar(x)}`]
    })
  }
  if (v !== null && typeof v === 'object') {
    return Object.entries(v).flatMap(([k, x]) => {
      if (x !== null && typeof x === 'object' && (Array.isArray(x) ? x.length : Object.keys(x).length)) return [`${pad}${k}:`, ...dumpYaml(x, indent + 2)]
      if (x !== null && typeof x === 'object') return [`${pad}${k}: ${Array.isArray(x) ? '[]' : '{}'}`]
      return [`${pad}${k}: ${x === null ? '' : dumpScalar(x)}`.replace(/: $/, ':')]
    })
  }
  return [`${pad}${dumpScalar(v)}`]
}

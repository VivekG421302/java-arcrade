// A small DataWeave 2.0 interpreter that runs in the browser (no server, no dependencies), used by the MuleSoft IDE.
// It covers the core language this course teaches: header (output / var / fun), selectors, operators, lambdas with $ / $$,
// the common higher-order functions, match, do, default, as, JSON / CSV / XML output. It is NOT the full Mule runtime:
// anything outside this subset fails with an explicit message instead of guessing.
// Kept free of imports so the build scripts and the verifier can run it under Node.

export class DwError extends Error {
  constructor(message: string, public line?: number) { super(message) }
}

// ---------------------------------------------------------------- values
export class Obj {
  constructor(public e: [string, Val, Record<string, Val>?][] = []) {}
  get(k: string): Val { const f = this.e.find((x) => x[0] === k); return f ? f[1] : null }
  has(k: string) { return this.e.some((x) => x[0] === k) }
}
export interface Fn { kind: 'fn'; name: string; call: (a: Val[]) => Val; init?: Val; hasInit?: boolean }
export type Val = null | boolean | number | string | Val[] | Obj | Fn

const isFn = (v: unknown): v is Fn => !!v && typeof v === 'object' && (v as Fn).kind === 'fn'
export const typeOf = (v: Val): string => v === null ? 'Null' : typeof v === 'boolean' ? 'Boolean' : typeof v === 'number' ? 'Number' : typeof v === 'string' ? 'String' : Array.isArray(v) ? 'Array' : isFn(v) ? 'Function' : 'Object'

// ---------------------------------------------------------------- lexer
type Tok = { t: 'num' | 'str' | 'id' | 'ph' | 'op' | 'eof'; v: string; line: number; pos: number; end: number }
const KEYWORDS = new Set(['var', 'fun', 'if', 'else', 'match', 'case', 'do', 'default', 'as', 'is', 'and', 'or', 'not', 'null', 'true', 'false', 'output', 'import', 'input', 'type', 'ns', 'using'])
const OPS3 = ['---']
const OPS2 = ['++', '--', '==', '!=', '<=', '>=', '->', '~=', '..', '.*']

function lex(src: string, line0: number): Tok[] {
  const out: Tok[] = []
  let i = 0, line = line0
  const n = src.length
  const push = (t: Tok['t'], v: string, pos: number) => out.push({ t, v, line, pos, end: i })
  while (i < n) {
    const c = src[i]
    if (c === '\n') { line++; i++; continue }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue }
    if (c === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++ } i += 2; continue }
    const start = i
    if (/[0-9]/.test(c)) {
      while (i < n && /[0-9]/.test(src[i])) i++
      if (src[i] === '.' && /[0-9]/.test(src[i + 1] ?? '')) { i++; while (i < n && /[0-9]/.test(src[i])) i++ }
      if (/[eE]/.test(src[i] ?? '') && /[0-9+-]/.test(src[i + 1] ?? '')) { i += 2; while (i < n && /[0-9]/.test(src[i])) i++ }
      push('num', src.slice(start, i), start); continue
    }
    if (c === '"' || c === "'") {
      const q = c; i++
      let s = ''
      while (i < n && src[i] !== q) {
        if (src[i] === '\\' && i + 1 < n) {
          const d = src[i + 1]
          s += d === 'n' ? '\n' : d === 't' ? '\t' : d === 'r' ? '\r' : d === '$' ? '\u0001' : d
          i += 2
        } else { if (src[i] === '\n') line++; s += src[i++] }
      }
      if (i >= n) throw new DwError('Unterminated string literal', line)
      i++
      push('str', s, start); continue
    }
    if (c === '`') { i++; const s = i; while (i < n && src[i] !== '`') i++; const v = src.slice(s, i); i++; push('id', v, start); continue }
    if (c === '$') { while (src[i] === '$') i++; push('ph', String(i - start), start); continue }
    if (/[A-Za-z_]/.test(c)) {
      while (i < n && /[A-Za-z0-9_]/.test(src[i])) i++
      // Module::function, for example Batch::isFailedRecord(): one identifier that a host can bind
      while (src[i] === ':' && src[i + 1] === ':' && /[A-Za-z_]/.test(src[i + 2] ?? '')) { i += 2; while (i < n && /[A-Za-z0-9_]/.test(src[i])) i++ }
      push('id', src.slice(start, i), start); continue
    }
    const three = src.slice(i, i + 3), two = src.slice(i, i + 2)
    if (OPS3.includes(three)) { i += 3; push('op', three, start); continue }
    if (OPS2.includes(two)) { i += 2; push('op', two, start); continue }
    if ('+-*/<>=!?:,.()[]{}@|&~%'.includes(c)) { i++; push('op', c, start); continue }
    throw new DwError(`Unexpected character '${c}'`, line)
  }
  out.push({ t: 'eof', v: '', line, pos: n, end: n })
  return out
}

// ---------------------------------------------------------------- AST
type Node =
  | { k: 'num'; v: number; line: number } | { k: 'str'; v: string; line: number } | { k: 'interp'; parts: (string | Node)[]; line: number } | { k: 'bool'; v: boolean; line: number } | { k: 'null'; line: number }
  | { k: 'ph'; n: number; line: number } | { k: 'var'; name: string; line: number }
  | { k: 'arr'; items: Node[]; line: number }
  | { k: 'obj'; ents: ObjEnt[]; line: number }
  | { k: 'sel'; mode: 'key' | 'multi' | 'desc' | 'idx' | 'filter' | 'attr'; t: Node; key?: string; idx?: Node; line: number }
  | { k: 'exists'; x: Node; line: number }
  | { k: 'call'; f: Node; args: Node[]; line: number }
  | { k: 'bin'; op: string; l: Node; r: Node; line: number }
  | { k: 'un'; op: string; x: Node; line: number }
  | { k: 'default'; l: Node; r: Node; line: number }
  | { k: 'if'; c: Node; a: Node; b: Node; line: number }
  | { k: 'as'; x: Node; type: string; fmt?: Node; line: number }
  | { k: 'is'; x: Node; type: string; line: number }
  | { k: 'lam'; params: { name: string; def?: Node }[]; body: Node; line: number }
  | { k: 'match'; x: Node; cases: Case[]; line: number }
  | { k: 'do'; defs: Def[]; body: Node; line: number }
type ObjEnt = { key?: Node; keyIsExpr?: boolean; attrs?: { name: string; v: Node }[]; value?: Node; spread?: Node }
type Def = { kind: 'var'; name: string; v: Node } | { kind: 'fun'; name: string; params: { name: string; def?: Node }[]; body: Node }
type Case = { pat: { kind: 'else' } | { kind: 'lit'; v: Node } | { kind: 'type'; bind?: string; type: string } | { kind: 'bind'; name: string }; guard?: Node; body: Node }

const FORBIDDEN_INFIX = new Set([...KEYWORDS])

class Parser {
  i = 0
  constructor(private toks: Tok[], private src: string) {}
  get tok() { return this.toks[Math.min(this.i, this.toks.length - 1)] }
  peek(n = 1) { return this.toks[Math.min(this.i + n, this.toks.length - 1)] }
  isOp(v: string, t = this.tok) { return t.t === 'op' && t.v === v }
  isId(v: string, t = this.tok) { return t.t === 'id' && t.v === v }
  eat() { const t = this.tok; if (t.t !== 'eof') this.i++; return t }
  atEof(): boolean { return this.tok.t === 'eof' }
  get atEnd() { return this.atEof() }
  fail(msg: string, t = this.tok): never { throw new DwError(msg, t.line) }
  expectOp(v: string) { if (!this.isOp(v)) this.fail(`Expecting '${v}' but found ${this.tok.t === 'eof' ? 'end of script' : `'${this.tok.v}'`}`); return this.eat() }
  expectId(v: string) { if (!this.isId(v)) this.fail(`Expecting '${v}' but found ${this.tok.t === 'eof' ? 'end of script' : `'${this.tok.v}'`}`); return this.eat() }

  // header: returns directives (only output mime is needed) and definitions
  header(): { output: string; defs: Def[]; outLine: string } {
    const defs: Def[] = []
    let output = 'application/json', outLine = ''
    while (!this.atEof()) {
      const t = this.tok
      if (t.t === 'op' && t.v === '%') { this.eat(); this.eat(); this.eat(); continue }   // %dw 2.0
      if (t.t === 'id' && t.v === 'output') {
        const ln = t.line
        const from = t.pos
        let to = t.end
        this.eat()
        while (!this.atEof() && this.tok.line === ln) { to = this.tok.end; this.eat() }
        const raw = this.src.slice(from, to)
        outLine = raw
        const m = raw.match(/^output\s+([\w+\-./]+)/)
        if (m) output = m[1]
        continue
      }
      if (t.t === 'id' && (t.v === 'import' || t.v === 'input' || t.v === 'ns' || t.v === 'type')) { const ln = t.line; this.eat(); while (!this.atEof() && this.tok.line === ln) this.eat(); continue }
      if (t.t === 'id' && t.v === 'var') { defs.push(this.varDef()); continue }
      if (t.t === 'id' && t.v === 'fun') { defs.push(this.funDef()); continue }
      this.fail(`Unexpected '${t.v}' in the header. A header holds %dw, output, import, var and fun declarations, followed by a --- line.`)
    }
    return { output, defs, outLine }
  }
  varDef(): Def {
    this.expectId('var'); const name = this.eat().v
    if (this.isOp(':')) { this.eat(); this.skipType() }
    this.expectOp('='); return { kind: 'var', name, v: this.expr() }
  }
  funDef(): Def {
    this.expectId('fun'); const name = this.eat().v
    this.expectOp('(')
    const params = this.params()
    if (this.isOp(':')) { this.eat(); this.skipType() }
    this.expectOp('='); return { kind: 'fun', name, params, body: this.expr() }
  }
  params(): { name: string; def?: Node }[] {   // after '(' up to and including ')'
    const ps: { name: string; def?: Node }[] = []
    while (!this.isOp(')')) {
      const name = this.eat().v
      if (this.isOp(':')) { this.eat(); this.skipType() }
      let def: Node | undefined
      if (this.isOp('=')) { this.eat(); def = this.expr() }
      ps.push({ name, def })
      if (this.isOp(',')) this.eat(); else break
    }
    this.expectOp(')')
    return ps
  }
  skipType() {
    if (this.isOp('(')) { let d = 0; do { if (this.isOp('(')) d++; if (this.isOp(')')) d--; this.eat() } while (d > 0 && this.tok.t !== 'eof'); return }
    this.eat()
    if (this.isOp('<')) { let d = 0; do { if (this.isOp('<')) d++; if (this.isOp('>')) d--; this.eat() } while (d > 0 && this.tok.t !== 'eof') }
    if (this.isOp('?')) this.eat()
  }

  body(): Node { const e = this.expr(); if (this.tok.t !== 'eof') this.fail(`Unexpected '${this.tok.v}'. Operands need an operator or a function name between them (for example: payload map ...).`); return e }

  expr(): Node { return this.ifExpr() }
  ifExpr(): Node {
    if (this.isId('if')) {
      const line = this.eat().line
      this.expectOp('('); const c = this.expr(); this.expectOp(')')
      const a = this.expr()
      this.expectId('else')
      const b = this.expr()
      return { k: 'if', c, a, b, line }
    }
    return this.infixApp()
  }
  /** `a fn b`: any identifier between two operands is an infix function call (map, filter, reduce, to, ...). `match` is handled here too. */
  infixApp(): Node {
    let left = this.defaultExpr()
    for (;;) {
      const t = this.tok
      if (this.isId('match')) { left = this.matchExpr(left); continue }
      if (t.t === 'id' && !FORBIDDEN_INFIX.has(t.v) && this.startsOperand(this.peek())) {
        this.eat()
        const right = this.infixOperand()
        left = { k: 'call', f: { k: 'var', name: t.v, line: t.line }, args: [left, right], line: t.line }
        continue
      }
      return left
    }
  }
  startsOperand(t: Tok) {
    return t.t === 'num' || t.t === 'str' || t.t === 'ph' || (t.t === 'id' && (!FORBIDDEN_INFIX.has(t.v) || ['null', 'true', 'false', 'if', 'do', 'not'].includes(t.v))) || (t.t === 'op' && ['(', '[', '{', '-', '!'].includes(t.v))
  }
  infixOperand(): Node {
    if (this.isLambdaAhead()) return this.lambda()
    if (this.isId('if')) return this.ifExpr()
    return this.implicit(this.defaultExpr())
  }
  isLambdaAhead() {
    if (!this.isOp('(')) return false
    let d = 0, j = this.i
    for (; j < this.toks.length; j++) {
      const t = this.toks[j]
      if (t.t === 'op' && t.v === '(') d++
      else if (t.t === 'op' && t.v === ')') { d--; if (d === 0) break }
      else if (t.t === 'eof') return false
    }
    const nx = this.toks[j + 1]
    return !!nx && nx.t === 'op' && nx.v === '->'
  }
  lambda(): Node {
    const line = this.tok.line
    this.expectOp('(')
    const params = this.params()
    this.expectOp('->')
    return { k: 'lam', params, body: this.expr(), line }
  }
  /** An operand that uses $, $$ or $$$ and is not already a lambda becomes an implicit lambda. */
  implicit(n: Node): Node {
    let max = 0
    const walk = (x: Node | undefined) => {
      if (!x) return
      switch (x.k) {
        case 'ph': max = Math.max(max, x.n); break
        case 'lam': break
        case 'arr': x.items.forEach(walk); break
        case 'interp': x.parts.forEach((q) => { if (typeof q !== 'string') walk(q) }); break
        case 'obj': x.ents.forEach((e) => { walk(e.key); walk(e.value); walk(e.spread); e.attrs?.forEach((a) => walk(a.v)) }); break
        case 'sel': walk(x.t); walk(x.idx); break
        case 'exists': walk(x.x); break
        case 'call': walk(x.f); x.args.forEach(walk); break
        case 'bin': walk(x.l); walk(x.r); break
        case 'un': walk(x.x); break
        case 'default': walk(x.l); walk(x.r); break
        case 'if': walk(x.c); walk(x.a); walk(x.b); break
        case 'as': walk(x.x); walk(x.fmt); break
        case 'is': walk(x.x); break
        case 'match': walk(x.x); x.cases.forEach((c) => { walk(c.guard); walk(c.body) }); break
        case 'do': x.defs.forEach((d) => (d.kind === 'var' ? walk(d.v) : walk(d.body))); walk(x.body); break
      }
    }
    walk(n)
    if (!max) return n
    const names = ['$', '$$', '$$$']
    return { k: 'lam', params: names.slice(0, Math.max(1, max)).map((name) => ({ name })), body: n, line: n.line }
  }

  defaultExpr(): Node {
    let l = this.orExpr()
    while (this.isId('default')) {
      const line = this.eat().line
      const r = this.orExpr()
      l = { k: 'default', l, r, line }
    }
    return l
  }
  orExpr(): Node { let l = this.andExpr(); while (this.isId('or')) { const line = this.eat().line; l = { k: 'bin', op: 'or', l, r: this.andExpr(), line } } return l }
  andExpr(): Node { let l = this.eqExpr(); while (this.isId('and')) { const line = this.eat().line; l = { k: 'bin', op: 'and', l, r: this.eqExpr(), line } } return l }
  eqExpr(): Node {
    let l = this.relExpr()
    while (this.isOp('==') || this.isOp('!=') || this.isOp('~=')) { const t = this.eat(); l = { k: 'bin', op: t.v, l, r: this.relExpr(), line: t.line } }
    return l
  }
  relExpr(): Node {
    let l = this.isExpr()
    while (this.isOp('<') || this.isOp('>') || this.isOp('<=') || this.isOp('>=')) { const t = this.eat(); l = { k: 'bin', op: t.v, l, r: this.isExpr(), line: t.line } }
    return l
  }
  isExpr(): Node {
    const x = this.addExpr()
    if (this.isId('is')) { const line = this.eat().line; return { k: 'is', x, type: this.eat().v, line } }
    return x
  }
  addExpr(): Node {
    let l = this.mulExpr()
    while (this.isOp('+') || this.isOp('-') || this.isOp('++') || this.isOp('--')) { const t = this.eat(); l = { k: 'bin', op: t.v, l, r: this.mulExpr(), line: t.line } }
    return l
  }
  mulExpr(): Node {
    let l = this.asExpr()
    while (this.isOp('*') || this.isOp('/')) { const t = this.eat(); l = { k: 'bin', op: t.v, l, r: this.asExpr(), line: t.line } }
    return l
  }
  asExpr(): Node {
    let x = this.unary()
    while (this.isId('as')) {
      const line = this.eat().line
      const type = this.eat().v
      let fmt: Node | undefined
      if (this.isOp('{')) fmt = this.objectLit()
      x = { k: 'as', x, type, fmt, line }
    }
    return x
  }
  unary(): Node {
    if (this.isOp('-')) { const line = this.eat().line; return { k: 'un', op: '-', x: this.unary(), line } }
    if (this.isOp('!') || this.isId('not')) { const line = this.eat().line; return { k: 'un', op: '!', x: this.unary(), line } }
    return this.postfix()
  }
  postfix(): Node {
    let x = this.primary()
    for (;;) {
      const t = this.tok
      if (this.isOp('.')) {
        this.eat()
        if (this.isOp('@')) { this.eat(); const k = this.eat(); x = { k: 'sel', mode: 'attr', t: x, key: k.v, line: t.line }; continue }
        const k = this.eat()
        if (k.t !== 'id' && k.t !== 'str') this.fail(`Expecting a field name after '.' but found '${k.v}'`, k)
        x = { k: 'sel', mode: 'key', t: x, key: k.v, line: t.line }; continue
      }
      if (this.isOp('.*')) { this.eat(); const k = this.eat(); x = { k: 'sel', mode: 'multi', t: x, key: k.v, line: t.line }; continue }
      if (this.isOp('..')) { this.eat(); const k = this.eat(); x = { k: 'sel', mode: 'desc', t: x, key: k.v, line: t.line }; continue }
      if (this.isOp('[')) {
        this.eat()
        if (this.isOp('?')) { this.eat(); const c = this.expr(); this.expectOp(']'); const lc = this.implicit(c); x = { k: 'sel', mode: 'filter', t: x, idx: lc.k === 'lam' ? lc : { k: 'lam', params: [{ name: '$' }], body: lc, line: c.line }, line: t.line }; continue }
        const idx = this.expr(); this.expectOp(']')
        x = { k: 'sel', mode: 'idx', t: x, idx, line: t.line }; continue
      }
      if (this.isOp('(') && (x.k === 'var' || x.k === 'sel' || x.k === 'call') && t.line === this.toks[this.i - 1].line) {
        this.eat()
        const args: Node[] = []
        const hof = x.k === 'var' && HOFS.has(x.name)
        while (!this.isOp(')')) { args.push(this.isLambdaAhead() ? this.lambda() : args.length >= 1 && hof ? this.implicit(this.expr()) : this.expr()); if (this.isOp(',')) this.eat(); else break }
        this.expectOp(')')
        x = { k: 'call', f: x, args, line: t.line }; continue
      }
      if (this.isOp('?') && x.k === 'sel') { this.eat(); x = { k: 'exists', x, line: t.line }; continue }
      return x
    }
  }

  primary(): Node {
    const t = this.tok
    if (t.t === 'num') { this.eat(); return { k: 'num', v: Number(t.v), line: t.line } }
    if (t.t === 'str') { this.eat(); return this.stringNode(t) }
    if (t.t === 'ph') { this.eat(); return { k: 'ph', n: Number(t.v), line: t.line } }
    if (t.t === 'id') {
      if (t.v === 'true' || t.v === 'false') { this.eat(); return { k: 'bool', v: t.v === 'true', line: t.line } }
      if (t.v === 'null') { this.eat(); return { k: 'null', line: t.line } }
      if (t.v === 'do') return this.doExpr()
      if (t.v === 'if') return this.ifExpr()
      if (KEYWORDS.has(t.v) && !['output', 'input', 'type', 'ns', 'import'].includes(t.v)) this.fail(`Unexpected '${t.v}'`)
      this.eat(); return { k: 'var', name: t.v, line: t.line }
    }
    if (t.t === 'op') {
      if (t.v === '(') {
        if (this.isLambdaAhead()) return this.lambda()
        this.eat(); const e = this.expr(); this.expectOp(')'); return e
      }
      if (t.v === '[') {
        this.eat(); const items: Node[] = []
        while (!this.isOp(']')) { items.push(this.expr()); if (this.isOp(',')) this.eat(); else break }
        this.expectOp(']'); return { k: 'arr', items, line: t.line }
      }
      if (t.v === '{') return this.objectLit()
    }
    this.fail(t.t === 'eof' ? 'The expression is incomplete: the script ends where a value was expected' : `Unexpected '${t.v}'`)
  }
  /** A string literal; `$(expression)` inside it is interpolated. */
  stringNode(t: Tok): Node {
    const raw = t.v
    if (!raw.includes('$(')) return { k: 'str', v: raw.replace(/\u0001/g, '$'), line: t.line }
    const parts: (string | Node)[] = []
    let i = 0, text = ''
    while (i < raw.length) {
      if (raw[i] === '$' && raw[i + 1] === '(') {
        let d = 1, j = i + 2
        while (j < raw.length && d > 0) { if (raw[j] === '(') d++; else if (raw[j] === ')') d--; j++ }
        if (d !== 0) throw new DwError("Unclosed $( in a string", t.line)
        if (text) { parts.push(text.replace(/\u0001/g, '$')); text = '' }
        const sub = raw.slice(i + 2, j - 1)
        const p = new Parser(lex(sub, t.line), sub)
        const e = p.expr()
        if (!p.atEof()) throw new DwError(`Unexpected '${p.tok.v}' inside $( )`, t.line)
        parts.push(e)
        i = j
      } else text += raw[i++]
    }
    if (text) parts.push(text.replace(/\u0001/g, '$'))
    return { k: 'interp', parts, line: t.line }
  }
  objectLit(): Node {
    const line = this.expectOp('{').line
    const ents: ObjEnt[] = []
    while (!this.isOp('}')) {
      if (this.isOp('(')) {
        this.eat(); const e = this.expr(); this.expectOp(')')
        if (this.isOp(':')) { this.eat(); ents.push({ key: e, keyIsExpr: true, value: this.expr() }) }
        else ents.push({ spread: e })
      } else {
        const k = this.eat()
        if (k.t !== 'id' && k.t !== 'str' && k.t !== 'num') this.fail(`Expecting a key in the object but found '${k.v}'`, k)
        let attrs: { name: string; v: Node }[] | undefined
        if (this.isOp('@')) {
          this.eat(); this.expectOp('('); attrs = []
          while (!this.isOp(')')) { const a = this.eat(); this.expectOp(':'); attrs.push({ name: a.v, v: this.expr() }); if (this.isOp(',')) this.eat(); else break }
          this.expectOp(')')
        }
        this.expectOp(':')
        ents.push({ key: { k: 'str', v: k.v, line: k.line }, attrs, value: this.expr() })
      }
      if (this.isOp(',')) this.eat(); else break
    }
    this.expectOp('}')
    return { k: 'obj', ents, line }
  }
  doExpr(): Node {
    const line = this.eat().line
    this.expectOp('{')
    const defs: Def[] = []
    while (!this.isOp('---')) {
      if (this.isId('var')) defs.push(this.varDef())
      else if (this.isId('fun')) defs.push(this.funDef())
      else this.fail(`Expecting 'var', 'fun' or '---' inside do { } but found '${this.tok.v}'`)
    }
    this.eat()
    const body = this.expr()
    this.expectOp('}')
    return { k: 'do', defs, body, line }
  }
  matchExpr(x: Node): Node {
    const line = this.eat().line
    this.expectOp('{')
    const cases: Case[] = []
    while (!this.isOp('}')) {
      if (this.isId('else')) { this.eat(); this.expectOp('->'); cases.push({ pat: { kind: 'else' }, body: this.expr() }); continue }
      this.expectId('case')
      let pat: Case['pat']
      if (this.isId('is')) { this.eat(); pat = { kind: 'type', type: this.eat().v } }
      else if (this.tok.t === 'id' && !KEYWORDS.has(this.tok.v) && this.isId('is', this.peek())) { const bind = this.eat().v; this.eat(); pat = { kind: 'type', bind, type: this.eat().v } }
      else if (this.tok.t === 'id' && !KEYWORDS.has(this.tok.v) && (this.isId('if', this.peek()) || this.isOp('->', this.peek()))) pat = { kind: 'bind', name: this.eat().v }
      else pat = { kind: 'lit', v: this.addExpr() }
      let guard: Node | undefined
      if (this.isId('if')) { this.eat(); guard = this.expr() }
      this.expectOp('->')
      cases.push({ pat, guard, body: this.expr() })
    }
    this.expectOp('}')
    return { k: 'match', x, cases, line }
  }
}

// ---------------------------------------------------------------- evaluation
class Env {
  v = new Map<string, Val>()
  constructor(public parent: Env | null = null) {}
  find(n: string): Val | undefined { for (let e: Env | null = this; e; e = e.parent) if (e.v.has(n)) return e.v.get(n) }
  hasName(n: string) { for (let e: Env | null = this; e; e = e.parent) if (e.v.has(n)) return true; return false }
}

const num = (n: number) => (Number.isFinite(n) ? Number(n.toPrecision(15)) : n)
const fail = (msg: string, line?: number): never => { throw new DwError(msg, line) }
const show = (v: Val): string => (v === null ? 'null' : typeof v === 'string' ? JSON.stringify(v) : isFn(v) ? 'a function' : Array.isArray(v) || v instanceof Obj ? JSON.stringify(toPlain(v)) : String(v))
const desc = (v: Val) => `${typeOf(v)} (${show(v)})`

/** Converts plain JavaScript data (JSON-like, plus functions) into DataWeave values, keeping key order. */
export function fromPlain(v: unknown): Val {
  if (v === null || v === undefined) return null
  if (typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string') return v
  if (typeof v === 'function') { const f = v as (...a: unknown[]) => unknown; return { kind: 'fn', name: f.name || 'native', call: (a) => fromPlain(f(...a.map(toPlain))) } }
  if (Array.isArray(v)) return v.map(fromPlain)
  if (v instanceof Obj) return v
  if (typeof v === 'object') return new Obj(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, fromPlain(x)] as [string, Val]))
  return String(v)
}

export function toPlain(v: Val): unknown {
  if (Array.isArray(v)) return v.map(toPlain)
  if (v instanceof Obj) { const o: Record<string, unknown> = {}; v.e.forEach(([k, x]) => { o[k] = toPlain(x) }); return o }
  return isFn(v) ? '<function>' : v
}
const deepEq = (a: Val, b: Val): boolean => {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEq(x, b[i]))
  if (a instanceof Obj && b instanceof Obj) return a.e.length === b.e.length && a.e.every(([k, x], i) => b.e[i][0] === k && deepEq(x, b.e[i][1]))
  return false
}
const toStr = (v: Val): string => (v === null ? '' : typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : fail(`Cannot coerce ${desc(v)} to String`))
const key = (v: Val): string => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : fail(`Cannot use ${desc(v)} as a key`))

function formatNumber(n: number, fmt: string): string {
  const [ip, fp = ''] = fmt.split('.')
  const dec = (fp.match(/[0#]/g) || []).length
  const minDec = (fp.match(/0/g) || []).length
  let s = Math.abs(n).toFixed(dec)
  if (dec > minDec && s.includes('.')) { let [a, b] = s.split('.'); while (b.length > minDec && b.endsWith('0')) b = b.slice(0, -1); s = b ? `${a}.${b}` : a }
  let [a, b] = s.split('.')
  const minInt = (ip.replace(/,/g, '').match(/0/g) || []).length
  a = a.padStart(minInt, '0')
  if (ip.includes(',')) a = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return (n < 0 ? '-' : '') + (b ? `${a}.${b}` : a)
}

const arrOf = (v: Val, fnName: string, line?: number): Val[] | null => (v === null ? null : Array.isArray(v) ? v : fail(`You called the function '${fnName}' with these arguments: 1: ${desc(v)}, but it expects an Array as the first argument`, line))
const objOf = (v: Val, fnName: string, line?: number): Obj | null => (v === null ? null : v instanceof Obj ? v : fail(`You called the function '${fnName}' with these arguments: 1: ${desc(v)}, but it expects an Object as the first argument`, line))
const fnArg = (v: Val, fnName: string, line?: number): Fn => (isFn(v) ? v : fail(`The function '${fnName}' expects a lambda or an expression using $ as its second argument`, line))
const bool = (v: Val, what: string, line?: number): boolean => (typeof v === 'boolean' ? v : fail(`${what} must be a Boolean, but it is ${desc(v)}`, line))
const cmpVals = (a: Val, b: Val): number => (typeof a === 'number' && typeof b === 'number' ? a - b : typeof a === 'string' && typeof b === 'string' ? (a < b ? -1 : a > b ? 1 : 0) : fail(`Cannot compare ${desc(a)} with ${desc(b)}`))

function builtins(): Map<string, Fn> {
  const m = new Map<string, Fn>()
  const def = (name: string, call: (a: Val[]) => Val) => m.set(name, { kind: 'fn', name, call })
  const cb = (f: Fn, ...a: Val[]) => f.call(a)
  def('map', ([a, f]) => { const x = arrOf(a, 'map'); if (!x) return null; const fn = fnArg(f, 'map'); return x.map((v, i) => cb(fn, v, i)) })
  def('filter', ([a, f]) => {
    if (typeof a === 'string') { const fn = fnArg(f, 'filter'); return [...a].filter((c, i) => bool(cb(fn, c, i), 'The condition of filter')).join('') }
    const x = arrOf(a, 'filter'); if (!x) return null; const fn = fnArg(f, 'filter'); return x.filter((v, i) => bool(cb(fn, v, i), 'The condition of filter'))
  })
  def('flatMap', ([a, f]) => { const x = arrOf(a, 'flatMap'); if (!x) return null; const fn = fnArg(f, 'flatMap'); return x.flatMap((v, i) => { const r = cb(fn, v, i); return Array.isArray(r) ? r : [r] }) })
  def('flatten', ([a]) => { const x = arrOf(a, 'flatten'); return x ? x.flatMap((v) => (Array.isArray(v) ? v : [v])) : null })
  def('reduce', ([a, f]) => {
    const x = arrOf(a, 'reduce'); if (!x) return null; const fn = fnArg(f, 'reduce')
    let acc: Val, from = 0
    if (fn.hasInit) acc = fn.init as Val
    else { if (!x.length) return null; acc = x[0]; from = 1 }
    for (let i = from; i < x.length; i++) acc = cb(fn, x[i], acc)
    return acc
  })
  def('groupBy', ([a, f]) => {
    const fn = fnArg(f, 'groupBy')
    if (a instanceof Obj) { const out = new Obj(); a.e.forEach(([k, v], i) => { const g = key(cb(fn, v, k, i)); const ex = out.e.find((e) => e[0] === g); if (ex) (ex[1] as Obj).e.push([k, v]); else out.e.push([g, new Obj([[k, v]])]) }); return out }
    const x = arrOf(a, 'groupBy'); if (!x) return null
    const out = new Obj()
    x.forEach((v, i) => { const g = key(cb(fn, v, i)); const ex = out.e.find((e) => e[0] === g); if (ex) (ex[1] as Val[]).push(v); else out.e.push([g, [v]]) })
    return out
  })
  def('distinctBy', ([a, f]) => {
    const x = arrOf(a, 'distinctBy'); if (!x) return null; const fn = fnArg(f, 'distinctBy')
    const seen: Val[] = [], out: Val[] = []
    x.forEach((v, i) => { const k = cb(fn, v, i); if (!seen.some((s) => deepEq(s, k))) { seen.push(k); out.push(v) } })
    return out
  })
  def('orderBy', ([a, f]) => {
    const x = arrOf(a, 'orderBy'); if (!x) return null; const fn = fnArg(f, 'orderBy')
    return x.map((v, i) => ({ v, k: cb(fn, v, i), i })).sort((p, q) => cmpVals(p.k, q.k) || p.i - q.i).map((p) => p.v)
  })
  def('pluck', ([a, f]) => { const o = objOf(a, 'pluck'); if (!o) return null; const fn = fnArg(f, 'pluck'); return o.e.map(([k, v], i) => cb(fn, v, k, i)) })
  def('mapObject', ([a, f]) => {
    const o = objOf(a, 'mapObject'); if (!o) return null; const fn = fnArg(f, 'mapObject')
    const out = new Obj()
    o.e.forEach(([k, v], i) => { const r = cb(fn, v, k, i); if (r instanceof Obj) out.e.push(...r.e); else if (r !== null) fail(`mapObject must return an Object, but the lambda returned ${desc(r)}`) })
    return out
  })
  def('filterObject', ([a, f]) => { const o = objOf(a, 'filterObject'); if (!o) return null; const fn = fnArg(f, 'filterObject'); return new Obj(o.e.filter(([k, v], i) => bool(cb(fn, v, k, i), 'The condition of filterObject'))) })
  def('sizeOf', ([a]) => (a === null ? 0 : Array.isArray(a) ? a.length : typeof a === 'string' ? a.length : a instanceof Obj ? a.e.length : fail(`You called the function 'sizeOf' with ${desc(a)}`)))
  const nums = (a: Val, n: string) => { const x = arrOf(a, n); return x === null ? null : x.map((v) => (typeof v === 'number' ? v : fail(`You called the function '${n}' with an array that contains ${desc(v)}, but it needs numbers`))) }
  def('sum', ([a]) => { const x = nums(a, 'sum'); return x === null ? null : num(x.reduce((s, v) => s + v, 0)) })
  def('avg', ([a]) => { const x = nums(a, 'avg'); return x === null || !x.length ? null : num(x.reduce((s, v) => s + v, 0) / x.length) })
  def('min', ([a]) => { const x = arrOf(a, 'min'); return !x || !x.length ? null : x.reduce((p, c) => (cmpVals(c, p) < 0 ? c : p)) })
  def('max', ([a]) => { const x = arrOf(a, 'max'); return !x || !x.length ? null : x.reduce((p, c) => (cmpVals(c, p) > 0 ? c : p)) })
  def('maxBy', ([a, f]) => { const x = arrOf(a, 'maxBy'); if (!x || !x.length) return null; const fn = fnArg(f, 'maxBy'); return x.reduce((p, c) => (cmpVals(cb(fn, c), cb(fn, p)) > 0 ? c : p)) })
  def('minBy', ([a, f]) => { const x = arrOf(a, 'minBy'); if (!x || !x.length) return null; const fn = fnArg(f, 'minBy'); return x.reduce((p, c) => (cmpVals(cb(fn, c), cb(fn, p)) < 0 ? c : p)) })
  const str1 = (n: string, f: (s: string) => Val) => def(n, ([a]) => (a === null ? null : typeof a === 'string' ? f(a) : fail(`You called the function '${n}' with ${desc(a)}, but it expects a String`)))
  str1('upper', (s) => s.toUpperCase()); str1('lower', (s) => s.toLowerCase()); str1('trim', (s) => s.trim())
  str1('capitalize', (s) => s.replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase()))
  def('contains', ([a, b]) => (a === null ? false : typeof a === 'string' ? (typeof b === 'string' ? a.includes(b) : fail('contains on a String needs a String')) : Array.isArray(a) ? a.some((x) => deepEq(x, b)) : fail(`You called the function 'contains' with ${desc(a)}`)))
  def('startsWith', ([a, b]) => (a === null ? false : typeof a === 'string' && typeof b === 'string' ? a.startsWith(b) : fail('startsWith needs two Strings')))
  def('endsWith', ([a, b]) => (a === null ? false : typeof a === 'string' && typeof b === 'string' ? a.endsWith(b) : fail('endsWith needs two Strings')))
  def('isEmpty', ([a]) => (a === null ? true : Array.isArray(a) ? a.length === 0 : typeof a === 'string' ? a.length === 0 : a instanceof Obj ? a.e.length === 0 : fail(`You called the function 'isEmpty' with ${desc(a)}`)))
  def('splitBy', ([a, b]) => (a === null ? null : typeof a === 'string' && typeof b === 'string' ? a.split(b) : fail('splitBy needs a String and a separator String')))
  def('joinBy', ([a, b]) => { const x = arrOf(a, 'joinBy'); return x === null ? null : typeof b === 'string' ? x.map(toStr).join(b) : fail('joinBy needs a separator String') })
  def('keysOf', ([a]) => { const o = objOf(a, 'keysOf'); return o ? o.e.map((e) => e[0]) : null })
  def('valuesOf', ([a]) => { const o = objOf(a, 'valuesOf'); return o ? o.e.map((e) => e[1]) : null })
  def('entriesOf', ([a]) => { const o = objOf(a, 'entriesOf'); return o ? o.e.map(([k, v]) => new Obj([['key', k], ['value', v]])) : null })
  def('typeOf', ([a]) => typeOf(a))
  def('uuid', () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16) })))
  def('read', ([a, mime]) => {
    if (typeof a !== 'string') return a
    const m = typeof mime === 'string' ? mime : 'application/json'
    if (/json/.test(m)) { try { return fromPlain(JSON.parse(a)) } catch (e) { return fail(`Cannot parse the text as JSON: ${(e as Error).message}`) } }
    if (/csv/.test(m)) return parseCsv(a)
    return fail(`read does not support '${m}' in this IDE. Use application/json or application/csv.`)
  })
  def('write', ([a, mime]) => {
    const m = typeof mime === 'string' ? mime : 'application/json'
    if (/json/.test(m)) return writeJson(a)
    if (/csv/.test(m)) return writeCsv(a, { sep: ',', header: true })
    if (/xml/.test(m)) return writeXml(a)
    return fail(`write does not support '${m}' in this IDE.`)
  })
  def('abs', ([a]) => (typeof a === 'number' ? Math.abs(a) : fail(`You called the function 'abs' with ${desc(a)}`)))
  def('ceil', ([a]) => (typeof a === 'number' ? Math.ceil(a) : fail(`You called the function 'ceil' with ${desc(a)}`)))
  def('floor', ([a]) => (typeof a === 'number' ? Math.floor(a) : fail(`You called the function 'floor' with ${desc(a)}`)))
  def('round', ([a]) => (typeof a === 'number' ? Math.round(a) : fail(`You called the function 'round' with ${desc(a)}`)))
  def('pow', ([a, b]) => (typeof a === 'number' && typeof b === 'number' ? num(a ** b) : fail("pow needs two Numbers")))
  def('mod', ([a, b]) => (typeof a === 'number' && typeof b === 'number' ? a % b : fail("mod needs two Numbers")))
  def('to', ([a, b]) => { if (typeof a !== 'number' || typeof b !== 'number') return fail("'to' needs two Numbers"); if (b - a > 100000) return fail("The range is too large for this IDE (more than 100000 numbers)"); const o: Val[] = []; for (let i = a; i <= b; i++) o.push(i); return o })
  def('indexOf', ([a, b]) => (Array.isArray(a) ? a.findIndex((x) => deepEq(x, b)) : typeof a === 'string' && typeof b === 'string' ? a.indexOf(b) : fail('indexOf needs an Array or a String')))
  return m
}
const BUILTINS = builtins()
const HOFS = new Set(['map', 'filter', 'flatMap', 'reduce', 'groupBy', 'distinctBy', 'orderBy', 'pluck', 'mapObject', 'filterObject', 'maxBy', 'minBy'])

class Interp {
  steps = 0
  constructor(private root: Env) {}
  lookup(env: Env, name: string, line: number): Val {
    const v = env.find(name)
    if (v !== undefined) return v
    const b = BUILTINS.get(name)
    if (b) return b
    if (name === 'payload' || name === 'vars' || name === 'attributes') fail(`Unable to resolve reference of: ${name}. In this IDE there is no incoming Mule message, so define your input in the header, for example: var payload = { ... }`, line)
    return fail(`Unable to resolve reference of: ${name}.`, line)
  }
  makeFn(name: string, params: { name: string; def?: Node }[], body: Node, env: Env): Fn {
    const fn: Fn = {
      kind: 'fn', name,
      call: (args) => { const e = new Env(env); params.forEach((p, i) => e.v.set(p.name, i < args.length ? args[i] : p.def ? this.ev(p.def, env) : null)); return this.ev(body, e) },
    }
    const second = params[1]
    if (second?.def) { fn.hasInit = true; fn.init = this.ev(second.def, env) }
    return fn
  }
  bindDefs(defs: Def[], env: Env) {
    for (const d of defs) {
      if (d.kind === 'var') env.v.set(d.name, this.ev(d.v, env))
      else env.v.set(d.name, this.makeFn(d.name, d.params, d.body, env))
    }
  }
  ev(n: Node, env: Env): Val {
    if (++this.steps > 3_000_000) fail('The script ran for too long and was stopped. Look for a function that calls itself without a stop condition, or a loop over a huge range.', n.line)
    switch (n.k) {
      case 'num': return n.v
      case 'str': return n.v
      case 'interp': return n.parts.map((q) => (typeof q === 'string' ? q : toStr(this.ev(q, env)))).join('')
      case 'bool': return n.v
      case 'null': return null
      case 'ph': { const nm = '$'.repeat(n.n); if (!env.hasName(nm)) fail(`'${nm}' can only be used inside a lambda argument such as map, filter or reduce`, n.line); return env.find(nm) as Val }
      case 'var': return this.lookup(env, n.name, n.line)
      case 'arr': return n.items.map((x) => this.ev(x, env))
      case 'obj': return this.obj(n.ents, env)
      case 'sel': return this.sel(n, env)
      case 'exists': { try { return this.ev(n.x, env) !== null } catch { return false } }
      case 'call': return this.call(n, env)
      case 'un': { const x = this.ev(n.x, env); if (n.op === '-') return typeof x === 'number' ? -x : fail(`Cannot negate ${desc(x)}`, n.line); return typeof x === 'boolean' ? !x : fail(`'not' needs a Boolean but got ${desc(x)}`, n.line) }
      case 'bin': return this.bin(n, env)
      case 'default': { const l = this.ev(n.l, env); return l === null ? this.ev(n.r, env) : l }
      case 'if': return bool(this.ev(n.c, env), 'The condition of if', n.line) ? this.ev(n.a, env) : this.ev(n.b, env)
      case 'as': return this.as(n, env)
      case 'is': return this.matchType(this.ev(n.x, env), n.type)
      case 'lam': return this.makeFn('lambda', n.params, n.body, env)
      case 'do': { const e = new Env(env); this.bindDefs(n.defs, e); return this.ev(n.body, e) }
      case 'match': return this.match(n, env)
    }
  }
  matchType(v: Val, t: string): boolean {
    if (t === 'Any') return true
    if (t === 'Number' || t === 'Integer') return typeof v === 'number' && (t === 'Number' || Number.isInteger(v))
    return typeOf(v) === t
  }
  match(n: Extract<Node, { k: 'match' }>, env: Env): Val {
    const x = this.ev(n.x, env)
    for (const c of n.cases) {
      const e = new Env(env)
      let ok = false
      const p = c.pat
      if (p.kind === 'else') ok = true
      else if (p.kind === 'lit') ok = deepEq(this.ev(p.v, env), x)
      else if (p.kind === 'type') { ok = this.matchType(x, p.type); if (ok && p.bind) e.v.set(p.bind, x) }
      else { ok = true; e.v.set(p.name, x) }
      if (ok && c.guard) ok = bool(this.ev(c.guard, e), 'The guard of a case', c.guard.line)
      if (ok) return this.ev(c.body, e)
    }
    return fail(`The match found no case for ${desc(x)}. Add an 'else' case.`, n.line)
  }
  obj(ents: ObjEnt[], env: Env): Val {
    const o = new Obj()
    for (const en of ents) {
      if (en.spread) {
        const s = this.ev(en.spread, env)
        if (s instanceof Obj) o.e.push(...s.e)
        else if (Array.isArray(s)) s.forEach((it) => { if (it instanceof Obj) o.e.push(...it.e); else fail(`Cannot spread ${desc(it)} into an object, it must be an Object or an Array of Objects`, en.spread!.line) })
        else if (s !== null) fail(`Cannot spread ${desc(s)} into an object`, en.spread.line)
        continue
      }
      const k = key(this.ev(en.key!, env))
      const attrs = en.attrs ? Object.fromEntries(en.attrs.map((a) => [a.name, this.ev(a.v, env)])) : undefined
      o.e.push([k, this.ev(en.value!, env), attrs])
    }
    return o
  }
  sel(n: Extract<Node, { k: 'sel' }>, env: Env): Val {
    const t = this.ev(n.t, env)
    if (t === null) return null
    const keyOf = (v: Val): Val => {
      if (v instanceof Obj) return v.get(n.key!)
      return fail(`Cannot select the field '${n.key}' on ${desc(v)}`, n.line)
    }
    switch (n.mode) {
      case 'key':
        if (Array.isArray(t)) return t.map((x) => (x instanceof Obj ? x.get(n.key!) : keyOf(x)))
        return keyOf(t)
      case 'multi': {
        const collect = (o: Val): Val[] => (o instanceof Obj ? o.e.filter((e) => e[0] === n.key).map((e) => e[1]) : fail(`Cannot select '*${n.key}' on ${desc(o)}`, n.line))
        const r = Array.isArray(t) ? t.flatMap(collect) : collect(t)
        return r.length ? r : null
      }
      case 'desc': {
        const out: Val[] = []
        const walk = (v: Val) => {
          if (v instanceof Obj) v.e.forEach(([k, x]) => { if (k === n.key) out.push(x); walk(x) })
          else if (Array.isArray(v)) v.forEach(walk)
        }
        walk(t)
        return out
      }
      case 'attr': {
        if (t instanceof Obj) { const ent = t.e.find((e) => e[2] && n.key! in e[2]!); return ent ? (ent[2] as Record<string, Val>)[n.key!] : null }
        return fail(`Cannot select the attribute '${n.key}' on ${desc(t)}`, n.line)
      }
      case 'idx': {
        const i = this.ev(n.idx!, env)
        if (Array.isArray(i) && i.every((x) => typeof x === 'number') && (Array.isArray(t) || typeof t === 'string')) return i.length ? t.slice(i[0] as number, (i[i.length - 1] as number) + 1) : (Array.isArray(t) ? [] : '')
        if (Array.isArray(t)) return typeof i === 'number' ? (t[i < 0 ? t.length + i : i] ?? null) : fail(`An array index must be a Number but it is ${desc(i)}`, n.line)
        if (typeof t === 'string') return typeof i === 'number' ? (t[i < 0 ? t.length + i : i] ?? null) : fail(`A string index must be a Number but it is ${desc(i)}`, n.line)
        if (t instanceof Obj) return typeof i === 'string' ? t.get(i) : typeof i === 'number' ? (t.e[i]?.[1] ?? null) : fail(`An object index must be a String or a Number but it is ${desc(i)}`, n.line)
        return fail(`Cannot index ${desc(t)}`, n.line)
      }
      case 'filter': {
        if (!Array.isArray(t)) return fail(`The [?( )] filter selector needs an Array but got ${desc(t)}`, n.line)
        const fn = this.ev(n.idx!, env) as Fn
        return t.filter((x, i) => bool(fn.call([x, i]), 'The condition of [?( )]', n.line))
      }
    }
  }
  call(n: Extract<Node, { k: 'call' }>, env: Env): Val {
    let name = n.f.k === 'var' ? n.f.name : 'function'
    const f = this.ev(n.f, env)
    if (!isFn(f)) return fail(`'${name}' is ${desc(f)}, not a function, so it cannot be called`, n.line)
    name = f.name === 'lambda' ? name : f.name
    const args = n.args.map((a, i) => (i >= 1 && HOFS.has(f.name) && a.k !== 'lam' ? this.ev(this.implicitFor(a), env) : this.ev(a, env)))
    try { return f.call(args) } catch (e) { if (e instanceof DwError && e.line === undefined) e.line = n.line; throw e }
  }
  implicitFor(a: Node): Node { return a }
  bin(n: Extract<Node, { k: 'bin' }>, env: Env): Val {
    const op = n.op
    if (op === 'and') { const l = this.ev(n.l, env); if (!bool(l, "The left side of 'and'", n.line)) return false; return bool(this.ev(n.r, env), "The right side of 'and'", n.line) }
    if (op === 'or') { const l = this.ev(n.l, env); if (bool(l, "The left side of 'or'", n.line)) return true; return bool(this.ev(n.r, env), "The right side of 'or'", n.line) }
    const l = this.ev(n.l, env), r = this.ev(n.r, env)
    const bad = () => fail(`You called the function '${op}' with these arguments: 1: ${desc(l)}, 2: ${desc(r)}, but it expects different types${op === '+' && (typeof l === 'string' || typeof r === 'string') ? ". To join text use '++', not '+'" : ''}`, n.line)
    switch (op) {
      case '==': return deepEq(l, r)
      case '!=': return !deepEq(l, r)
      case '~=': return deepEq(l, r) || (typeof l === 'string' && typeof r === 'number' && Number(l) === r) || (typeof l === 'number' && typeof r === 'string' && Number(r) === l)
      case '<': case '>': case '<=': case '>=': {
        if (l === null || r === null) return fail(`Cannot compare ${desc(l)} with ${desc(r)}. A missing value is null, use 'default' to give it a value first`, n.line)
        const c = cmpVals(l, r)
        return op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0
      }
      case '+': return typeof l === 'number' && typeof r === 'number' ? num(l + r) : bad()
      case '-': return typeof l === 'number' && typeof r === 'number' ? num(l - r) : bad()
      case '*': return typeof l === 'number' && typeof r === 'number' ? num(l * r) : bad()
      case '/': return typeof l === 'number' && typeof r === 'number' ? (r === 0 ? fail('Division by zero', n.line) : l / r) : bad()
      case '++': {
        if (l === null) return r
        if (r === null) return l
        if (typeof l === 'string' || typeof r === 'string') return toStr(l) + toStr(r)
        if (Array.isArray(l) && Array.isArray(r)) return [...l, ...r]
        if (l instanceof Obj && r instanceof Obj) { const o = new Obj(l.e.map((e) => [...e] as [string, Val, Record<string, Val>?])); r.e.forEach((e) => { const at = o.e.findIndex((x) => x[0] === e[0]); if (at >= 0) o.e[at] = e; else o.e.push(e) }); return o }
        return bad()
      }
      case '--': {
        if (Array.isArray(l) && Array.isArray(r)) return l.filter((x) => !r.some((y) => deepEq(x, y)))
        if (l instanceof Obj) { const drop = r instanceof Obj ? r.e.map((e) => e[0]) : Array.isArray(r) ? r.map(toStr) : typeof r === 'string' ? [r] : bad() as never; return new Obj(l.e.filter((e) => !drop.includes(e[0]))) }
        return bad()
      }
    }
    return fail(`Unknown operator ${op}`, n.line)
  }
  as(n: Extract<Node, { k: 'as' }>, env: Env): Val {
    const v = this.ev(n.x, env)
    if (v === null) return null
    const fmt = n.fmt ? (this.ev(n.fmt, env) as Obj).get('format') : null
    switch (n.type) {
      case 'Number': {
        if (typeof v === 'number') return v
        if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
        return fail(`Cannot coerce ${desc(v)} to Number`, n.line)
      }
      case 'String': {
        if (typeof v === 'number') return typeof fmt === 'string' ? formatNumber(v, fmt) : String(v)
        if (typeof v === 'string' || typeof v === 'boolean') return String(v)
        return fail(`Cannot coerce ${desc(v)} to String`, n.line)
      }
      case 'Boolean': {
        if (typeof v === 'boolean') return v
        if (v === 'true' || v === 'false') return v === 'true'
        return fail(`Cannot coerce ${desc(v)} to Boolean`, n.line)
      }
      case 'Array': return Array.isArray(v) ? v : fail(`Cannot coerce ${desc(v)} to Array`, n.line)
      case 'Object': return v instanceof Obj ? v : fail(`Cannot coerce ${desc(v)} to Object`, n.line)
    }
    return fail(`The type '${n.type}' is not supported in this IDE. It supports Number, String, Boolean, Array and Object.`, n.line)
  }
}

// ---------------------------------------------------------------- writers
export function parseCsv(text: string): Val {
  const rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  const src = text.replace(/\r\n?/g, '\n')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (q) { if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  const nonEmpty = rows.filter((r) => !(r.length === 1 && r[0] === ''))
  if (!nonEmpty.length) return []
  const head = nonEmpty[0]
  return nonEmpty.slice(1).map((r) => new Obj(head.map((h, i) => [h, r[i] ?? ''] as [string, Val])))
}

const jsonNum = (n: number) => String(n)
function writeJson(v: Val, ind = 0): string {
  const pad = '  '.repeat(ind + 1), end = '  '.repeat(ind)
  if (v === null) return 'null'
  if (typeof v === 'number') return jsonNum(v)
  if (typeof v === 'boolean') return String(v)
  if (typeof v === 'string') return JSON.stringify(v)
  if (isFn(v)) return fail('Cannot write a function as JSON')
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => pad + writeJson(x, ind + 1)).join(',\n')}\n${end}]` : '[]'
  return v.e.length ? `{\n${v.e.map(([k, x]) => `${pad}${JSON.stringify(k)}: ${writeJson(x, ind + 1)}`).join(',\n')}\n${end}}` : '{}'
}
function writeCsv(v: Val, opts: { sep: string; header: boolean }): string {
  const rows = Array.isArray(v) ? v : fail('CSV output needs an Array of Objects, but the result is ' + desc(v))
  const objs = rows.map((r) => (r instanceof Obj ? r : fail('CSV output needs an Array of Objects, but one element is ' + desc(r))))
  const cols: string[] = []
  objs.forEach((o) => o.e.forEach(([k]) => { if (!cols.includes(k)) cols.push(k) }))
  const q = (s: string) => (/[",\n\r]/.test(s) || s.includes(opts.sep) ? `"${s.replace(/"/g, '""')}"` : s)
  const cell = (x: Val) => (x === null ? '' : typeof x === 'string' ? q(x) : typeof x === 'number' || typeof x === 'boolean' ? String(x) : fail('A CSV cell must be a simple value, but it is ' + desc(x)))
  const lines = objs.map((o) => cols.map((c) => cell(o.get(c))).join(opts.sep))
  return (opts.header ? [cols.map(q).join(opts.sep), ...lines] : lines).join('\n') + '\n'
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function writeXml(v: Val): string {
  if (!(v instanceof Obj) || v.e.length !== 1) fail('XML output needs an Object with exactly one key, which becomes the root element. Wrap your result, for example { orders: ... }')
  const el = (k: string, x: Val, attrs: Record<string, Val> | undefined, ind: number): string => {
    const pad = '  '.repeat(ind)
    const at = attrs ? Object.entries(attrs).map(([a, av]) => ` ${a}="${esc(toStr(av))}"`).join('') : ''
    if (x === null) return `${pad}<${k}${at}/>\n`
    if (Array.isArray(x)) return fail(`This IDE cannot write an Array under '${k}' as XML. To get repeated <${k}> elements, spread them with (payload map { ${k}: $ })`)
    if (x instanceof Obj) return x.e.length ? `${pad}<${k}${at}>\n${x.e.map(([ck, cv, ca]) => el(ck, cv, ca, ind + 1)).join('')}${pad}</${k}>\n` : `${pad}<${k}${at}/>\n`
    return `${pad}<${k}${at}>${esc(toStr(x))}</${k}>\n`
  }
  const [k, x, a] = (v as Obj).e[0]
  return `<?xml version='1.0' encoding='UTF-8'?>\n${el(k, x, a, 0)}`
}

// ---------------------------------------------------------------- public API
export interface DwResult { output: string; mime: string; value: unknown }

/** Runs a DataWeave script (header, `---`, body) and returns the written output. Throws DwError (with a 1-based `line`) on any problem. */
export function runDataWeave(source: string, bindings?: Record<string, unknown>): DwResult {
  const src = source.replace(/\r/g, '')
  const m = /^---[ \t]*$/m.exec(src)
  if (!m) throw new DwError('Missing the --- line that separates the header from the body. A script looks like: %dw 2.0, then output application/json, then ---, then the expression.', 1)
  const hdrSrc = src.slice(0, m.index), bodySrc = src.slice(m.index + m[0].length)
  const bodyLine0 = hdrSrc.split('\n').length   // the --- line is bodyLine0; the body starts on the next line
  const hp = new Parser(lex(hdrSrc, 1), hdrSrc)
  const h = hp.header()
  const bp = new Parser(lex(bodySrc, bodyLine0), bodySrc)
  const body = bp.body()
  const env = new Env()
  const it = new Interp(env)
  if (bindings) for (const [k, v] of Object.entries(bindings)) env.v.set(k, fromPlain(v))
  it.bindDefs(h.defs, env)
  let out: Val
  try { out = it.ev(body, env) } catch (e) { if (e instanceof RangeError) throw new DwError('Stack overflow: a function calls itself too many times. Check that every recursive function has a base case.'); throw e }
  const mime = h.output
  const value = toPlain(out)
  if (/json/.test(mime)) return { output: writeJson(out) + '\n', mime, value }
  if (/csv/.test(mime)) return { output: writeCsv(out, { sep: /separator\s*=\s*"(.)"/.exec(h.outLine)?.[1] ?? ',', header: !/header\s*=\s*false/.test(h.outLine) }), mime, value }
  if (/xml/.test(mime)) return { output: writeXml(out), mime, value }
  if (/(text|plain)/.test(mime)) return { output: toStr(out) + '\n', mime, value }
  throw new DwError(`The output format '${mime}' is not supported in this IDE. Use application/json, application/xml or application/csv.`, 1)
}

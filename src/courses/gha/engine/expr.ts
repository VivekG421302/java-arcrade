// The small part of GitHub's expression language the lab needs.
export type Ctx = Record<string, unknown>
export interface State { ok: boolean }

const TOKEN = /\s*(&&|\|\||==|!=|!|\(|\)|'(?:[^']|'')*'|[\w.-]+)/y

export function evaluate(source: string, ctx: Ctx, state: State): unknown {
  const tokens: string[] = []
  const text = source.trim()
  for (TOKEN.lastIndex = 0; TOKEN.lastIndex < text.length; ) {
    const m = TOKEN.exec(text)
    if (!m) throw new Error(`this expression is not simulated here: ${source}`)
    tokens.push(m[1])
  }
  let i = 0
  const eat = (t: string) => tokens[i] === t && !!++i
  const or = (): unknown => { let v = and(); while (eat('||')) { const w = and(); v = v || w } return v }
  const and = (): unknown => { let v = cmp(); while (eat('&&')) { const w = cmp(); v = v && w } return v }
  const same = (a: unknown, b: unknown) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase()
  const cmp = (): unknown => { const v = atom(); return eat('==') ? same(v, atom()) : eat('!=') ? !same(v, atom()) : v }
  const atom = (): unknown => {
    if (eat('!')) return !atom()
    if (eat('(')) { const v = or(); eat(')'); return v }
    const t = tokens[i++] ?? ''
    if (t[0] === "'") return t.slice(1, -1).replace(/''/g, "'")
    if (t === 'hashFiles' && eat('(')) {
      const name = String(tokens[i++] ?? '').slice(1, -1)
      if (!eat(')')) throw new Error('only hashFiles with one file name is simulated here')
      const text = (ctx.workspace as Record<string, string> | undefined)?.[name]
      return text == null ? '' : [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16)
    }
    if (eat('(')) {
      if (!eat(')')) throw new Error(`${t}() with arguments is not simulated here`)
      if (t === 'always') return true
      if (t === 'success') return state.ok
      if (t === 'failure') return !state.ok
      if (t === 'cancelled') return false
      throw new Error(`Unrecognized function: '${t}'`)
    }
    if (t === 'true' || t === 'false') return t === 'true'
    if (/^\d+$/.test(t)) return Number(t)
    return t.split('.').reduce<unknown>((o, k) => (o as Ctx | undefined)?.[k], ctx)
  }
  const value = or()
  if (i < tokens.length) throw new Error(`this expression is not simulated here: ${source}`)
  return value
}

/** An `if:` with no status function also requires everything before it to have succeeded. */
export function allowed(cond: unknown, ctx: Ctx, state: State): boolean {
  if (cond == null) return state.ok
  const text = String(cond).replace(/^\$\{\{|\}\}$/g, '')
  const hit = !!evaluate(text, ctx, state)
  return /\b(always|success|failure|cancelled)\(\)/.test(text) ? hit : state.ok && hit
}

export const fill = (text: string, ctx: Ctx): string => text.replace(/\$\{\{(.*?)\}\}/g, (_, e) => String(evaluate(e, ctx, { ok: true }) ?? ''))

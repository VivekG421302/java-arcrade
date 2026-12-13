// In-memory SQL behind the simulated Database connector (pure TS). `:name` parameters are bound as values, never spliced into the SQL.
// Error type names follow the connector reference. Which failure maps to which type is a simplification.
export type DbValue = string | number | boolean | null
export type DbRow = Record<string, DbValue>
export interface DbTable { columns: string[]; pk: string; rows: DbRow[] }
export type DbDef = Record<string, DbTable>
/** One statement the database received: the SQL text exactly as written, and the values that were bound to its `:name` parameters. */
export interface DbStatement { sql: string; params: DbRow; /** set when the statement failed: the error type and message */ error?: string }
export class DbError extends Error {
  constructor(public type: 'DB:BAD_SQL_SYNTAX' | 'DB:QUERY_EXECUTION' | 'DB:CONNECTIVITY', message: string) { super(message) }
}
const SUPPORTED_SQL = 'SELECT, INSERT, UPDATE, DELETE with WHERE (= <> < > <= >= AND OR), ORDER BY one column, LIMIT'
const syntax = (m: string): never => { throw new DbError('DB:BAD_SQL_SYNTAX', `${m}. Supported: ${SUPPORTED_SQL}`) }
type Get = (row: DbRow) => DbValue

export class Database {
  up = true
  /** every statement received, exactly as written, with the bound values next to it */
  log: DbStatement[] = []
  constructor(public tables: DbDef = {}) {}
  /** Deep copy, so a lab check never touches the learner's data. */
  clone(): Database { const d = new Database(this.snapshot()); d.up = this.up; return d }
  /** The tables in the shape the constructor accepts, so they can be saved. */
  snapshot(): DbDef { return Object.fromEntries(Object.entries(this.tables).map(([k, t]) => [k, { columns: [...t.columns], pk: t.pk, rows: t.rows.map((r) => ({ ...r })) }])) }

  /** SELECT returns rows; the others return the affected row count */
  run(sql: string, params: DbRow = {}): DbRow[] | number {
    if (!this.up) throw new DbError('DB:CONNECTIVITY', 'Cannot connect to the database') // never arrived, so it is not logged
    const entry: DbStatement = { sql, params: { ...params } }
    this.log.push(entry)
    try { return this.exec(sql, params) } catch (e) { if (e instanceof DbError) entry.error = `${e.type}: ${e.message}`; throw e }
  }
  private exec(sql: string, params: DbRow): DbRow[] | number {
    const re = /\s+|--[^\n]*|('(?:[^']|'')*'|\d+(?:\.\d+)?|:\w+|\w+|<>|!=|<=|>=|[=<>(),*;])|(.)/g
    const t: string[] = []
    for (const m of sql.matchAll(re)) { if (m[2]) syntax(`Unexpected character ${m[2]}`); if (m[1]) t.push(m[1]) }
    if (t[t.length - 1] === ';') t.pop()
    let i = 0
    const next = () => t[i++] ?? syntax('Unexpected end of statement')
    const take = (w: string) => (t[i]?.toUpperCase() === w ? (i++, true) : false)
    const need = (w: string) => { if (!take(w)) syntax(`Expected ${w} near "${t[i] ?? 'end'}"`) }
    const list = <T>(f: () => T): T[] => { const a = [f()]; while (take(',')) a.push(f()); return a }
    let table!: DbTable
    const use = () => { const n = next(); table = this.tables[n] ?? syntax(`Table ${n} does not exist`) }
    const column = (n = next()) => (table.columns.includes(n) ? n : syntax(`Unknown column ${n}`))
    const value = (): Get => {
      const w = next()
      if (w[0] === "'") { const s = w.slice(1, -1).replace(/''/g, "'"); return () => s }
      if (/^\d/.test(w)) return () => Number(w)
      if (w[0] === ':') {
        const k = w.slice(1)
        if (!(k in params)) throw new DbError('DB:QUERY_EXECUTION', `No value for parameter ${w}`)
        return () => params[k]
      }
      if (/^null$/i.test(w)) return () => null
      if (/^(true|false)$/i.test(w)) return () => w.toLowerCase() === 'true'
      const c = column(w)
      return (r) => r[c]
    }
    const compare = (): Get => {
      if (take('(')) { const e = or(); need(')'); return e }
      const a = value(), op = next(), b = value()
      const f = ({ '=': (c: number) => c === 0, '<>': (c: number) => c !== 0, '!=': (c: number) => c !== 0, '<': (c: number) => c < 0,
        '>': (c: number) => c > 0, '<=': (c: number) => c <= 0, '>=': (c: number) => c >= 0 } as Record<string, (c: number) => boolean>)[op] ?? syntax(`Unknown operator ${op}`)
      return (r) => { const x = a(r), y = b(r); return x !== null && y !== null && f(order(x, y)) }
    }
    const and = (): Get => { let l = compare(); while (take('AND')) { const a = l, b = compare(); l = (r) => !!a(r) && !!b(r) } return l }
    const or = (): Get => { let l = and(); while (take('OR')) { const a = l, b = and(); l = (r) => !!a(r) || !!b(r) } return l }
    const where = (): Get => (take('WHERE') ? or() : () => true)
    const end = () => { if (i < t.length) syntax(`Unexpected "${t[i]}"`) }
    const unique = (rows: DbRow[]) => {
      if (new Set(rows.map((r) => r[table.pk])).size < rows.length) throw new DbError('DB:QUERY_EXECUTION', `Duplicate value for primary key ${table.pk}`)
    }

    const verb = next().toUpperCase()
    if (verb === 'SELECT') {
      const cols = take('*') ? null : list(next)
      need('FROM'); use()
      cols?.forEach((c) => column(c))
      const keep = where()
      let by = '', dir = 1
      if (take('ORDER')) { need('BY'); by = column(); if (take('DESC')) dir = -1; else take('ASC') }
      const limit = take('LIMIT') ? Number(value()({})) : Infinity
      end()
      let rows = table.rows.filter((r) => keep(r))
      if (by) rows = [...rows].sort((a, b) => dir * order(a[by], b[by]))
      return rows.slice(0, limit).map((r) => Object.fromEntries((cols ?? table.columns).map((c) => [c, r[c]])))
    }
    if (verb === 'INSERT') {
      need('INTO'); use(); need('(')
      const cols = list(() => column()); need(')'); need('VALUES'); need('(')
      const vals = list(value); need(')'); end()
      if (vals.length !== cols.length) syntax('Column count does not match value count')
      const row: DbRow = Object.fromEntries(table.columns.map((c) => [c, null]))
      cols.forEach((c, n) => { row[c] = vals[n]({}) })
      unique([...table.rows, row])
      table.rows.push(row)
      return 1
    }
    if (verb === 'UPDATE') {
      use(); need('SET')
      const sets = list(() => { const c = column(); need('='); return [c, value()] as const })
      const keep = where(); end()
      let n = 0
      const rows = table.rows.map((r) => (keep(r) ? (n++, { ...r, ...Object.fromEntries(sets.map(([c, v]) => [c, v(r)])) }) : r))
      unique(rows)
      table.rows = rows
      return n
    }
    if (verb === 'DELETE') {
      need('FROM'); use()
      const keep = where(); end()
      const before = table.rows.length
      table.rows = table.rows.filter((r) => !keep(r))
      return before - table.rows.length
    }
    return syntax(`Unsupported statement ${verb}`)
  }
}
const order = (x: DbValue, y: DbValue) => (typeof x === 'number' || typeof y === 'number' ? Number(x) - Number(y) : String(x).localeCompare(String(y)))

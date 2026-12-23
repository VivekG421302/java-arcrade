/** Which rows were inserted, updated or deleted since the tables were last drawn. Pure, so the Node verifier can check it. */
import type { Database, DbRow } from './db'

export type DbSnap = Map<string, Map<string, DbRow>>
export interface TableChanges { inserted: Set<string>; updated: Set<string>; deleted: DbRow[] }

/** What each database looked like when it was last drawn (or when its session started). */
export const drawnDb = new WeakMap<Database, DbSnap>()
export const rowKey = (row: DbRow, pk: string) => JSON.stringify(row[pk])
export const snapDb = (db: Database): DbSnap => new Map(Object.entries(db.tables).map(([n, t]) => [n, new Map(t.rows.map((r) => [rowKey(r, t.pk), { ...r }]))]))

export function diffDb(prev: DbSnap, next: DbSnap): Map<string, TableChanges> {
  const out = new Map<string, TableChanges>()
  for (const [name, rows] of next) {
    const was = prev.get(name) ?? new Map<string, DbRow>()
    const c: TableChanges = { inserted: new Set(), updated: new Set(), deleted: [] }
    for (const [k, r] of rows) { const o = was.get(k); if (!o) c.inserted.add(k); else if (JSON.stringify(o) !== JSON.stringify(r)) c.updated.add(k) }
    for (const [k, o] of was) if (!rows.has(k)) c.deleted.push(o)
    if (c.inserted.size || c.updated.size || c.deleted.length) out.set(name, c)
  }
  return out
}

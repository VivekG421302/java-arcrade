import { Play, Power, RotateCcw } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { DbError, diffDb, drawnDb, rowKey, snapDb, type Database as Db, type DbRow, type DbValue, type TableChanges } from '../engine'
import { resetDb, save, type Session } from './session'

const b = 'inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-slate-300 px-3 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10'
const field = 'min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-white/15 dark:bg-black/20'
const cell = (v: DbValue) => (v === null ? 'NULL' : String(v))
const th = 'whitespace-nowrap border-b border-slate-200 px-2 py-1 text-left text-[11px] font-semibold text-slate-500 dark:border-white/10'
const td = 'whitespace-nowrap border-b border-slate-100 px-2 py-1 font-mono text-[11.5px] dark:border-white/5'

function useRowChanges(db: Db) {
  const [changes, setChanges] = useState<Map<string, TableChanges> | null>(null)
  // rows are changed in place, so compare after every render
  useLayoutEffect(() => {
    const next = snapDb(db), c = diffDb(drawnDb.get(db) ?? next, next)
    drawnDb.set(db, next)
    if (c.size) setChanges(c)
  })
  useEffect(() => {
    if (!changes) return
    const t = window.setTimeout(() => setChanges(null), 2000)
    return () => window.clearTimeout(t)
  }, [changes])
  return changes
}

function Grid({ columns, rows, pk, changes }: { columns: string[]; rows: DbRow[]; pk?: string; changes?: TableChanges }) {
  const gone = changes?.deleted ?? []
  const fx = (r: DbRow) => (!pk ? '' : changes?.inserted.has(rowKey(r, pk)) ? 'lab-row-new' : changes?.updated.has(rowKey(r, pk)) ? 'lab-row-changed' : '')
  if (!rows.length && !gone.length) return <p className="px-1 py-1.5 text-xs text-slate-400">No rows.</p>
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border-collapse">
        <thead><tr>{columns.map((c) => <th key={c} scope="col" className={th}>{c}{c === pk ? ' (key)' : ''}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i} className={fx(r)}>{columns.map((c) => <td key={c} className={td}>{cell(r[c])}</td>)}</tr>)}
          {gone.map((r, i) => <tr key={`gone-${i}`} aria-hidden className="lab-row-gone">{columns.map((c) => <td key={c} className={`${td} line-through`}>{cell(r[c])}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  )
}

export function Database({ s, bump }: { s: Session; bump: () => void }) {
  const db = s.db
  const [sql, setSql] = useState('SELECT * FROM ' + (Object.keys(db.tables)[0] ?? 'table_name')), [out, setOut] = useState<{ ok: boolean; text: string; rows?: DbRow[] } | null>(null)
  const run = () => {
    // the console is for looking around: its statements are not added to the application's statement log
    const mark = db.log.length
    try {
      const r = db.run(sql.trim())
      setOut(Array.isArray(r) ? { ok: true, text: `${r.length} row${r.length === 1 ? '' : 's'}`, rows: r } : { ok: true, text: `${r} row${r === 1 ? '' : 's'} affected` })
    } catch (e) { setOut({ ok: false, text: e instanceof DbError ? `${e.type}: ${e.message}` : (e as Error).message }) }
    db.log.length = mark; save(s); bump()
  }
  const changes = useRowChanges(db)
  const history = [...db.log].reverse().slice(0, 12)
  const names = Object.keys(db.tables)
  return (
    <div className="space-y-2.5 p-3 text-sm">
      <p className="text-xs text-slate-500">The database behind your <code>db:config</code>. Your flow changes these tables; the log shows each statement exactly as it arrived, with the values that were bound to its <code>:parameters</code>.</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={b} aria-pressed={!db.up} onClick={() => { db.up = !db.up; bump() }}><Power size={13} aria-hidden /> {db.up ? 'Stop the database' : 'Start the database'}</button>
        <button type="button" className={b} onClick={() => { resetDb(s); setOut(null); bump() }}><RotateCcw size={13} aria-hidden /> Reset data</button>
        <span className={`rounded px-1.5 text-[11px] font-medium ${db.up ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200' : 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200'}`} role="status">{db.up ? 'running' : 'stopped: requests fail with DB:CONNECTIVITY'}</span>
      </div>
      {names.map((n) => {
        const t = db.tables[n]
        return (
          <section key={n} aria-label={`Table ${n}`} className="rounded-lg border border-slate-200 p-2.5 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-x-2"><span className="font-mono text-[12.5px] font-semibold">{n}</span><span className="text-[11px] text-slate-500">{t.rows.length} row{t.rows.length === 1 ? '' : 's'} · primary key {t.pk}</span></div>
            <Grid columns={t.columns} rows={t.rows} pk={t.pk} changes={changes?.get(n)} />
          </section>
        )
      })}
      <section aria-label="Statements received" className="rounded-lg border border-slate-200 p-2.5 dark:border-white/10">
        <div className="mb-1 text-xs font-bold text-slate-500">Statements the database received</div>
        {history.length === 0 ? <span className="text-xs text-slate-400">Nothing yet. Deploy the application and send a request.</span> : (
          <ol role="log" aria-label="Statement log" className="space-y-1.5">{history.map((h, i) => {
            const vals = Object.entries(h.params)
            return (
              <li key={`${db.log.length - i}`} className="rounded border border-slate-200 px-2 py-1.5 dark:border-white/10">
                <div className="whitespace-pre-wrap break-all font-mono text-[11.5px]">{h.sql.trim()}</div>
                <div className="mt-0.5 break-all text-[11px] text-slate-500">{vals.length ? <>values: <span className="font-mono">{vals.map(([k, v]) => `:${k} = ${JSON.stringify(v)}`).join(', ')}</span></> : 'no values bound'}</div>
                {h.error && <div className="mt-0.5 break-words text-[11.5px] font-medium text-red-600 dark:text-red-400">✗ Failed: {h.error}</div>}
              </li>
            )
          })}</ol>
        )}
      </section>
      <section aria-label="SQL console" className="rounded-lg border border-slate-200 p-2.5 dark:border-white/10">
        <div className="mb-1.5 text-xs font-bold text-slate-500">SQL console</div>
        <textarea value={sql} onChange={(e) => setSql(e.target.value)} aria-label="SQL statement" rows={2} spellCheck={false} className={field} />
        <button type="button" className={`${b} mt-1.5 bg-sky-600 text-white hover:bg-sky-700 dark:border-transparent`} onClick={run}><Play size={13} aria-hidden /> Run</button>
        {out && (
          <div className="mt-1.5" role="status">
            <div className={`text-xs ${out.ok ? 'text-slate-600 dark:text-slate-300' : 'font-medium text-red-600 dark:text-red-400'}`}>{out.ok ? '✓ ' : '✗ '}{out.text}</div>
            {out.rows && out.rows.length > 0 && <Grid columns={Object.keys(out.rows[0])} rows={out.rows} />}
          </div>
        )}
        <p className="mt-1 text-[11px] text-slate-500">Supports SELECT, INSERT, UPDATE and DELETE. Statements you run here are not added to the log above.</p>
      </section>
    </div>
  )
}

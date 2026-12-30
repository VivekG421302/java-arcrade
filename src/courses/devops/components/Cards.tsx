import { useState } from 'react'
import { AlertTriangle, ChevronDown } from 'lucide-react'
import type { ComparisonTable } from '../types'

const surface = 'rounded-xl bg-white ring-1 ring-slate-200 shadow-sm dark:bg-white/[0.04] dark:ring-white/10'
const Title = ({ table }: { table: ComparisonTable }) => (
  <div className="mb-2">
    <p className="font-semibold">{table.title}</p>
    {table.description && <p className="text-sm text-slate-500 dark:text-slate-400">{table.description}</p>}
  </div>
)

/** Analogy table as a guessing game: see the real term, guess its place in the story, tap to check. */
export function CastCards({ table }: { table: ComparisonTable }) {
  const [open, setOpen] = useState<number[]>([])
  const all = open.length === table.rows.length
  return (
    <div className="my-4">
      <div className="mb-2 flex flex-wrap items-center gap-x-3">
        <p className="font-semibold">Who's who in the story?</p>
        <p className="text-sm text-slate-500 dark:text-slate-400" role="status">Guess, then tap. {open.length}/{table.rows.length} revealed</p>
        <button type="button" onClick={() => setOpen(all ? [] : table.rows.map((_, i) => i))} className="ml-auto min-h-[44px] text-sm font-medium text-sky-600 dark:text-sky-400">{all ? 'Hide all' : 'Reveal all'}</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {table.rows.map(([term, story], i) => {
          const on = open.includes(i)
          return (
            <button key={term} type="button" aria-expanded={on} onClick={() => setOpen(on ? open.filter((x) => x !== i) : [...open, i])}
              className={`${surface} min-h-[84px] p-3 text-left transition hover:-translate-y-0.5 motion-reduce:transform-none`}>
              <span className="block font-mono text-sm font-semibold">{term}</span>
              <span className={`mt-1 block text-sm ${on ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'}`}>{on ? story : 'What is this in the story?'}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Pain points as incidents: the symptom first, the diagnosis on demand. Columns: id, pain, root cause, verdict. */
export function IncidentCards({ table }: { table: ComparisonTable }) {
  return (
    <div className="my-4 space-y-2">
      <Title table={table} />
      {table.rows.map(([id, pain, cause, why]) => (
        <details key={id} className={`${surface} group border-l-4 border-rose-400`}>
          <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 p-3">
            <span className="shrink-0 rounded-md bg-rose-100 px-2 py-0.5 font-mono text-xs font-semibold text-rose-800 dark:bg-rose-400/15 dark:text-rose-300">{id}</span>
            <span className="flex-1">{pain}</span>
            <ChevronDown size={18} aria-hidden className="shrink-0 transition group-open:rotate-180" />
          </summary>
          <dl className="space-y-2 px-3 pb-3 text-sm">
            <div><dt className="font-semibold">{table.columns[2]}</dt><dd>{cause}</dd></div>
            <div><dt className="font-semibold">{table.columns[3]}</dt><dd>{why}</dd></div>
          </dl>
        </details>
      ))}
    </div>
  )
}

/** Cheat sheet rows as cards. Columns: item, what it is, (where you see it), trap. */
export function CheatCards({ table }: { table: ComparisonTable }) {
  return (
    <div className="my-4">
      <Title table={table} />
      <div className="grid gap-2 sm:grid-cols-2">
        {table.rows.map((r) => (
          <div key={r[0]} className={`${surface} flex flex-col gap-2 p-3 text-sm`}>
            <p className="break-words font-mono font-semibold text-sky-700 dark:text-sky-300">{r[0]}</p>
            <p>{r[1]}</p>
            {r.length > 3 && <p className="break-words rounded-md bg-slate-900 px-2 py-1.5 font-mono text-xs text-slate-100">{r[2]}</p>}
            <p className="mt-auto flex gap-1.5 text-amber-800 dark:text-amber-300"><AlertTriangle size={15} aria-label="Trap" className="mt-0.5 shrink-0" /><span>{r[r.length - 1]}</span></p>
          </div>
        ))}
      </div>
    </div>
  )
}

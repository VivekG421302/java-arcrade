import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Snap, Step } from '../engine/runtime'

const pretty = (v: unknown) => (v === undefined || v === null ? 'null' : JSON.stringify(v, null, 2))
const THREAD: Record<string, string> = { cpuLight: 'CPU light', cpuIntensive: 'CPU intensive', io: 'blocking I/O', async: 'async' }

function Block({ name, before, after }: { name: keyof Snap; before: unknown; after: unknown }) {
  const changed = pretty(before) !== pretty(after)
  return (
    <div className={`rounded-lg border p-2 ${changed ? 'border-amber-500/60 bg-amber-500/[0.06]' : 'border-slate-200 dark:border-white/10'}`}>
      <div className="mb-1 flex items-center gap-2 text-[11px] font-bold text-slate-500">{name}{changed ? <span className="rounded bg-amber-500/20 px-1.5 text-amber-700 dark:text-amber-300">changed</span> : <span className="font-normal">unchanged</span>}</div>
      {changed ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <div><div className="mb-0.5 text-[10px] text-slate-400">before</div><pre className="max-h-44 overflow-auto rounded bg-slate-100 p-1.5 font-mono text-[11.5px] dark:bg-black/30">{pretty(before)}</pre></div>
          <div><div className="mb-0.5 text-[10px] text-slate-400">after</div><pre className="max-h-44 overflow-auto rounded bg-slate-100 p-1.5 font-mono text-[11.5px] dark:bg-black/30">{pretty(after)}</pre></div>
        </div>
      ) : <pre className="max-h-28 overflow-auto rounded bg-slate-100 p-1.5 font-mono text-[11.5px] dark:bg-black/30">{pretty(after)}</pre>}
    </div>
  )
}

/** Step-by-step view of one request: pick a processor to see the event (payload, variables, attributes) before and after it ran. */
export default function Trace({ steps, sel, onSel, ms }: { steps: Step[] | null; sel: number; onSel: (i: number) => void; ms?: number }) {
  if (!steps || !steps.length) return <p className="p-4 text-sm text-slate-500">Send a request (or poll a file) and every processor that runs will be listed here, with the event before and after it.</p>
  const s = steps[Math.min(sel, steps.length - 1)]
  const go = (d: number) => onSel(Math.max(0, Math.min(steps.length - 1, sel + d)))
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-1.5 text-xs text-slate-500 dark:border-white/10">
        <button type="button" onClick={() => go(-1)} disabled={sel <= 0} aria-label="Previous step" data-tip="Previous step" className="grid h-11 w-11 place-items-center rounded-md hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-white/10"><ChevronLeft size={16} aria-hidden /></button>
        <span>Step {sel + 1} of {steps.length}{ms !== undefined ? ` · ${ms} ms simulated` : ''}</span>
        <button type="button" onClick={() => go(1)} disabled={sel >= steps.length - 1} aria-label="Next step" data-tip="Next step" data-tip-end="" className="grid h-11 w-11 place-items-center rounded-md hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-white/10"><ChevronRight size={16} aria-hidden /></button>
      </div>
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(120px,38%)_1fr] lg:grid-rows-[minmax(120px,40%)_1fr]">
        <ol className="overflow-auto border-b border-slate-200 py-1 dark:border-white/10" aria-label="Processors that ran">
          {steps.map((x, i) => (
            <li key={x.id}>
              <button type="button" onClick={() => onSel(i)} aria-current={i === sel ? 'step' : undefined} style={{ paddingLeft: 10 + x.depth * 14 }}
                className={`flex min-h-[44px] w-full items-center gap-2 py-1 pr-2 text-left text-[12.5px] ${i === sel ? 'bg-sky-500/15' : 'hover:bg-slate-100 dark:hover:bg-white/5'}`}>
                <span className={`h-2 w-2 shrink-0 rounded-full ${x.status === 'error' ? 'bg-red-500' : 'bg-emerald-500'}`} aria-label={x.status === 'error' ? 'failed' : 'ok'} />
                <span className="min-w-0 flex-1 truncate">{x.label}</span>
                {x.note && <span className="hidden truncate text-[11px] text-slate-400 sm:inline">{x.note}</span>}
                <span className="shrink-0 rounded bg-slate-200 px-1.5 text-[10px] text-slate-600 dark:bg-white/10 dark:text-slate-300">{THREAD[x.thread] ?? x.thread}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="space-y-2 overflow-auto p-3">
          <div className="text-sm font-semibold">{s.label}{s.note && <span className="ml-2 text-xs font-normal text-slate-500">{s.note}</span>}</div>
          {s.error && <div role="alert" className="rounded-lg border border-red-500/50 bg-red-500/10 p-2 text-xs text-red-700 dark:text-red-300"><b>{s.error.type}</b><br />{s.error.description}</div>}
          <Block name="payload" before={s.before.payload} after={s.after.payload} />
          <Block name="vars" before={s.before.vars} after={s.after.vars} />
          <Block name="attributes" before={s.before.attributes} after={s.after.attributes} />
        </div>
      </div>
    </div>
  )
}

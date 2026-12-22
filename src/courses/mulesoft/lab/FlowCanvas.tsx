import { Pause, Play, SkipForward } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { stillRunning } from '../engine/replay-timing'
import type { App, Step } from '../engine/runtime'
import type { XNode } from '../engine/xml'
import { useReplay } from './replay'

const CONTAINERS = new Set(['choice', 'when', 'otherwise', 'foreach', 'scatter-gather', 'first-successful', 'route', 'try', 'async', 'until-successful', 'error-handler', 'on-error-continue', 'on-error-propagate', 'ee:transform', 'batch:job', 'batch:process-records', 'batch:step', 'batch:aggregator', 'batch:on-complete'])
const SHOWN = new Set(['flow-ref', 'set-payload', 'set-variable', 'remove-variable', 'logger', 'ee:transform', 'choice', 'when', 'otherwise', 'foreach', 'scatter-gather', 'first-successful', 'route', 'try', 'async',
  'until-successful', 'error-handler', 'on-error-continue', 'on-error-propagate', 'raise-error', 'http:request', 'http:listener', 'file:listener', 'file:read', 'file:write', 'file:move', 'file:delete', 'os:store', 'os:retrieve', 'os:contains', 'os:remove',
  'db:select', 'db:insert', 'db:update', 'db:delete', 'db:bulk-insert', 'db:bulk-update', 'db:bulk-delete',
  'batch:job', 'batch:process-records', 'batch:step', 'batch:aggregator', 'batch:on-complete', 'apikit:router'])
const COLOR: Record<string, string> = {
  'http:listener': 'border-emerald-500', 'file:listener': 'border-emerald-500', 'http:request': 'border-sky-500', choice: 'border-violet-500', when: 'border-violet-400', otherwise: 'border-violet-400', 'raise-error': 'border-red-500',
  'on-error-continue': 'border-amber-500', 'on-error-propagate': 'border-amber-500', 'error-handler': 'border-amber-500', try: 'border-amber-500', 'ee:transform': 'border-fuchsia-500',
  'db:select': 'border-teal-500', 'db:insert': 'border-teal-500', 'db:update': 'border-teal-500', 'db:delete': 'border-teal-500', 'db:bulk-insert': 'border-teal-500', 'db:bulk-update': 'border-teal-500', 'db:bulk-delete': 'border-teal-500',
  'apikit:router': 'border-indigo-500', 'batch:job': 'border-orange-500', 'batch:process-records': 'border-orange-400', 'batch:step': 'border-orange-400', 'batch:aggregator': 'border-orange-300', 'batch:on-complete': 'border-orange-400',
}
const short = (s: string, n = 44) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
export function describe(n: XNode): string {
  const a = n.attrs
  switch (n.name) {
    case 'flow-ref': return `Flow Reference → ${a.name}`
    case 'set-payload': return `Set Payload  ${short(a.value ?? n.text.trim())}`
    case 'set-variable': return `Set Variable  ${a.variableName}`
    case 'remove-variable': return `Remove Variable  ${a.variableName}`
    case 'logger': return `Logger  ${short(a.message ?? '')}`
    case 'ee:transform': return a['doc:name'] ?? 'Transform Message'
    case 'when': return `when  ${short(a.expression ?? '')}`
    case 'otherwise': return 'otherwise'
    case 'raise-error': return `Raise error  ${a.type}`
    case 'http:request': return `Request  ${(a.method ?? 'GET').toUpperCase()} ${a.path ?? a.url ?? ''}`
    case 'http:listener': return `Listener  ${a.path}`
    case 'file:listener': return `File listener  ${a.directory}`
    case 'on-error-continue': case 'on-error-propagate': return `${n.name}  ${a.type ?? 'ANY'}`
    case 'route': return 'route'
    case 'apikit:router': return `APIkit Router  ${a['config-ref'] ?? ''}`
    case 'batch:job': return `Batch Job  ${a.jobName ?? a.name ?? ''}${a.maxFailedRecords !== undefined ? `  (max failed ${a.maxFailedRecords})` : ''}`
    case 'batch:process-records': return 'Process records'
    case 'batch:step': return `Batch Step  ${a.name ?? ''}${a.acceptPolicy ? `  ${a.acceptPolicy}` : ''}${a.acceptExpression ? '  + filter' : ''}`
    case 'batch:aggregator': return `Batch Aggregator  ${a.streaming === 'true' ? 'streaming' : a.size ? `size ${a.size}` : ''}`
    case 'batch:on-complete': return 'On Complete'
    case 'db:select': case 'db:insert': case 'db:update': case 'db:delete': case 'db:bulk-insert': case 'db:bulk-update': case 'db:bulk-delete': return `${a['doc:name'] ?? n.name.replace('db:', 'Database ')}  ${short((n.children.find((x) => x.name === 'db:sql')?.text ?? '').replace(/\s+/g, ' ').trim(), 36)}`
    default: return a['doc:name'] ?? n.name
  }
}

// extra trace entries that reuse a node's path; they are not another run of that node
const EXTRA = new Set(['foreach-item', 'attempt', 'async-run', 'batch-instance', 'api-manager:policies', 'anypoint-mq:ack', 'anypoint-mq:nack'])
type Seen = { status: Step['status'] | 'running'; times: number; error?: string }
type Active = { path: string; ms: number; dwell: number; run: number; playing: boolean; error: boolean } | null

function Node({ n, seen, active, sel, onPick }: { n: XNode; seen: Map<string, Seen>; active: Active; sel: string | null; onPick: (n: XNode) => void }) {
  const v = n.path ? seen.get(n.path) : undefined
  const st = v?.status
  const now = active && n.path === active.path ? active : null
  const kids = CONTAINERS.has(n.name) && n.name !== 'ee:transform' ? n.children.filter((c) => SHOWN.has(c.name)) : []
  const ring = st === 'error' ? 'bg-red-500/10 ring-1 ring-red-500/50' : st === 'ok' ? 'bg-emerald-500/10 ring-1 ring-emerald-500/40' : st === 'running' ? 'bg-sky-500/10 ring-1 ring-sky-500/50' : 'bg-white dark:bg-white/[0.04]'
  return (
    <div className="relative">
      <button type="button" data-path={n.path} onClick={() => onPick(n)} aria-label={`Show ${describe(n)} in the editor`} aria-current={sel === n.path ? 'true' : undefined}
        className={`relative block min-h-[44px] w-full scroll-mb-3 overflow-hidden rounded-md border-l-4 px-2.5 py-1.5 text-left text-[12.5px] shadow-sm [overflow-wrap:anywhere] hover:brightness-110 ${COLOR[n.name] ?? 'border-slate-400'} ${ring} ${sel === n.path ? 'outline outline-2 outline-sky-500' : ''} ${now ? (now.error ? 'lab-active lab-fail' : 'lab-active') : ''}`}>
        <span className="font-medium text-slate-800 dark:text-slate-100">{describe(n)}</span>
        {st && <span className={`ml-2 text-[10px] font-semibold ${st === 'error' ? 'text-red-600 dark:text-red-400' : st === 'running' || now ? 'text-sky-700 dark:text-sky-300' : 'text-emerald-600 dark:text-emerald-400'}`}>
          {st === 'error' ? `failed${v?.error ? ` · ${v.error}` : ''}${now?.playing ? `, ${now.ms} ms` : ''}` : now?.playing ? `running, ${now.ms} ms` : st === 'running' || now ? 'running' : 'ran'}{v && v.times > 1 ? ` ×${v.times}` : ''}
        </span>}
        {now?.playing && <span key={now.run} aria-hidden className={`lab-wait absolute bottom-0 left-0 h-[3px] w-full ${now.error ? 'bg-red-500' : 'bg-sky-500'}`} style={{ animationDuration: `${now.dwell}ms` }} />}
      </button>
      {kids.length > 0 && <div className="ml-3 mt-1 space-y-1 border-l border-dashed border-slate-300 pl-3 dark:border-white/15">{kids.map((c, i) => <Node key={i} n={c} seen={seen} active={active} sel={sel} onPick={onPick} />)}</div>}
    </div>
  )
}

/** The dot that travels to the step being replayed. It is measured against the canvas, so it needs no layout of its own. */
function Token({ root, path, error, deps }: { root: React.RefObject<HTMLDivElement | null>; path: string; error: boolean; deps: number }) {
  const [pos, setPos] = useState<{ x: number; y: number; glide: boolean } | null>(null)
  const place = useCallback(() => {
    const r = root.current, el = path ? r?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`) : null
    if (!r || !el) return   // a step the canvas does not draw: the dot waits where it was
    const a = r.getBoundingClientRect(), b = el.getBoundingClientRect()
    setPos((p) => ({ x: b.left - a.left - 5, y: b.top - a.top + b.height / 2 - 6, glide: !!p }))
  }, [root, path])
  useLayoutEffect(place, [place, deps])
  useEffect(() => {
    if (!root.current || typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(place); o.observe(root.current); return () => o.disconnect()
  }, [root, place])
  if (!pos) return null
  return <span aria-hidden data-testid="lab-token" className={`lab-token pointer-events-none absolute left-0 top-0 z-[5] h-3 w-3 rounded-full ring-2 ring-white dark:ring-slate-900 ${error ? 'bg-red-500' : 'bg-sky-500'}`} style={{ transform: `translate(${pos.x}px, ${pos.y}px)`, transition: pos.glide ? undefined : 'none' }} />
}

/** The flows drawn from the learner's XML, in the style of Anypoint Studio. The last request is replayed step by step, then stays lit. */
export default function FlowCanvas({ app, steps, sel, onPick, problems }: { app: App | null; steps: Step[] | null; sel: string | null; onPick: (file: string, line: number, path?: string) => void; problems: number }) {
  const rp = useReplay(steps)
  const root = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null)
  const step = steps && rp.idx !== null ? steps[rp.idx] : null
  const activePath = step?.path ?? ''
  const shownSel = rp.idx === null ? sel : null   // the Trace selection outline would read as a second running step
  useEffect(() => {
    if (!activePath) return
    const el = root.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(activePath)}"]`)
    if (!el) return
    el.style.scrollMarginTop = `${(bar.current?.offsetHeight ?? 0) + 8}px`
    el.scrollIntoView({ block: 'nearest', behavior: rp.reduced ? 'auto' : 'smooth' })
  }, [activePath, rp.idx, rp.reduced])

  if (!app) return <p className="p-4 text-sm text-slate-500">{problems ? 'Fix the problems in the editor and the flows will appear here.' : 'No flows yet.'}</p>
  const seen = new Map<string, Seen>()
  steps?.forEach((s, i) => {
    if (!s.path || (rp.idx !== null && i > rp.idx)) return
    const running = rp.idx !== null && stillRunning(steps, i, rp.idx)
    const was = seen.get(s.path), status = was?.status === 'error' ? 'error' : running ? 'running' : s.status
    seen.set(s.path, { status, times: (was?.times ?? 0) + (EXTRA.has(s.kind) ? 0 : 1), error: status === 'error' ? (was?.error ?? s.error?.type) : undefined })
  })
  const active: Active = step ? { path: step.path, ms: Math.max(1, rp.own), dwell: rp.dwell, run: rp.run, playing: rp.playing, error: step.status === 'error' } : null
  const b = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-md border border-slate-300 px-2.5 text-xs font-semibold disabled:opacity-40 dark:border-white/20'
  const status = rp.playing ? `Playing step ${rp.idx! + 1} of ${steps!.length}` : rp.paused ? `Paused at step ${rp.idx! + 1} of ${steps!.length}` : `Showing the whole run, ${steps?.length ?? 0} steps`
  return (
    <div>
      {!!steps?.length && (
        <div ref={bar} role="group" aria-label="Replay controls" className="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-3 py-1.5 dark:border-white/10 dark:bg-[var(--app-bg,#0f1115)]">
          <button type="button" onClick={rp.toggle} className={`${b} bg-sky-600 !border-sky-600 text-white`}>{rp.playing ? <><Pause size={14} aria-hidden /> Pause</> : <><Play size={14} aria-hidden /> {rp.paused ? 'Resume' : 'Replay'}</>}</button>
          <button type="button" onClick={rp.skip} disabled={rp.idx === null} className={b}><SkipForward size={14} aria-hidden /> Skip</button>
          <div role="group" aria-label="Replay speed" className="flex gap-1">
            {[0.5, 1, 2].map((v) => <button key={v} type="button" onClick={() => rp.setSpeed(v)} aria-pressed={rp.speed === v} className={`${b} ${rp.speed === v ? 'bg-sky-500/20 !border-sky-500' : ''}`}>{v}x</button>)}
          </div>
          <label className="inline-flex min-h-[44px] items-center gap-1.5 text-xs"><input type="checkbox" checked={rp.auto} onChange={(e) => rp.setAuto(e.target.checked)} className="h-5 w-5" /> Auto-play</label>
          <span role="status" aria-live={rp.playing ? 'off' : 'polite'} className="text-xs text-slate-500">{status}</span>
        </div>
      )}
      <div ref={root} className="relative space-y-4 p-3">
        <p className="text-xs text-slate-500">After a request the run is replayed step by step: a blue step is running, green ran, red failed, grey did not run. A slow step stays lit longer. Click a step to jump to its code.</p>
        {[...app.flows.values()].map((f) => (
          <section key={f.name} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-white/10 dark:bg-white/[0.03]" aria-label={`Flow ${f.name}`}>
            <h3 className="mb-2 flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-500 [overflow-wrap:anywhere]"><span>{f.kind === 'sub-flow' ? 'Sub-flow' : 'Flow'}</span><span className="text-slate-800 dark:text-slate-100">{f.name}</span></h3>
            <div className="space-y-1">
              {f.source && <Node n={f.source} seen={seen} active={active} sel={shownSel} onPick={(n) => onPick(f.file, n.line, n.path)} />}
              {f.procs.map((p, i) => SHOWN.has(p.name) ? <Node key={i} n={p} seen={seen} active={active} sel={shownSel} onPick={(n) => onPick(f.file, n.line, n.path)} /> : null)}
              {f.handler && <Node n={f.handler} seen={seen} active={active} sel={shownSel} onPick={(n) => onPick(f.file, n.line, n.path)} />}
            </div>
          </section>
        ))}
        {rp.idx !== null && <Token root={root} path={activePath} error={!!active?.error} deps={rp.run} />}
      </div>
    </div>
  )
}

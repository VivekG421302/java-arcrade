import type { App, Step } from '../engine/runtime'
import type { XNode } from '../engine/xml'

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

function Node({ n, seen, sel, onPick }: { n: XNode; seen: Map<string, Step['status']>; sel: string | null; onPick: (n: XNode) => void }) {
  const st = n.path ? seen.get(n.path) : undefined
  const kids = CONTAINERS.has(n.name) && n.name !== 'ee:transform' ? n.children.filter((c) => SHOWN.has(c.name)) : []
  const ring = st === 'error' ? 'bg-red-500/10 ring-1 ring-red-500/50' : st === 'ok' ? 'bg-emerald-500/10 ring-1 ring-emerald-500/40' : 'bg-white dark:bg-white/[0.04]'
  return (
    <div className="relative">
      <button type="button" onClick={() => onPick(n)} aria-label={`Show ${describe(n)} in the editor`} aria-current={sel === n.path ? 'true' : undefined}
        className={`block min-h-[44px] w-full rounded-md border-l-4 px-2.5 py-1.5 text-left text-[12.5px] shadow-sm hover:brightness-110 ${COLOR[n.name] ?? 'border-slate-400'} ${ring} ${sel === n.path ? 'outline outline-2 outline-sky-500' : ''}`}>
        <span className="font-medium text-slate-800 dark:text-slate-100">{describe(n)}</span>
        {st && <span className={`ml-2 text-[10px] font-semibold ${st === 'error' ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'}`}>{st === 'error' ? 'failed' : 'ran'}</span>}
      </button>
      {kids.length > 0 && <div className="ml-3 mt-1 space-y-1 border-l border-dashed border-slate-300 pl-3 dark:border-white/15">{kids.map((c, i) => <Node key={i} n={c} seen={seen} sel={sel} onPick={onPick} />)}</div>}
    </div>
  )
}

/** The flows drawn from the learner's XML, in the style of Anypoint Studio. Steps that ran in the last request are lit up. */
export default function FlowCanvas({ app, steps, sel, onPick, problems }: { app: App | null; steps: Step[] | null; sel: string | null; onPick: (file: string, line: number, path?: string) => void; problems: number }) {
  if (!app) return <p className="p-4 text-sm text-slate-500">{problems ? 'Fix the problems in the editor and the flows will appear here.' : 'No flows yet.'}</p>
  const seen = new Map<string, Step['status']>()
  steps?.forEach((s) => { if (s.path && seen.get(s.path) !== 'error') seen.set(s.path, s.status) })
  return (
    <div className="space-y-4 p-3">
      <p className="text-xs text-slate-500">Green steps ran in the last request, red failed, grey did not run. Click a step to jump to its code.</p>
      {[...app.flows.values()].map((f) => (
        <section key={f.name} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-white/10 dark:bg-white/[0.03]" aria-label={`Flow ${f.name}`}>
          <h3 className="mb-2 flex items-center gap-2 text-[11px] font-bold text-slate-500"><span>{f.kind === 'sub-flow' ? 'Sub-flow' : 'Flow'}</span><span className="text-slate-800 dark:text-slate-100">{f.name}</span></h3>
          <div className="space-y-1">
            {f.source && <Node n={f.source} seen={seen} sel={sel} onPick={(n) => onPick(f.file, n.line, n.path)} />}
            {f.procs.map((p, i) => SHOWN.has(p.name) ? <Node key={i} n={p} seen={seen} sel={sel} onPick={(n) => onPick(f.file, n.line, n.path)} /> : null)}
            {f.handler && <Node n={f.handler} seen={seen} sel={sel} onPick={(n) => onPick(f.file, n.line, n.path)} />}
          </div>
        </section>
      ))}
    </div>
  )
}

import { Clock, Send } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { diffQueues, emptySnap } from '../engine'
import type { Broker, MqMsg, MqQueue, MqRun, QueueChanges, QueueFx, QueueSnap } from '../engine'
import type { Session } from './session'

const b = 'inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-slate-300 px-3 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10'
const field = 'min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-white/15 dark:bg-black/20'
const short = (s: string, n = 56) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const secs = (ms: number) => (ms >= 60_000 ? `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s` : `${Math.round(ms / 1000)} s`)

/** What was on screen last time, per broker: it survives leaving the tab, so the next visit animates what happened meanwhile. */
const drawn = new WeakMap<Broker, QueueSnap>()

function useQueueChanges(br: Broker, runs: MqRun[]) {
  const [changes, setChanges] = useState<QueueChanges | null>(null)
  const last = useRef<Broker | null>(null)
  // the broker mutates its queues in place, so compare after every render
  useLayoutEffect(() => {
    const { next, changes: c } = diffQueues(drawn.get(br) ?? emptySnap(), [...br.queues.values()], runs)
    drawn.set(br, next)
    if (c.fx.size || c.gone.length) setChanges(c)
    else if (last.current !== br) setChanges(null)
    last.current = br
  })
  useEffect(() => {
    if (!changes) return
    const t = window.setTimeout(() => setChanges(null), 2000)
    return () => window.clearTimeout(t)
  }, [changes])
  return changes
}

const FX: Record<QueueFx, string> = { enter: 'lab-msg-in', dlq: 'lab-msg-dlq', change: 'lab-msg-flash' }

function Msg({ m, q, now, fx }: { m: MqMsg; q: MqQueue; now: number; fx?: QueueFx }) {
  const inflight = m.state === 'inflight'
  return (
    <li className={`rounded border border-slate-200 px-2 py-1.5 dark:border-white/10 ${fx ? FX[fx] : ''}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-mono text-[11.5px] font-semibold">{m.id}</span>
        <span className={`rounded px-1.5 text-[11px] font-medium ${inflight ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200' : 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200'}`}>{inflight ? 'in flight' : 'in queue'}</span>
        {q.type === 'fifo' && <span className="text-[11px] text-slate-500">group {m.group}</span>}
        <span className="text-[11px] text-slate-500">delivered {m.deliveries}×</span>
      </div>
      <div className="mt-0.5 break-all font-mono text-[11.5px] text-slate-600 dark:text-slate-300">{short(m.body)}</div>
      {inflight && <div className="mt-0.5 text-[11px] text-slate-500">ackToken {m.token} · returns to the queue in {secs(Math.max(0, (m.until ?? now) - now))} unless acknowledged</div>}
    </li>
  )
}

export function Queues({ s, bump, open }: { s: Session; bump: () => void; open: () => void }) {
  const br = s.rt.broker
  const qs = [...br.queues.values()]
  const [dest, setDest] = useState(qs[0]?.name ?? ''), [body, setBody] = useState('{"customerId": "C-1001", "total": 25}'), [group, setGroup] = useState('A'), [msg, setMsg] = useState('')
  const target = br.queues.get(dest)
  const send = () => {
    let ct = 'text/plain'; try { JSON.parse(body); ct = 'application/json' } catch { /* plain text */ }
    try { const id = br.publish(dest, body, ct, {}, target?.type === 'fifo' ? group : undefined); setMsg(`Published ${id} to ${dest}.`) } catch (e) { setMsg((e as Error).message) }
    s.rt.pump(); bump()
  }
  const wait = (ms: number) => { s.rt.advance(ms); bump() }
  const changes = useQueueChanges(br, s.rt.mqLog)
  const history = [...s.rt.mqLog].reverse().slice(0, 10)
  const show = (r: MqRun) => { s.last = { kind: 'mq', label: `${r.queue} ${r.messageId}`, res: r }; bump(); open() }
  if (!qs.length) return <p className="p-3 text-xs text-slate-500">This lab has no Anypoint MQ queues.</p>
  return (
    <div className="space-y-2.5 p-3 text-sm">
      <p className="text-xs text-slate-500">Anypoint MQ holds your messages. Watch them move between <b>in queue</b>, <b>in flight</b> and the dead-letter queue after every request.</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={b} onClick={() => { s.rt.pump(); bump() }}>Deliver now</button>
        <button type="button" className={b} onClick={() => wait(10_000)}><Clock size={13} aria-hidden /> Wait 10 s</button>
        <button type="button" className={b} onClick={() => wait(120_000)}><Clock size={13} aria-hidden /> Wait 2 min</button>
        <span className="text-[11px] text-slate-500">Broker clock +{secs(br.now)}</span>
      </div>
      {qs.map((q) => {
        const n = br.count(q.name), isDlq = qs.some((x) => x.dlq === q.name)
        const left = changes?.gone.filter((g) => g.queue === q.name).slice(-3) ?? []
        return (
          <section key={q.name} aria-label={q.name} className="rounded-lg border border-slate-200 p-2.5 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold">{q.name}</span>
              <span className="rounded bg-slate-200 px-1.5 text-[11px] font-medium dark:bg-white/10">{isDlq ? 'dead-letter queue' : q.type === 'fifo' ? 'FIFO queue' : 'standard queue'}</span>
              <span className="text-[11px] text-slate-500">{n.ready} in queue · {n.inflight} in flight</span>
            </div>
            {q.dlq && <div className="text-[11px] text-slate-500">Dead-letter queue {q.dlq}{q.maxDeliveries ? `, a message moves there after ${q.maxDeliveries} deliveries without an ack` : ''} · acknowledgement timeout {secs(q.ackTimeoutMs)}</div>}
            {!q.dlq && !isDlq && <div className="text-[11px] text-slate-500">No dead-letter queue · acknowledgement timeout {secs(q.ackTimeoutMs)}</div>}
            <ul className="mt-1.5 space-y-1">{q.msgs.length === 0 ? <li className="text-xs text-slate-400">Empty.</li> : q.msgs.map((m) => <Msg key={m.id} m={m} q={q} now={br.now} fx={changes?.fx.get(m.id)} />)}
              {left.map((g) => <li key={`gone-${g.id}`} aria-hidden className="lab-msg-out overflow-hidden rounded border border-dashed border-emerald-500/60 px-2 py-1.5 text-[11.5px] text-emerald-700 [overflow-wrap:anywhere] dark:text-emerald-300"><span className="font-mono">{g.id}</span> left the queue</li>)}
            </ul>
          </section>
        )
      })}
      <section className="rounded-lg border border-slate-200 p-2.5 dark:border-white/10" aria-label="Publish a test message">
        <div className="mb-1.5 text-xs font-bold text-slate-500">Publish a test message</div>
        <div className="flex flex-wrap gap-1.5">
          <select value={dest} onChange={(e) => setDest(e.target.value)} aria-label="Queue" className={`${field} w-auto min-w-[8rem] flex-1`}>{qs.map((q) => <option key={q.name}>{q.name}</option>)}</select>
          {target?.type === 'fifo' && <input value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Message group id" placeholder="message group" className={`${field} w-28`} />}
        </div>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} aria-label="Message body" rows={2} className={`${field} mt-1.5`} />
        <button type="button" className={`${b} mt-1.5 bg-sky-600 text-white hover:bg-sky-700 dark:border-transparent`} onClick={send}><Send size={13} aria-hidden /> Publish</button>
        {msg && <div className="mt-1 text-[11px] text-slate-500" role="status">{msg}</div>}
      </section>
      <section className="rounded-lg border border-slate-200 p-2.5 dark:border-white/10" aria-label="Deliveries">
        <div className="mb-1 text-xs font-bold text-slate-500">Deliveries to your subscribers</div>
        {history.length === 0 ? <span className="text-xs text-slate-400">Nothing delivered yet. Deploy the application, then publish a message.</span> : (
          <ul className="space-y-1">{history.map((r, i) => (
            <li key={`${r.messageId}-${r.delivery}-${i}`}><button type="button" onClick={() => show(r)} className="flex min-h-[44px] w-full items-center gap-2 rounded px-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-white/5">
              <span className={r.ok ? 'text-emerald-600' : 'text-red-500'} aria-hidden>{r.ok ? '✓' : '✗'}</span>
              <span className="min-w-0 flex-1"><span className="font-mono">{r.messageId}</span> delivery {r.delivery} from {r.queue}<span className="block text-[11px] text-slate-500">{r.outcome}</span></span>
            </button></li>
          ))}</ul>
        )}
      </section>
    </div>
  )
}

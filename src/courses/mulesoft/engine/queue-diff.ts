/** What happened to the queue messages since the Queues tab was last drawn. Pure, so the Node verifier can check it. */
import type { MqQueue } from './mq'
import type { MqRun } from './runtime'

export type QueueFx = 'enter' | 'dlq' | 'change'
export interface QueueSnap { msgs: Map<string, { queue: string; state: string; deliveries: number }>; runs: WeakSet<MqRun> }
export interface QueueChanges { fx: Map<string, QueueFx>; gone: { id: string; queue: string }[] }

export const emptySnap = (): QueueSnap => ({ msgs: new Map(), runs: new WeakSet() })

export function diffQueues(prev: QueueSnap, queues: MqQueue[], runs: MqRun[]): { next: QueueSnap; changes: QueueChanges } {
  const next = emptySnap(), fx = new Map<string, QueueFx>(), gone = new Map<string, string>()
  const dead = new Set(queues.map((q) => q.dlq))
  for (const q of queues) for (const m of q.msgs) {
    next.msgs.set(m.id, { queue: q.name, state: m.state, deliveries: m.deliveries })
    const was = prev.msgs.get(m.id)
    if (!was || was.queue !== q.name) fx.set(m.id, dead.has(q.name) ? 'dlq' : 'enter')
    else if (was.state !== m.state || was.deliveries !== m.deliveries) fx.set(m.id, 'change')
  }
  for (const [id, was] of prev.msgs) if (!next.msgs.has(id)) gone.set(id, was.queue)
  // a message can be published, delivered and removed between two drawings: the delivery log still has it
  for (const r of runs) {
    if (!prev.runs.has(r) && !next.msgs.has(r.messageId)) gone.set(r.messageId, r.queue)
    next.runs.add(r)
  }
  return { next, changes: { fx, gone: [...gone].map(([id, queue]) => ({ id, queue })) } }
}

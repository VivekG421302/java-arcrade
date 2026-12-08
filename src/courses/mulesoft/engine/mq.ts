// A small model of the Anypoint MQ broker, enough to learn acknowledgement, redelivery and dead-letter behaviour.
// Facts taken from docs.mulesoft.com (anypoint-mq-connector reference, mq-queues, mq-glossary):
//  - a delivered message is "in flight" until it is acknowledged (deleted) or not acknowledged (back "in queue");
//  - an unacknowledged message returns to the queue after the acknowledgement timeout (default: at least two minutes);
//  - standard queues are at-least-once without order; FIFO queues keep order inside a message group;
//  - a queue can have a dead-letter queue of the same type that receives undeliverable messages.
// Simplifications are listed in the lab Guide ("How faithful is this simulator?").

export interface QueueDef {
  name: string
  type?: 'standard' | 'fifo'
  /** Name of the dead-letter queue (it must also be listed in the lab's queues). */
  dlq?: string
  /** After this many deliveries without an ack the message moves to the DLQ. */
  maxDeliveries?: number
  ackTimeoutMs?: number
}
export interface MqMsg {
  id: string; body: string; contentType: string; props: Record<string, unknown>; group: string
  deliveries: number; state: 'ready' | 'inflight'; token?: string; until?: number
}
export interface MqQueue { name: string; type: 'standard' | 'fifo'; dlq?: string; maxDeliveries?: number; ackTimeoutMs: number; msgs: MqMsg[] }

export class MqError extends Error { constructor(public type: string, message: string) { super(message) } }

export const DEFAULT_ACK_TIMEOUT_MS = 120_000

export class Broker {
  queues = new Map<string, MqQueue>()
  /** Virtual clock in milliseconds; it moves only when advance() is called. */
  now = 0
  private seq = 1
  private tokens = 1

  constructor(defs: QueueDef[] = []) {
    for (const d of defs) this.queues.set(d.name, { name: d.name, type: d.type ?? 'standard', dlq: d.dlq, maxDeliveries: d.maxDeliveries, ackTimeoutMs: d.ackTimeoutMs ?? DEFAULT_ACK_TIMEOUT_MS, msgs: [] })
  }

  publish(dest: string, body: string, contentType: string, props: Record<string, unknown> = {}, group?: string, id?: string): string {
    const q = this.queues.get(dest)
    if (!q) throw new MqError('ANYPOINT-MQ:DESTINATION_NOT_FOUND', `The destination '${dest}' does not exist. Create the queue in the Anypoint MQ console first.`)
    const mid = id || `msg-${String(this.seq++).padStart(4, '0')}`
    q.msgs.push({ id: mid, body, contentType, props, group: group || 'default', deliveries: 0, state: 'ready' })
    return mid
  }

  /** The next message a subscriber of this queue may receive, or null. FIFO queues hold back a group while one of its messages is in flight. */
  next(q: MqQueue, ackTimeoutMs?: number): MqMsg | null {
    const busy = new Set(q.msgs.filter((m) => m.state === 'inflight').map((m) => m.group))
    for (const m of q.msgs) {
      if (m.state !== 'ready') continue
      if (q.type === 'fifo' && busy.has(m.group)) continue
      m.deliveries++; m.state = 'inflight'; m.token = `ack-${this.tokens++}`; m.until = this.now + (ackTimeoutMs ?? q.ackTimeoutMs)
      return m
    }
    return null
  }

  private find(token: string): { q: MqQueue; m: MqMsg } | null {
    for (const q of this.queues.values()) { const m = q.msgs.find((x) => x.state === 'inflight' && x.token === token); if (m) return { q, m } }
    return null
  }
  ack(token: string) {
    const f = this.find(token)
    if (!f) throw new MqError('ANYPOINT-MQ:ACKING', `There is no in-flight message for the ackToken '${token}'. It may have been acknowledged already, or its acknowledgement timeout passed.`)
    f.q.msgs.splice(f.q.msgs.indexOf(f.m), 1)
  }
  nack(token: string) {
    const f = this.find(token)
    if (!f) throw new MqError('ANYPOINT-MQ:NACKING', `There is no in-flight message for the ackToken '${token}'. It may have been acknowledged already, or its acknowledgement timeout passed.`)
    this.release(f.q, f.m)
  }
  /** Puts an in-flight message back in the queue, or into the DLQ once it has used up its deliveries. */
  private release(q: MqQueue, m: MqMsg) {
    m.state = 'ready'; m.token = undefined; m.until = undefined
    const dlq = q.dlq ? this.queues.get(q.dlq) : undefined
    if (dlq && q.maxDeliveries && m.deliveries >= q.maxDeliveries) { q.msgs.splice(q.msgs.indexOf(m), 1); dlq.msgs.push(m) }
  }
  /** Moves the clock; messages whose acknowledgement timeout has passed go back to the queue. */
  advance(ms: number) {
    this.now += ms
    for (const q of this.queues.values()) for (const m of [...q.msgs]) if (m.state === 'inflight' && (m.until ?? Infinity) <= this.now) this.release(q, m)
  }
  where(id: string): { queue: string; state: 'ready' | 'inflight' } | null {
    for (const q of this.queues.values()) { const m = q.msgs.find((x) => x.id === id); if (m) return { queue: q.name, state: m.state } }
    return null
  }
  count(name: string) { const q = this.queues.get(name); return { ready: q?.msgs.filter((m) => m.state === 'ready').length ?? 0, inflight: q?.msgs.filter((m) => m.state === 'inflight').length ?? 0 } }
}

// Main-thread side of the in-browser Python: one worker, started on demand (or warmed up when the IDE opens), replaced if a program runs too long.
import type { RunResult } from './runner'

const LIMIT_MS = 10000
let worker: Worker | null = null
let ready: Promise<void> | null = null
let seq = 0

const stop = () => { worker?.terminate(); worker = null; ready = null }

function start(): Promise<void> {
  if (ready) return ready
  const w = new Worker(new URL('./python/worker.ts', import.meta.url), { type: 'module' })
  worker = w
  ready = new Promise<void>((resolve, reject) => {
    const fail = () => { stop(); reject(new Error('Python could not start. It is downloaded on first use, so check your connection and try again.')) }
    w.onmessage = (e: MessageEvent) => { if (e.data.type === 'ready') resolve(); else if (e.data.type === 'fatal') fail() }
    w.onerror = fail
    w.postMessage({ type: 'init' })
  })
  return ready
}

/** Begin loading Python in the background (call when the Python IDE opens) so the first Run is quick. */
export function warmPython() { start().catch(() => undefined) }

export async function runPython(source: string): Promise<RunResult> {
  await start()
  const w = worker!
  const id = ++seq
  return new Promise<RunResult>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      stop()
      resolve({ stdout: '', compile: '', time: (LIMIT_MS / 1000).toFixed(2), memory: null, status: 'Time Limit Exceeded',
        stderr: `The program ran for more than ${LIMIT_MS / 1000} seconds and was stopped. Look for a loop that never ends.\n` })
    }, LIMIT_MS)
    w.onmessage = (e: MessageEvent) => {
      const d = e.data
      if (d.id !== id) return
      window.clearTimeout(timer)
      if (d.type === 'fatal') { stop(); reject(new Error(d.message)) }
      else resolve({ stdout: d.stdout, stderr: d.stderr, compile: '', status: d.ok ? 'Accepted' : 'Error', time: (d.ms / 1000).toFixed(2), memory: null })
    }
    w.postMessage({ type: 'run', id, source })
  })
}

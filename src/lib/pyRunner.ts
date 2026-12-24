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

type PyResult = RunResult & { asked?: boolean }

/** Run a program; each time it needs an answer for input(), ask for it in a prompt box and run again with the answers so far. */
export async function runPython(source: string): Promise<RunResult> {
  const answers: string[] = []
  const seed = Math.floor(Math.random() * 1e9)
  for (;;) {
    const r = await runOnce(source, answers, seed)
    if (!r.asked) return r
    const question = r.stdout.slice(r.stdout.lastIndexOf('\n') + 1).trim()
    const answer = window.prompt(question || 'The program is waiting for your answer (input).')
    if (answer === null) return { ...r, status: 'Stopped', stderr: 'Stopped: the question was not answered.\n' }
    answers.push(answer)
  }
}

async function runOnce(source: string, answers: string[], seed: number): Promise<PyResult> {
  await start()
  const w = worker!
  const id = ++seq
  return new Promise<PyResult>((resolve, reject) => {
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
      else resolve({ stdout: d.stdout, stderr: d.stderr, compile: '', status: d.state === 'error' ? 'Error' : 'Accepted', asked: d.state === 'need', time: (d.ms / 1000).toFixed(2), memory: null })
    }
    w.postMessage({ type: 'run', id, source, answers, seed })
  })
}

// Python (Pyodide, CPython compiled to WebAssembly) in a Web Worker: started on demand, each run gets fresh variables.
import { loadPyodide } from 'pyodide'
import { HARNESS } from './harness'

const MAX_OUT = 100_000   // characters; a print inside an endless loop must not eat the browser's memory

let out = '', err = ''
let trace: (source: string) => string
let run: (source: string, answers: string, seed: number) => 'ok' | 'error' | 'need'

const writer = (add: (s: string) => void) => {
  const dec = new TextDecoder()
  return { write: (b: Uint8Array) => { add(dec.decode(b, { stream: true })); return b.length } }
}

async function init() {
  const py = await loadPyodide({ indexURL: `${self.location.origin}${import.meta.env.BASE_URL}pyodide/` })
  py.setStdout(writer((s) => { if (out.length < MAX_OUT) out += s }))
  py.setStderr(writer((s) => { if (err.length < MAX_OUT) err += s }))
  const ns = py.globals.get('dict')()
  py.runPython(HARNESS, { globals: ns })
  run = ns.get('run')
  trace = ns.get('trace')
}

self.onmessage = async (e: MessageEvent) => {
  const d = e.data
  try {
    if (d.type === 'init') { await init(); self.postMessage({ type: 'ready' }); return }
    if (d.type === 'trace') { self.postMessage({ type: 'done', id: d.id, json: trace(d.source) }); return }
    out = ''; err = ''
    const t = performance.now()
    const state = run(d.source, JSON.stringify(d.answers), d.seed)
    const cut = out.length >= MAX_OUT ? '\n… output cut off here\n' : ''
    self.postMessage({ type: 'done', id: d.id, state, stdout: out + cut, stderr: err, ms: performance.now() - t })
  } catch (x) {
    self.postMessage({ type: 'fatal', id: d.id, message: x instanceof Error ? x.message : String(x) })
  }
}

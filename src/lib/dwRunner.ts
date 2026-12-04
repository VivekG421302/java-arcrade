// Runs DataWeave in the browser (the interpreter is a pure TypeScript module, so there is no server and no download).
import type { RunResult } from './runner'
import { DwError, runDataWeave } from './dataweave'

export function runDw(source: string): RunResult {
  const t0 = performance.now()
  const time = () => ((performance.now() - t0) / 1000).toFixed(2)
  try {
    const r = runDataWeave(source)
    return { stdout: r.output, stderr: '', compile: '', status: 'Accepted', time: time(), memory: null }
  } catch (e) {
    if (e instanceof DwError) {
      return { stdout: '', compile: '', status: 'Completed with errors', time: time(), memory: null,
        stderr: `Error: ${e.message}${e.line ? `\n  at transform.dwl:${e.line}` : ''}\n` }
    }
    return { stdout: '', compile: '', status: 'Completed with errors', time: time(), memory: null,
      stderr: `Unexpected problem in the DataWeave interpreter: ${e instanceof Error ? e.message : String(e)}\n` }
  }
}

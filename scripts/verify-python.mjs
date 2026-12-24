// Checks the Python course on the same Pyodide the app ships: every exercise's solution solves it, its untouched starter does not,
// and every python block in the lessons runs and prints what its `print(...)  # output` comments say.
// input() answers are written in the code as `# you type: ...` lines.
// Usage: npm run verify:python
import fs from 'node:fs'
import { loadPyodide } from 'pyodide'
import { HARNESS } from '../src/lib/python/harness.ts'
import { isSolved } from '../src/lib/solved.ts'
import { loadExercises } from './exercises.mjs'

const py = await loadPyodide()
let out = ''
py.setStdout({ batched: (s) => { out += s + '\n' } })
py.setStderr({ batched: () => {} })
const ns = py.globals.get('dict')()
py.runPython(HARNESS, { globals: ns })
const harness = ns.get('run')
// Answers for input() come from `# you type: ...` comment lines in the code being run.
const typed = (code) => JSON.stringify([...code.matchAll(/^# you type: (.*)$/gm)].map((m) => m[1].trim()))
const run = (code, answers = typed(code)) => { out = ''; const state = harness(code, answers, 1); return { stdout: out, status: state === 'ok' ? 'Accepted' : 'Error' } }

let checks = 0, bad = 0
const check = (ok, what) => { checks++; if (!ok) { bad++; console.log('FAIL', what) } }

const ids = new Set()
for (const e of loadExercises('content/exercises/python')) {
  check(!ids.has(e.id), `${e.id}: id used by two exercises (progress and the IDE would mix them up)`)
  ids.add(e.id)
  check(isSolved(e, e.solution, run(e.solution)), `${e.id}: solution does not solve it`)
  check(!isSolved(e, e.starter, run(e.starter)), `${e.id}: untouched starter already solves it`)
}

const lessons = fs.readFileSync('content/python/roadmap.md', 'utf8')
let n = 0
for (const [, code] of lessons.matchAll(/```python\n([\s\S]*?)```/g)) {
  // expected output: comments beside print/input lines (also indented ones), then any comment-only lines that close the block (loop output)
  const tail = code.trimEnd().match(/(?:\n# .*)+$/)?.[0].split('\n# ').slice(1) ?? []
  const want = [...[...code.matchAll(/^[ \t]*(?:print\(|.*\binput\().*\)[ \t]+# (.*)$/gm)].map((m) => m[1]), ...tail].map((x) => x.trim())
  const r = run(code)
  check(r.status === 'Accepted' && r.stdout.trimEnd() === want.join('\n'), `lesson block ${++n}: printed ${JSON.stringify(r.stdout)}, comments say ${JSON.stringify(want)}`)
}

// predict cards and visualiser blocks must run cleanly, and a visualiser must finish within its step limit
const trace = ns.get('trace')
let w = 0
for (const [, kind, code] of lessons.matchAll(/```(predict|visualise)\n([\s\S]*?)```/g)) {
  w++
  if (kind === 'predict') check(run(code).status === 'Accepted', `predict block ${w}: does not run`)
  else { const t = JSON.parse(trace(code)); check(!t.error && t.steps.length > 1, `visualise block ${w}: ${t.error ?? 'no steps'}`) }
}

console.log(bad ? `${bad} of ${checks} checks failed` : `All ${checks} checks passed ✓`)
process.exit(bad ? 1 : 0)

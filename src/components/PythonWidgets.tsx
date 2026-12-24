// Lesson widgets for the Python course: ```visualise (step through the code) and ```predict (guess the output, then run it).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react'
import { runPython, tracePython, type PyStep } from '../lib/pyRunner'

const BTN = 'rounded-md border border-slate-500/40 px-3 py-2 text-sm disabled:opacity-40'
const BOX = 'my-6 rounded-xl border border-slate-500/30 p-3 sm:p-4'
const fail = (x: unknown) => (x instanceof Error ? x.message : String(x))

function Code({ code, line }: { code: string; line?: number }) {
  return (
    <div className="overflow-x-auto rounded-md bg-slate-900 py-2 font-mono text-[13px] leading-6 text-slate-200">
      {code.split('\n').map((l, i) => (
        <div key={i} aria-current={line === i + 1 ? 'step' : undefined} className={`flex w-max min-w-full px-2 ${line === i + 1 ? 'bg-amber-400/25' : ''}`}>
          <span className="w-7 shrink-0 select-none text-slate-500">{i + 1}</span><span className="whitespace-pre">{l || ' '}</span>
        </div>
      ))}
    </div>
  )
}

/** Variables on the left, lists and dictionaries on the right, an arrow from each name to the box it refers to. */
function Memory({ step }: { step: PyStep }) {
  const root = useRef<HTMLDivElement>(null)
  const [lines, setLines] = useState<string[]>([])
  const [size, setSize] = useState(0)
  useEffect(() => {
    const o = new ResizeObserver(() => setSize(root.current?.clientWidth ?? 0))
    if (root.current) o.observe(root.current)
    return () => o.disconnect()
  }, [])
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const base = el.getBoundingClientRect()
    setLines(Array.from(el.querySelectorAll<HTMLElement>('[data-from]')).flatMap((a) => {
      const b = el.querySelector<HTMLElement>(`[data-obj="${a.dataset.from}"]`)
      if (!b) return []
      const p = a.getBoundingClientRect(), q = b.getBoundingClientRect()
      const x1 = p.right - base.left, y1 = p.top + p.height / 2 - base.top, x2 = q.left - base.left - 2, y2 = q.top + 14 - base.top
      return [`M${x1} ${y1} C${x1 + 24} ${y1} ${x2 - 24} ${y2} ${x2} ${y2}`]
    }))
  }, [step, size])
  const heap = Object.entries(step.heap)
  return (
    <div ref={root} className="relative grid grid-cols-2 gap-x-8 font-mono text-xs">
      <div className="space-y-2">
        {step.frames.map((f, i) => (
          <div key={i} className="rounded-md border border-slate-500/30 p-2">
            <div className="mb-1 font-sans text-[11px] uppercase tracking-wide opacity-60">{f.name}</div>
            {f.vars.length === 0 && <div className="opacity-50">no variables yet</div>}
            {f.vars.map(([name, v]) => (
              <div key={name} className="flex items-center justify-between gap-2 py-0.5">
                <span className="break-all font-semibold">{name}</span>
                {v.ref ? <span data-from={v.ref} className="h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-label="points to a box" />
                  : <span className="break-all rounded bg-slate-500/15 px-1.5">{v.v}</span>}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="space-y-2">
        {heap.map(([id, o]) => (
          <div key={id} data-obj={id} className="rounded-md border border-amber-400/50 p-2">
            <div className="mb-1 font-sans text-[11px] uppercase tracking-wide opacity-60">{o.type}</div>
            {o.items.length === 0 && <div className="opacity-50">empty</div>}
            {o.items.map(([k, v], i) => (
              <div key={i} className="flex gap-2"><span className="opacity-50">{o.type === 'set' ? '•' : k}</span><span className="break-all">{v}</span></div>
            ))}
            {o.more > 0 && <div className="opacity-50">and {o.more} more</div>}
          </div>
        ))}
      </div>
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible text-amber-400" aria-hidden>
        {lines.map((d, i) => <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#py-arrow)" />)}
        <defs><marker id="py-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#fbbf24" /></marker></defs>
      </svg>
    </div>
  )
}

export function Visualiser({ code }: { code: string }) {
  const [steps, setSteps] = useState<PyStep[] | null>(null)
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(900)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const last = steps ? steps.length - 1 : 0

  useEffect(() => {
    if (!playing) return
    if (at >= last) { setPlaying(false); return }
    const t = window.setTimeout(() => setAt(at + 1), speed)
    return () => window.clearTimeout(t)
  }, [playing, at, last, speed])

  const load = async () => {
    setBusy(true); setError(null)
    try { const r = await tracePython(code); setSteps(r.steps.length ? r.steps : null); setError(r.error); setAt(0) }
    catch (x) { setError(fail(x)) }
    setBusy(false)
  }
  const step = steps?.[at]
  const go = (n: number) => { setPlaying(false); setAt(Math.max(0, Math.min(last, n))) }
  return (
    <div className={BOX} data-widget="visualise">
      <div className="mb-2 text-xs font-bold uppercase tracking-wide opacity-70">Step through it</div>
      <Code code={code} line={step && step.note !== 'end' ? step.line : undefined} />
      <div className="mt-3 flex flex-wrap items-center gap-2 print:hidden">
        {!step ? <button type="button" className={BTN} onClick={load} disabled={busy}>{busy ? 'Starting Python…' : 'Start'}</button> : <>
          <button type="button" className={BTN} onClick={() => go(at - 1)} disabled={at === 0} aria-label="Step back"><SkipBack size={16} /></button>
          <button type="button" className={BTN} onClick={() => { if (at >= last) setAt(0); setPlaying(!playing) }} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
          <button type="button" className={BTN} onClick={() => go(at + 1)} disabled={at >= last} aria-label="Step forward"><SkipForward size={16} /></button>
          <button type="button" className={BTN} onClick={() => go(0)} aria-label="Restart"><RotateCcw size={16} /></button>
          <label className="text-sm">Speed{' '}
            <select className="rounded-md border border-slate-500/40 bg-transparent py-1" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
              <option value={1600}>Slow</option><option value={900}>Normal</option><option value={350}>Fast</option>
            </select>
          </label>
        </>}
      </div>
      {step && <>
        <p className="my-2 text-sm" aria-live="polite">Step {at + 1} of {steps!.length}: {step.note === 'end' ? 'finished' : step.note ?? `about to run line ${step.line}`}</p>
        <Memory step={step} />
        <div className="mt-3 text-xs font-bold uppercase tracking-wide opacity-70">Output so far</div>
        <pre className="!my-1 whitespace-pre-wrap rounded-md bg-slate-900 p-2 text-[13px] text-slate-200">{step.out || ' '}</pre>
      </>}
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  )
}

export function Predict({ code }: { code: string }) {
  const [guess, setGuess] = useState('')
  const [result, setResult] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const tidy = (s: string) => s.trim().split('\n').map((l) => l.trimEnd()).join('\n')
  const run = async () => {
    setBusy(true)
    try { const r = await runPython(code); setResult(r.stdout + r.stderr) } catch (x) { setResult(fail(x)) }
    setBusy(false)
  }
  return (
    <div className={BOX} data-widget="predict">
      <div className="mb-2 text-xs font-bold uppercase tracking-wide opacity-70">Predict, then run</div>
      <Code code={code} />
      <label className="mt-3 block text-sm print:hidden">What will it print?
        <textarea value={guess} onChange={(e) => setGuess(e.target.value)} rows={3} spellCheck={false} autoCapitalize="off" autoCorrect="off"
          className="mt-1 block w-full rounded-md border border-slate-500/40 bg-transparent p-2 font-mono text-base" />
      </label>
      <button type="button" className={`${BTN} mt-2 print:hidden`} onClick={run} disabled={busy}>{busy ? 'Running…' : 'Run it'}</button>
      {result !== null && (
        <div aria-live="polite">
          <p className="my-2 text-sm font-semibold">{!guess.trim() ? 'This is what it prints.' : tidy(guess) === tidy(result) ? 'You predicted it exactly.' : 'Not quite. Compare your guess with the real output.'}</p>
          <pre className="!my-1 whitespace-pre-wrap rounded-md bg-slate-900 p-2 text-[13px] text-slate-200">{result || ' '}</pre>
        </div>
      )}
    </div>
  )
}

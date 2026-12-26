import { ArrowLeft, FlaskConical, Play, RotateCcw, Square, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { LABS } from '../labs'
import Editor from './Editor'
import FlowCanvas from './FlowCanvas'
import { Guide, Logs, RequestPanel, Systems } from './Panels'
import { Queues } from './Queues'
import { ApiManager } from './ApiManager'
import { Database } from './Database'
import Terminal from './Terminal'
import Trace from './Trace'
import Transfer from './Transfer'
import { createSession, deploy, langOf, projectFiles, refresh, resetLab, save, type Session } from './session'

type Tab = 'guide' | 'code' | 'terminal' | 'flow' | 'request' | 'trace' | 'logs' | 'queues' | 'apim' | 'database' | 'systems' | 'transfer'
const RIGHT: Tab[] = ['flow', 'request', 'trace', 'logs', 'queues', 'apim', 'database', 'systems', 'transfer']
const LABEL: Record<Tab, string> = { guide: 'Guide', code: 'Code', terminal: 'Terminal', flow: 'Flow', request: 'Request', trace: 'Trace', logs: 'Logs', queues: 'Queues', apim: 'API Manager', database: 'Database', systems: 'Systems', transfer: 'Transfer' }

function useDesktop() {
  const [d, setD] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches)
  useEffect(() => { const m = window.matchMedia('(min-width: 1024px)'), f = () => setD(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  return d
}

export default function LabPage() {
  const [, force] = useReducer((x: number) => x + 1, 0)
  const bump = useCallback(() => force(), [])
  const [labId, setLabId] = useState(() => { try { const l = localStorage.getItem('mulelab:last'); return LABS.some((x) => x.id === l) ? (l as string) : LABS[0].id } catch { return LABS[0].id } })
  const [epoch, setEpoch] = useState(0)
  const s: Session = useMemo(() => createSession(LABS.find((l) => l.id === labId)!, bump), [labId, epoch, bump])   // eslint-disable-line react-hooks/exhaustive-deps
  const desktop = useDesktop()
  const [mTab, setMTab] = useState<Tab>('guide'), [rTab, setRTab] = useState<Tab>('request')
  const [sel, setSel] = useState(0)
  const saveTimer = useRef<number | undefined>(undefined)
  const steps = s.last?.res.steps ?? null
  useEffect(() => setSel(0), [s.last?.res])
  useEffect(() => { try { localStorage.setItem('mulelab:last', labId) } catch { /* ignore */ } }, [labId])
  useEffect(() => () => window.clearTimeout(saveTimer.current), [])

  const goTab = (t: Tab) => { setMTab(t); if (RIGHT.includes(t)) setRTab(t) }
  const show = (t: Tab) => (desktop ? (RIGHT.includes(t) ? t === rTab : true) : t === mTab)
  const openFile = (p: string, line?: number) => { if (!s.open.includes(p)) s.open.push(p); s.active = p; s.goto = line ? { line, n: Date.now() } : null; if (!desktop) setMTab('code'); bump() }
  const closeFile = (p: string) => { s.open = s.open.filter((x) => x !== p); if (s.active === p) s.active = s.open[s.open.length - 1] ?? s.lab.openFile; if (!s.open.length) s.open = [s.active]; bump() }
  const edit = (v: string) => { s.local.write(s.active, v); refresh(s); window.clearTimeout(saveTimer.current); saveTimer.current = window.setTimeout(() => save(s), 400); bump() }
  const doDeploy = () => { const r = deploy(s); s.last = null; save(s); goTab(r.ok ? 'request' : 'logs'); bump() }
  const reset = () => { if (!window.confirm('Reset this lab to its starting point? Your code and files for this lab are replaced.')) return; resetLab(labId); setEpoch((e) => e + 1) }
  const pickLab = (id: string) => { save(s); setLabId(id) }
  const onCanvasPick = (file: string, line: number, path?: string) => {
    openFile(file, line)
    if (path && steps) { const i = steps.findIndex((x) => x.path === path); if (i >= 0) setSel(i) }
  }

  const state = s.rt.state
  const chip = state === 'STARTED' ? { t: 'Running on :8081', c: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' } : state === 'FAILED' ? { t: 'Deploy failed', c: 'bg-red-500/20 text-red-700 dark:text-red-300' } : { t: 'Stopped', c: 'bg-slate-500/20 text-slate-600 dark:text-slate-300' }
  // a short pop when the chip changes; deploying is instant here, so there is no "deploying" state to show
  const chipEl = useRef<HTMLSpanElement>(null), chipWas = useRef(chip.t)
  useEffect(() => {
    if (chipWas.current === chip.t) return
    chipWas.current = chip.t
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) chipEl.current?.animate([{ transform: 'scale(0.85)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 450, easing: 'ease-out' })
  }, [chip.t])
  const errLines = new Set(s.problems.filter((p) => p.file === s.active).map((p) => p.line))
  const btn = 'inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-sm font-semibold'
  const pane = 'min-h-0 overflow-auto'
  const right = RIGHT.filter((t) => (t !== 'queues' || s.lab.queues) && (t !== 'apim' || s.lab.apim) && (t !== 'database' || s.lab.db))
  const tabs: Tab[] = desktop ? right : ['guide', 'code', 'terminal', ...right]
  const activeTab = (t: Tab) => (desktop ? t === rTab : t === mTab)
  const traceLabel = s.last ? (steps?.length ?? 0) : 0

  return (
    <div className="flex h-[100dvh] flex-col bg-white text-slate-900 dark:bg-[var(--app-bg,#0f1115)] dark:text-slate-100">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-white/10">
        <Link to="/course/mulesoft" aria-label="Back to the MuleSoft course" data-tip="Back to the course" data-tip-start="" className="grid h-11 w-11 place-items-center rounded-md hover:bg-slate-100 dark:hover:bg-white/10"><ArrowLeft size={18} aria-hidden /></Link>
        <FlaskConical size={18} className="text-sky-500" aria-hidden /><h1 className="text-base font-bold">Mule Lab</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${chip.c}`} role="status" ref={chipEl}>{chip.t}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" onClick={doDeploy} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-500`}><Play size={15} aria-hidden /> Deploy</button>
          <button type="button" onClick={() => { s.rt.stop(); bump() }} disabled={state !== 'STARTED'} className={`${btn} border border-slate-300 disabled:opacity-40 dark:border-white/20`}><Square size={14} aria-hidden /> Stop</button>
          <button type="button" onClick={reset} className={`${btn} border border-slate-300 dark:border-white/20`} aria-label="Reset this lab" data-tip="Reset this lab" data-tip-end=""><RotateCcw size={14} aria-hidden /></button>
        </div>
      </header>

      {!desktop && (
        <nav aria-label="Lab sections" className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 px-2 py-1.5 dark:border-white/10">
          {tabs.map((t) => <button key={t} type="button" onClick={() => goTab(t)} aria-pressed={activeTab(t)} className={`shrink-0 min-h-[44px] rounded-full px-4 text-sm font-medium ${activeTab(t) ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'}`}>{LABEL[t]}{t === 'trace' && traceLabel ? ` (${traceLabel})` : ''}</button>)}
        </nav>
      )}

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_minmax(380px,470px)]">
        {show('guide') && <aside aria-label="Lab guide" className={`${pane} border-slate-200 lg:border-r dark:border-white/10`}><Guide s={s} bump={bump} pick={pickLab} /></aside>}

        {(show('code') || show('terminal')) && (
          <section aria-label="Code and terminal" className="grid min-h-0 grid-rows-[1fr] gap-2 p-2 lg:grid-rows-[minmax(0,1.5fr)_minmax(0,1fr)]">
            {show('code') && (
              <div className="flex min-h-0 min-w-0 flex-col gap-1.5">
                <div className="flex items-center gap-1 overflow-x-auto">
                  {s.open.map((p) => (
                    <span key={p} className={`flex shrink-0 items-center rounded-md border text-xs ${p === s.active ? 'border-sky-500 bg-sky-500/10' : 'border-slate-300 dark:border-white/15'}`}>
                      <button type="button" onClick={() => openFile(p)} className="min-h-[44px] px-2.5 font-mono">{p.split('/').pop()}</button>
                      {s.open.length > 1 && <button type="button" onClick={() => closeFile(p)} aria-label={`Close ${p.split('/').pop()}`} className="grid min-h-[44px] min-w-[44px] place-items-center text-slate-400 hover:text-slate-700"><X size={12} aria-hidden /></button>}
                    </span>
                  ))}
                  <select aria-label="Open another file" value="" onChange={(e) => e.target.value && openFile(e.target.value)} className="min-h-[44px] max-w-[7rem] shrink-0 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-white/15 dark:bg-[#12151b]">
                    <option value="">Open file…</option>{projectFiles(s).map((f) => <option key={f} value={f}>{f.slice(s.lab.root.length + 1)}</option>)}
                  </select>
                </div>
                <div className="min-h-[220px] flex-1"><Editor value={s.local.read(s.active) ?? ''} onChange={edit} lang={langOf(s.active)} errorLines={errLines} gotoLine={s.goto} /></div>
                <div role="region" aria-label="Problems" className={`max-h-32 shrink-0 overflow-auto rounded-md border p-1.5 text-xs ${s.problems.length ? 'border-red-500/50 bg-red-500/[0.06]' : 'border-emerald-500/40 bg-emerald-500/[0.06]'}`}>
                  {s.problems.length === 0 ? <span className="text-emerald-700 dark:text-emerald-300">No problems. The configuration is valid.</span>
                    : s.problems.map((p, i) => <button key={i} type="button" onClick={() => openFile(p.file, p.line)} className="block min-h-[44px] w-full py-1 text-left hover:underline"><b className="text-red-600 dark:text-red-300">{p.file.split('/').pop()}:{p.line}</b> {p.message}</button>)}
                </div>
              </div>
            )}
            {show('terminal') && <div className="min-h-[200px] min-w-0"><Terminal s={s} bump={bump} /></div>}
          </section>
        )}

        {desktop || RIGHT.includes(mTab) ? (
          <section aria-label="Run and inspect" className="flex min-h-0 flex-col border-slate-200 lg:border-l dark:border-white/10">
            {desktop && (
              <div role="tablist" aria-label="Panels" className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 px-2 py-1.5 dark:border-white/10">
                {right.map((t) => <button key={t} type="button" role="tab" aria-selected={rTab === t} onClick={() => goTab(t)} className={`shrink-0 min-h-[44px] rounded-md px-3 text-sm font-medium ${rTab === t ? 'bg-sky-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-white/10'}`}>{LABEL[t]}{t === 'trace' && traceLabel ? ` (${traceLabel})` : ''}</button>)}
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-auto">
              {show('flow') && <FlowCanvas app={s.app} steps={steps} sel={steps?.[sel]?.path ?? null} onPick={onCanvasPick} problems={s.problems.length} />}
              {show('request') && <RequestPanel s={s} bump={bump} open={() => goTab('trace')} />}
              {show('trace') && <Trace steps={steps} sel={sel} onSel={setSel} ms={s.last?.res.ms} />}
              {show('logs') && <Logs s={s} />}
              {show('queues') && <Queues s={s} bump={bump} open={() => goTab('trace')} />}
              {show('apim') && <ApiManager s={s} bump={bump} />}
              {show('database') && <Database s={s} bump={bump} />}
              {show('systems') && <Systems s={s} bump={bump} />}
              {show('transfer') && <Transfer s={s} bump={bump} />}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  )
}

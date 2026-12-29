import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Eye, FolderSync, Lightbulb, LifeBuoy, Plus, RotateCcw, SquareTerminal, X, type LucideIcon } from 'lucide-react'
import { usePersisted } from '../../../hooks/usePersisted'
import { useSim, useStageDef, useTracker } from '../runtime'
import FileZillaPane from './FileZillaPane'
import StepBar from './StepBar'
import Splitter from './Splitter'
import TerminalPane from './TerminalPane'
import TopologyMap from './TopologyMap'

export type ZoneTab = 'ftp' | 'term'

/** Width of an element, kept live. Layout choices below follow the width of the pane itself, not the screen, because the panes can be dragged. */
function useWidth(ref: RefObject<HTMLElement>) {
  const [w, setW] = useState(1000)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return w
}

const pill = (on: boolean) => `relative inline-flex h-11 min-w-0 max-md:h-[44px] max-md:min-w-[44px] max-md:justify-center max-md:!px-2 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ring-1 ${on ? 'bg-sky-600 text-white ring-sky-600' : 'text-slate-700 ring-slate-300 hover:bg-slate-200/70 dark:text-slate-300 dark:ring-white/15 dark:hover:bg-white/10'}`
const iconTab = (on: boolean) => `relative grid h-11 w-11 max-md:h-[44px] max-md:w-[44px] shrink-0 place-items-center rounded-lg ring-1 ${on ? 'bg-sky-600 text-white ring-sky-600' : 'text-slate-700 ring-slate-300 hover:bg-slate-200/70 dark:text-slate-300 dark:ring-white/15 dark:hover:bg-white/10'}`
const card = 'overflow-hidden rounded-2xl bg-slate-100 shadow-lg ring-1 ring-slate-300/70 dark:bg-[#181b22] dark:ring-white/10'

/**
 * The practical zone has two zones: FileZilla, and the Terminal zone. The Terminal zone stacks a collapsible strip that
 * holds View (eye) and Hint (bulb) on top of the terminal. Two layouts over the SAME element tree (so terminals,
 * FileZilla state and typed text survive a switch):
 *  - tabs: one zone at a time, picked from the header
 *  - grid: both zones side by side, used when the roadmap is collapsed and this zone has the whole width
 */
export default function PracticalZone({ layout, visible, lead, trail }: { layout: 'tabs' | 'grid'; visible: boolean; lead?: ReactNode; trail?: ReactNode }) {
  const sim = useSim()
  const tracker = useTracker()
  const def = useStageDef()
  const grid = layout === 'grid'
  const [saved, setTab] = usePersisted<ZoneTab>('ui:devops:tab', 'term')
  const tab: ZoneTab = saved === 'ftp' ? 'ftp' : 'term'
  // View and Hint share one strip above the terminal and switch like browser tabs; the strip itself can be collapsed
  const [stripSaved, setStripTab] = usePersisted<'view' | 'hint'>('ui:devops:strip', 'hint')
  const stripTab: 'view' | 'hint' = stripSaved === 'view' ? 'view' : 'hint'
  const [stripOpen, setStripOpen] = usePersisted('ui:devops:stripOpen', true)
  // sizes are fixed once set (they do not follow the tab) and adjustable by dragging, like the panels in an IDE; 0 = automatic
  const [stripH, setStripH] = usePersisted('ui:devops:stripH', 300)
  const [termW, setTermW] = usePersisted('ui:devops:termW', 0)
  const termRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const rootRef = useRef<HTMLElement>(null)
  const compact = useWidth(rootRef) < 480      // header: inactive tabs show only their icon
  const stacked = useWidth(termRef) < 520      // terminal list: a strip above the terminal instead of a column beside it
  const showTerm = grid || tab === 'term'
  const showFtp = grid || tab === 'ftp'
  const hintVisible = stripOpen && showTerm && stripTab === 'hint'
  const viewVisible = stripOpen && showTerm && stripTab === 'view'

  // "Type it for me" in the hint puts text in the terminal prompt: bring the terminal forward so it is seen
  const seenDraft = useRef(sim.draftSeq)
  useEffect(() => { if (sim.draftSeq !== seenDraft.current) { seenDraft.current = sim.draftSeq; setTab('term') } })
  // picking a lab or chaos lab in the roadmap loads its first step: show the terminal zone with the hint open
  const focusKey = tracker.p.focus ? `${tracker.p.focus.kind}:${tracker.p.focus.id}` : ''
  const seenFocus = useRef(focusKey)
  useEffect(() => { if (focusKey !== seenFocus.current) { seenFocus.current = focusKey; setTab('term'); setStripTab('hint'); setStripOpen(true) } }, [focusKey, setTab, setStripTab, setStripOpen])
  // a dot on the bulb when a step passed or failed while the hint is out of sight
  const fbAt = tracker.feedback?.at
  const [seenFb, setSeenFb] = useState(fbAt)
  useEffect(() => { if (hintVisible) setSeenFb(fbAt) }, [hintVisible, fbAt])
  const hintDot = !hintVisible && fbAt !== undefined && fbAt !== seenFb

  // the map reports a change nobody has looked at yet: the View button and tab light up until it is seen
  const [unseen, setUnseen] = useState('')
  // header icons: show that tab of the strip; pressing the one already showing collapses the strip
  const toggle = (which: 'view' | 'hint') => {
    if (!showTerm) { setTab('term'); setStripTab(which); setStripOpen(true) }
    else if (stripOpen && stripTab === which) setStripOpen(false)
    else { setStripTab(which); setStripOpen(true) }
  }
  const label = (i: number) => { const s = sim.tabs[i].shell; return s.rescue ? 'Rescue console' : s.ssh ? `PuTTY ${s.ssh.user}@shop-server` : sim.tabs.length > 1 ? `Laptop ${i + 1}` : 'Laptop' }
  const termVisible = visible && showTerm

  const tabBtn = (id: ZoneTab, Icon: LucideIcon, text: string, tip: string) => (
    <button key={id} role="tab" type="button" id={`zone-tab-${id}`} aria-selected={tab === id} aria-controls={`zone-panel-${id}`} aria-label={text} data-tip={tip} onClick={() => setTab(id)} className={pill(tab === id)}>
      <Icon size={16} aria-hidden /><span className={tab === id || !compact ? 'truncate' : 'hidden'}>{text}</span>
    </button>
  )
  const toggleBtn = (which: 'view' | 'hint', Icon: LucideIcon, text: string, tip: string, on: boolean, dot = false, news = '') => (
    <button key={which} type="button" aria-pressed={on} aria-label={news ? `Show ${text}: something changed` : on ? `Hide ${text}` : `Show ${text}`} data-tip={tip} data-tip-end={which === 'hint' && !trail ? '' : undefined} onClick={() => toggle(which)} className={`${iconTab(on)} ${news ? '!ring-2 !ring-amber-400 !text-amber-600 dark:!text-amber-300' : ''}`}>
      <Icon size={18} aria-hidden />
      {news && <span key={news} aria-hidden className="dvc-attn pointer-events-none absolute inset-0 rounded-lg" />}
      {(dot || news) && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-slate-50 dark:ring-[#0f1115]" aria-label={news ? undefined : 'New feedback'} />}
    </button>
  )

  const stripTabBtn = (id: 'view' | 'hint', Icon: LucideIcon, text: string, dot = false) => (
    <button key={id} role="tab" type="button" aria-selected={stripTab === id} aria-controls={`zone-panel-${id}`} onClick={() => setStripTab(id)} className={`relative inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium ${stripTab === id ? 'bg-white text-slate-900 shadow-sm dark:bg-[#2a2f3b] dark:text-white' : 'text-slate-600 hover:bg-slate-300/50 dark:text-slate-400 dark:hover:bg-white/10'}`}>
      <Icon size={14} aria-hidden />{text}
      {dot && stripTab !== id && <span className="h-2 w-2 rounded-full bg-amber-400" aria-label={id === 'view' ? 'Something changed' : 'New feedback'} />}
    </button>
  )

  const footer = (
    <div className={`flex shrink-0 items-center justify-between gap-2 px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 ${grid ? '' : 'border-t border-slate-200 dark:border-white/10'}`}>
      <span className={compact ? 'sr-only' : ''}>Runs entirely in your browser. Nothing is sent to a server.</span>
      <button type="button" onClick={() => { if (window.confirm('Reset the laptop and server, and start this stage’s labs again from the first step? Your quiz result and completed-stage mark are kept.')) { sim.reset(); tracker.restartLabs() } }} className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded px-2 hover:bg-slate-200 dark:hover:bg-white/10"><RotateCcw size={13} aria-hidden />Reset simulator</button>
    </div>
  )

  const zoneCls = (shown: boolean) => grid ? `dvx-panel flex min-h-0 min-w-0 flex-col ${card}` : shown ? 'dvx-panel flex min-h-0 flex-1 flex-col' : 'hidden'

  return (
    <section ref={rootRef} id="playground" aria-label="Practice server" className="flex h-full min-h-0 min-w-0 flex-col px-2 pb-2">
      <header className="flex h-14 shrink-0 items-center gap-2 max-md:gap-1">
        {lead}
        {grid
          ? (
            <>
              <h2 className="min-w-0 flex-1 truncate px-1 text-sm font-semibold">Stage {def.stage.number}: practice server</h2>
              <div className="flex shrink-0 items-center gap-2">
                {toggleBtn('view', Eye, 'View', 'View: live map of the server', viewVisible, false, unseen)}
                {toggleBtn('hint', Lightbulb, 'Hint', 'Hint: what to do now', hintVisible, hintDot)}
              </div>
            </>
          )
          : (
            <div role="tablist" aria-label="Practice zones" className="flex min-w-0 flex-1 items-center gap-2 max-md:gap-1">
              {tabBtn('ftp', FolderSync, 'FileZilla', 'FileZilla: send files to the server')}
              {tabBtn('term', SquareTerminal, 'Terminal', 'Terminal zone: terminals, view and hint')}
              <span className="flex-1" />
              {toggleBtn('view', Eye, 'View', 'View: live map of the server', viewVisible, false, unseen)}
              {toggleBtn('hint', Lightbulb, 'Hint', 'Hint: what to do now', hintVisible, hintDot)}
            </div>
          )}
        {trail}
      </header>

      <div ref={gridRef} style={grid ? { gridTemplateColumns: `${termW ? `${termW}px` : 'minmax(0,1.15fr)'} 8px minmax(0,1fr)` } : undefined} className={grid ? 'grid min-h-0 flex-1' : `flex min-h-0 flex-1 flex-col ${card}`}>
        {/* Terminal zone: View + Hint share a collapsible strip on top, the terminal sits below */}
        <div key="term" ref={termRef} id="zone-panel-term" role={grid ? undefined : 'tabpanel'} aria-labelledby={grid ? undefined : 'zone-tab-term'} className={zoneCls(showTerm)}>
          <div key="strip" style={{ height: stripH }} className={`${stripOpen ? 'flex' : 'hidden'} max-h-[55dvh] max-md:max-h-[34dvh] min-h-[96px] [@media(max-height:520px)]:max-h-[38dvh] shrink-0 flex-col`}>
            <div role="tablist" aria-label="View and hint" className="flex h-10 [@media(pointer:coarse)]:h-auto shrink-0 items-center gap-1 bg-slate-200/60 px-2 dark:bg-white/5">
              {stripTabBtn('view', Eye, 'View', !!unseen)}
              {stripTabBtn('hint', Lightbulb, 'Hint', hintDot)}
              <span className="flex-1" />
              <button type="button" onClick={() => setStripOpen(false)} aria-label="Collapse view and hint" data-tip="Collapse" data-tip-end="" className="grid h-8 w-8 place-items-center rounded hover:bg-slate-300/70 dark:hover:bg-white/10"><X size={14} aria-hidden /></button>
            </div>
            {/* both stay mounted so the map and the hint keep their state while the other one is in front */}
            <div className="min-h-0 flex-1 overflow-auto">
              <div id="zone-panel-view" role="tabpanel" aria-label="View" className={stripTab === 'view' ? 'dvx-panel' : 'hidden'}>
                <div><TopologyMap key={def.stage.number} seenKey={`devops:v1:seen:stage-${def.stage.number}`} world={sim.world} nodes={def.spec.topology.nodes} onUnseen={setUnseen} /></div>
              </div>
              <div id="zone-panel-hint" role="tabpanel" aria-label="Hint" className={stripTab === 'hint' ? 'dvx-panel' : 'hidden'}><StepBar /></div>
            </div>
          </div>
          {stripOpen && <Splitter key="strip-split" label="Resize view and hint" getValue={() => stripH} onChange={setStripH} onReset={() => setStripH(300)} min={96} max={() => Math.round(window.innerHeight * 0.55)} />}
          <div key="terms" className={`flex min-h-0 flex-1 ${stacked ? 'flex-col' : 'flex-row'}`}>
            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
              {sim.tabs.map((t, i) => <TerminalPane key={t.shell.id} tabId={t.shell.id} visible={termVisible && sim.active === i} />)}
            </div>
            {/* VS Code style list of terminals: a strip above the terminal on small screens, a column on the right otherwise */}
            <aside aria-label="Terminals" className={`flex shrink-0 items-stretch gap-1 border-white/10 bg-[#12151b] p-1 text-slate-300 no-scrollbar ${stacked ? 'order-first overflow-x-auto border-b' : 'order-last w-44 flex-col overflow-y-auto overflow-x-hidden border-l'}`}>
              <div className={`flex gap-1 ${stacked ? '' : 'flex-col'}`} role="list">
                {sim.tabs.map((t, i) => {
                  const on = sim.active === i
                  return (
                    <div key={t.shell.id} role="listitem" className={`flex items-center rounded-md border-l-2 ${stacked ? 'shrink-0' : ''} ${on ? 'border-sky-400 bg-white/10 text-white' : 'border-transparent hover:bg-white/5'}`}>
                      <button type="button" aria-current={on ? 'true' : undefined} onClick={() => sim.selectTab(i)} className={`flex min-h-[40px] min-w-0 flex-1 items-center gap-1.5 px-2 text-left text-sm ${stacked ? 'whitespace-nowrap' : ''}`}>
                        <SquareTerminal size={14} aria-hidden className="shrink-0" /><span className="min-w-0 truncate">{label(i)}</span>
                      </button>
                      <button type="button" aria-label={`Close ${label(i)}`} data-tip={t.shell.ssh ? 'Closing a PuTTY window hangs up its session' : 'Close terminal'} data-tip-end="" onClick={() => sim.closeTab(t.shell.id)} className="grid h-10 w-9 shrink-0 place-items-center rounded hover:bg-white/10"><X size={14} aria-hidden /></button>
                    </div>
                  )
                })}
              </div>
              <button type="button" onClick={() => { sim.addTab(); setTab('term') }} disabled={sim.tabs.length >= 4} aria-label="New laptop terminal" data-tip="New laptop terminal" className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-sm hover:bg-white/10 disabled:opacity-40"><Plus size={15} aria-hidden />{!stacked && <span>New terminal</span>}</button>
              {def.spec.rescueConsole && <button type="button" onClick={() => { sim.openRescue(); setTab('term') }} disabled={sim.tabs.length >= 4} data-tip="Hosting company's out-of-band console: works even when the firewall blocks SSH" data-tip-end="" className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-sm hover:bg-white/10 disabled:opacity-40"><LifeBuoy size={15} aria-hidden />Rescue console</button>}
            </aside>
          </div>
        </div>

        {grid && <Splitter key="grid-split" vertical label="Resize terminal and FileZilla" getValue={() => termRef.current?.offsetWidth ?? 600} onChange={setTermW} onReset={() => setTermW(0)} min={360} max={() => (gridRef.current?.clientWidth ?? 1200) - 360} />}
        <div key="ftp" id="zone-panel-ftp" role={grid ? undefined : 'tabpanel'} aria-labelledby={grid ? undefined : 'zone-tab-ftp'} className={zoneCls(showFtp)}>
          <div className="flex min-h-0 flex-1 flex-col"><FileZillaPane /></div>
        </div>

        {!grid && <div key="footer">{footer}</div>}
      </div>
      {grid && footer}
    </section>
  )
}

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { BookOpen, Minus, Moon, Plus, Printer, RotateCcw, Sun, X } from 'lucide-react'
import { useDisplay } from '../hooks/useDisplay'
import { DIAGRAM_MAX, DIAGRAM_MIN, DIAGRAM_STEP, TEXT_MAX, TEXT_MIN, TEXT_STEP, warmthAt } from '../lib/display'
import { resetPreferences } from '../hooks/usePersisted'

const seg = 'min-h-[44px] flex-1 rounded-md px-3 text-sm font-medium transition-colors'
const segOn = 'bg-sky-500 text-white shadow-sm'
const segOff = 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/10'
const stepBtn = 'grid h-11 w-11 shrink-0 place-items-center rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15'
const action = 'flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-left text-sm hover:bg-slate-100 dark:hover:bg-white/10'

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="border-t border-slate-200 px-5 py-4 first:border-t-0 dark:border-white/10">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

/** A labelled on/off switch row. */
export function SwitchRow({ label, hint, on, onChange, disabled }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId()
  return (
    <div className="flex min-h-[44px] items-center justify-between gap-4">
      <div className="min-w-0">
        <p id={id} className="text-sm text-slate-800 dark:text-slate-200">{label}</p>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-labelledby={id} disabled={disabled} onClick={() => onChange(!on)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] disabled:opacity-40 ${on ? 'bg-sky-500' : 'bg-slate-300 dark:bg-white/20'}`}>
        <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  )
}

/** A size control: minus, a slider, plus, and the percentage. */
function SizeControl({ label, value, min, max, step, onChange, presets }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; presets: number[] }) {
  const id = useId()
  const clamp = (n: number) => Math.min(max, Math.max(min, n))
  return (
    <div>
      <div className="flex items-center gap-2">
        <button type="button" className={stepBtn} onClick={() => onChange(clamp(value - step))} disabled={value <= min} aria-label={`Make ${label} smaller`}><Minus size={18} aria-hidden /></button>
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label}
          aria-valuetext={`${value} percent`} className="h-11 min-w-0 flex-1 cursor-pointer accent-sky-500" />
        <button type="button" className={stepBtn} onClick={() => onChange(clamp(value + step))} disabled={value >= max} aria-label={`Make ${label} larger`}><Plus size={18} aria-hidden /></button>
        <output htmlFor={id} aria-live="polite" className="w-14 shrink-0 text-right text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">{value}%</output>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`${label} presets`}>
        {presets.map((p) => (
          <button key={p} type="button" onClick={() => onChange(p)} aria-pressed={value === p}
            className={`min-h-[36px] rounded-full px-3 text-xs font-medium ring-1 ${value === p ? 'bg-sky-500 text-white ring-sky-500' : 'text-slate-600 ring-slate-300 hover:bg-slate-100 dark:text-slate-300 dark:ring-white/15 dark:hover:bg-white/10'}`}>{p}%</button>
        ))}
      </div>
    </div>
  )
}

/**
 * The settings popup shared by every top bar. Display comfort (theme, text size, diagram size, line spacing, reading mode) lives here,
 * plus printing; a host adds its own rows (account, reminders...) through `extras` and `onPrintCourse`.
 */
export default function SettingsDialog({ onClose, extras, onPrintCourse }: { onClose: () => void; extras?: ReactNode; onPrintCourse?: () => void }) {
  const { d, set, reset } = useDisplay()
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const titleId = useId()
  const box = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeBtn.current?.focus()
    return () => opener?.focus?.()
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return }
      if (e.key !== 'Tab' || !box.current) return
      const f = [...box.current.querySelectorAll<HTMLElement>('button:not([disabled]), input, [href], [tabindex]:not([tabindex="-1"])')]
      if (!f.length) return
      const first = f[0], last = f[f.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [onClose])

  const pickTheme = (isDark: boolean) => {
    setDark(isDark)
    document.documentElement.classList.toggle('dark', isDark)
    try { localStorage.setItem('theme', isDark ? 'dark' : 'light') } catch { /* ignore */ }
  }
  const warm = warmthAt(d, new Date())
  const warmLabel = warm < 0.45 ? 'soft daylight' : warm < 0.8 ? 'warm evening light' : 'deep night light'

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/50 p-3 sm:items-center sm:p-6 print:hidden" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="my-auto w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 dark:bg-[#171a21] dark:ring-white/10">
        <header className="flex items-center justify-between px-5 py-3">
          <h2 id={titleId} className="text-base font-semibold text-slate-900 dark:text-slate-100">Settings</h2>
          <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close settings" className="grid h-11 w-11 place-items-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"><X size={20} aria-hidden /></button>
        </header>
        <div className="max-h-[calc(100vh-7rem)] overflow-y-auto">
          <Section title="Theme">
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-white/5" role="group" aria-label="Theme">
              <button type="button" aria-pressed={!dark} onClick={() => pickTheme(false)} className={`${seg} inline-flex items-center justify-center gap-2 ${!dark ? segOn : segOff}`}><Sun size={16} aria-hidden /> Light</button>
              <button type="button" aria-pressed={dark} onClick={() => pickTheme(true)} className={`${seg} inline-flex items-center justify-center gap-2 ${dark ? segOn : segOff}`}><Moon size={16} aria-hidden /> Dark</button>
            </div>
          </Section>

          <Section title="Text size" hint="Makes all text and controls larger or smaller. Good for reading with glasses.">
            <SizeControl label="text size" value={d.text} min={TEXT_MIN} max={TEXT_MAX} step={TEXT_STEP} onChange={(v) => set({ text: v })} presets={[90, 100, 125, 150, 175, 200]} />
            <p className="mt-3 rounded-md bg-slate-50 p-3 text-slate-700 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">The quick brown fox jumps over the lazy dog.</p>
          </Section>

          <Section title="Diagram size" hint="Enlarges every diagram: flowcharts, text diagrams and the live server map. Large diagrams scroll sideways.">
            <SizeControl label="diagram size" value={d.diagram} min={DIAGRAM_MIN} max={DIAGRAM_MAX} step={DIAGRAM_STEP} onChange={(v) => set({ diagram: v })} presets={[80, 100, 150, 200, 250]} />
          </Section>

          <Section title="Reading mode" hint="Warm, softly graded light that is gentler on the eyes. It darkens toward the bottom of the screen and warms up in the evening.">
            <SwitchRow label="Reading mode" on={d.reading} onChange={(v) => set({ reading: v })} />
            {d.reading && (
              <div className="mt-2 space-y-3 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10">
                <SwitchRow label="Follow the time of day" hint={`Now: ${warmLabel}`} on={d.auto} onChange={(v) => set({ auto: v })} />
                {!d.auto && (
                  <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-white/5" role="group" aria-label="Warmth">
                    {([[1, 'Soft'], [2, 'Warm'], [3, 'Deep']] as const).map(([v, label]) => (
                      <button key={v} type="button" aria-pressed={d.warmth === v} onClick={() => set({ warmth: v })} className={`${seg} ${d.warmth === v ? segOn : segOff}`}>{label}</button>
                    ))}
                  </div>
                )}
                <p className="flex items-start gap-2 text-xs text-slate-500"><BookOpen size={14} className="mt-0.5 shrink-0" aria-hidden /> Line spacing is also relaxed while reading mode is on.</p>
              </div>
            )}
          </Section>

          <Section title="Line spacing" hint="More space between lines helps many readers.">
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-white/5" role="group" aria-label="Line spacing">
              {([['normal', 'Normal'], ['relaxed', 'Relaxed'], ['loose', 'Loose']] as const).map(([v, label]) => (
                <button key={v} type="button" aria-pressed={d.spacing === v} onClick={() => set({ spacing: v })} className={`${seg} ${d.spacing === v ? segOn : segOff}`}>{label}</button>
              ))}
            </div>
          </Section>

          {extras && <Section title="Account and reminders">{extras}</Section>}

          <Section title="Print and reset">
            <div className="-mx-3 space-y-0.5">
              <button type="button" className={action} onClick={() => { onClose(); window.setTimeout(() => window.print(), 50) }}><Printer size={18} aria-hidden /> Print this page</button>
              {onPrintCourse && <button type="button" className={action} onClick={() => { onClose(); onPrintCourse() }}><Printer size={18} aria-hidden /> Print the whole course (A4, with answers)</button>}
              <button type="button" className={action} onClick={reset}><RotateCcw size={18} aria-hidden /> Reset text size, diagrams and reading mode</button>
              <button type="button" className={`${action} text-rose-600 dark:text-rose-400`}
                onClick={() => { if (window.confirm('Reset all layout and preferences (theme, panels, sidebar, display settings, reminder)? Your progress and code are kept.')) { resetPreferences(); window.location.reload() } }}>
                <RotateCcw size={18} aria-hidden /> Reset all preferences
              </button>
            </div>
          </Section>
        </div>
      </div>
    </div>
  )
}

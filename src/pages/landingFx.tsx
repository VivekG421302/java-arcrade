/** Motion for the landing page: the filmed code demo, pointer effects, scroll reveals, hiding header. */
import { MousePointer2, type LucideIcon } from 'lucide-react'
import shots from './demoShots.json'
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'

// Each entry is a real screen of the app, captured by scripts/landing-shots.py, which also records where things are on it.
type Mark = { look: number[]; click: number[] | null; then: number[] }   // boxes and points on a 1280 x 800 screen
export const DEMOS = shots as Record<string, Mark>
const SAYS: Record<string, string[]> = {
  java: ['Write Java beside the lesson', '', 'Unlock it module by module'],
  rust: ['Write Rust beside the lesson', '', 'Unlock it module by module'],
  python: ['Write Python beside the lesson', 'Press Run', 'See the output right here'],
  postgres: ['Write real SQL', 'Press Run', 'Read the result table'],
  gha: ['See your history as a tree', 'Create a branch', 'Watch it appear'],
  mulesoft: ['Edit a real Mule flow', 'Deploy it', 'It is running'],
  devops: ['Follow a guided lab', 'Open FileZilla', 'Move files to your server'],
}
export const ACCENT: Record<string, string> = { java: '#f97316', rust: '#ef4444', postgres: '#3b82f6', mulesoft: '#06b6d4', python: '#eab308', gha: '#a855f7', devops: '#10b981' }

type Step = 'intro' | 'look' | 'point' | 'press' | 'then' | 'outro'
const HOLD: Record<Step, number> = { intro: 1700, look: 2900, point: 1500, press: 500, then: 3200, outro: 1500 }
const MOVE = 'duration-[1100ms] ease-[cubic-bezier(.65,0,.25,1)]'

/** A product film of one course: the whole screen, a close look, one real click, the result. */
export function Demo({ name, title, playing, onDone }: { name: string; title: string; playing: boolean; onDone: () => void }) {
  const { look, click, then } = DEMOS[name]
  const steps: Step[] = click ? ['intro', 'look', 'point', 'press', 'then', 'outro'] : ['intro', 'look', 'then', 'outro']
  const [at, setAt] = useState(0)
  const view = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const step: Step = still() ? 'intro' : steps[at]
  useEffect(() => {
    if (!view.current) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(view.current)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (still() || !playing) return
    const id = setTimeout(() => (at + 1 < steps.length ? setAt(at + 1) : onDone()), HOLD[steps[at]])
    return () => clearTimeout(id)
  }, [at, playing]) // eslint-disable-line react-hooks/exhaustive-deps

  // the camera: resize and move the picture itself (no CSS scale), so the browser always draws from the full-size capture
  const whole = Math.min(size.w / 1280, size.h / 800) * 0.94
  const focus = step === 'look' ? look : step === 'then' ? then : (step === 'point' || step === 'press') && click ? [click[0] - 210, click[1] - 130, 420, 260] : null
  // a phone cannot fit a wide panel legibly: frame 460px of it (the new branch is at the right of the tree)
  const narrow = size.w < 600
  const fw = focus && narrow ? Math.min(focus[2], 460) : focus?.[2] ?? 0
  const fx = focus ? focus[0] + (name === 'gha' ? focus[2] - fw : 0) : 0
  const zoom = focus ? Math.max(whole, Math.min((size.w / fw) * 0.92, (size.h / focus[3]) * 0.88, whole * (narrow ? 4 : 2.6), 1.8)) : whole
  const [cx, cy] = focus ? [fx + fw / 2, focus[1] + focus[3] / 2] : [640, 400]
  // never show past the edge of the screen once it is bigger than the stage
  const place = (view_: number, full: number, c: number) => (full <= view_ ? (view_ - full) / 2 : Math.min(0, Math.max(view_ - full, view_ / 2 - c * zoom)))
  const left = place(size.w, 1280 * zoom, cx), top = place(size.h, 800 * zoom, cy)
  const done = click ? at >= 4 && !still() : false
  const says = SAYS[name]
  const chapter = !click ? (step === 'then' || step === 'outro' ? 2 : 0) : done ? 2 : step === 'point' || step === 'press' ? 1 : 0
  return (
    <div className="absolute inset-0 flex flex-col bg-[#07080b]">
      <div ref={view} className="relative min-h-0 flex-1 overflow-hidden">
        <div className={`absolute overflow-hidden rounded-xl shadow-[0_24px_60px_-12px_rgba(0,0,0,.8)] transition-all ${MOVE}`} style={{ left, top, width: 1280 * zoom, height: 800 * zoom }}>
          {(click ? ['a', 'b'] : ['a']).flatMap((f) => ['light', 'dark'].map((theme) => (
            <img key={f + theme} src={`/landing/hero-${name}-${f}-${theme}.webp`} alt={f === 'a' && theme === 'light' ? `The ${title} screen` : ''} loading="lazy" draggable={false}
              className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${f === 'b' && !done ? 'opacity-0' : ''} ${theme === 'light' ? 'dark:hidden' : 'hidden dark:block'}`} />
          )))}
        </div>
        {click && (
          // same timing as the picture, so the pointer stays on the button while the camera moves
          <span aria-hidden className={`pointer-events-none absolute transition-all ${MOVE} ${step === 'point' || step === 'press' ? 'opacity-100' : 'opacity-0'}`}
            style={{ left: left + click[0] * zoom + (step === 'intro' || step === 'look' ? 140 : 0), top: top + click[1] * zoom + (step === 'intro' || step === 'look' ? 110 : 0) }}>
            {step === 'press' && <span className="absolute -left-6 -top-6 h-12 w-12 animate-ping rounded-full bg-white/70" />}
            <MousePointer2 size={34} className={`relative -ml-1.5 -mt-1.5 fill-white text-slate-900 drop-shadow-lg transition-transform duration-150 ${step === 'press' ? 'scale-75' : ''}`} />
          </span>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-center gap-2 px-3 pb-3 pt-2 text-center">
        <p key={chapter} className="text-base font-bold tracking-tight text-white motion-safe:animate-[fadeIn_.6s] sm:text-2xl">{says[chapter]}</p>
        <span aria-hidden className="flex gap-1.5">
          {steps.map((x, i) => <span key={x} className="h-1 w-8 overflow-hidden rounded-full bg-white/15"><span className={`block h-full origin-left bg-white transition-transform ease-linear ${i <= at ? 'scale-x-100' : 'scale-x-0'}`} style={{ transitionDuration: `${i === at ? HOLD[x] : 200}ms` }} /></span>)}
        </span>
      </div>
    </div>
  )
}

export function useLandingFx(page: RefObject<HTMLDivElement>, stage: RefObject<HTMLDivElement>, setHidden: (v: boolean) => void) {
  useEffect(() => {
    const root = page.current
    if (!root) return
    let last = root.scrollTop
    // feature cards: each pins, then shrinks and dims as the next one slides over it
    const cards = [...root.querySelectorAll<HTMLElement>('.stack')]
    const step = 22
    let tall = 0, base = 0
    // heights are measured only when content or window changes: doing it while scrolling shortens the page
    // for an instant, and the browser then pulls the reader up from the bottom
    const fit = () => {
      cards.forEach((c) => { c.style.minHeight = '' })
      tall = Math.max(0, ...cards.map((c) => c.offsetHeight))
      base = Math.min(40, innerHeight - tall - 16 - step * (cards.length - 1))
      cards.forEach((c, i) => { c.style.minHeight = `${tall}px`; c.style.top = `${base + i * step}px` })
      pile()
    }
    const pile = () => {
      if (still()) return
      let depth = 0   // how many cards are lying on this one, counted from the last card up
      for (let i = cards.length - 2; i >= 0; i--) {
        const top = base + i * step
        depth += Math.min(1, Math.max(0, (top + tall - cards[i + 1].getBoundingClientRect().top) / Math.max(1, tall - step)))
        cards[i].style.scale = `${1 - depth * 0.045}`
        cards[i].style.setProperty('--fade', `${1 - 0.55 ** depth}`)
      }
    }
    const onScroll = () => {
      pile()
      const y = root.scrollTop
      if (Math.abs(y - last) > 6) { setHidden(y > last && y > 90); last = y }
      const box = stage.current, inner = box?.firstElementChild as HTMLElement | null
      if (!box || !inner || still()) return
      const p = Math.min(1, Math.max(0, (innerHeight - box.getBoundingClientRect().top) / (innerHeight * 0.75)))
      inner.style.transform = p === 1 ? '' : `scale(${0.82 + 0.18 * p})`
    }
    onScroll()
    window.addEventListener('resize', fit)
    const sizes = new ResizeObserver(fit)   // text size, fonts, images
    cards.forEach((c) => [...c.children].forEach((child) => sizes.observe(child)))
    fit()
    root.addEventListener('scroll', onScroll, { passive: true })
    if (still()) return () => { root.removeEventListener('scroll', onScroll); window.removeEventListener('resize', fit); sizes.disconnect() }
    // one pointer handler: the card's light follows the mouse and the card tips towards it
    let pulled: HTMLElement | null = null
    const aim = (e: PointerEvent) => {
      const el = (e.target as Element).closest<HTMLElement>('.glow')
      if (pulled && pulled !== el) { pulled.style.rotate = ''; pulled.style.removeProperty('--x'); pulled.style.removeProperty('--y'); pulled = null }
      if (!el) return
      const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
      el.style.setProperty('--x', `${x}px`); el.style.setProperty('--y', `${y}px`)
      if (e.pointerType !== 'mouse') return
      const dx = x / r.width - 0.5, dy = y / r.height - 0.5
      if (!el.classList.contains('stack')) el.style.rotate = `${-dy} ${dx} 0 7deg`
      pulled = el
    }
    root.addEventListener('pointermove', aim); root.addEventListener('pointerdown', aim)
    const seen = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.setAttribute('data-reveal', 'in'); seen.unobserve(e.target) }
    }), { root, rootMargin: '0px 0px -8% 0px' })
    root.querySelectorAll('[data-reveal]').forEach((el) => seen.observe(el))
    return () => { window.removeEventListener('resize', fit); sizes.disconnect(); seen.disconnect(); root.removeEventListener('scroll', onScroll); root.removeEventListener('pointermove', aim); root.removeEventListener('pointerdown', aim) }
  }, [page, stage, setHidden])
}

/** The footer word. The course icons pop out from behind it when it comes into view. */
export function Blast({ items }: { items: { key: string; icon: LucideIcon; name: string }[] }) {
  const [boom, setBoom] = useState(false)
  // A fresh random burst each time: one slice of the half circle per icon, so they never bunch up.
  const scatter = () => {
    const near = Math.random() < 0.5 ? 0 : 1
    return items.map((_, i) => {
      const a = Math.PI * (1 - (i + 0.2 + Math.random() * 0.6) / items.length)
      const r = (i + near) % 2 ? 0.45 + Math.random() * 0.2 : 0.8 + Math.random() * 0.2
      return { x: Math.cos(a) * r * 45, k: Math.sin(a) * r, turn: Math.round(Math.random() * 50 - 25), wait: Math.round(Math.random() * 180) }
    })
  }
  const [spots, setSpots] = useState(scatter)
  const [tip, setTip] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Out at the very bottom; a short scroll up sends them back behind the word while it is still on screen.
    const root = box.current?.closest('.landing')
    if (!root) return
    const check = () => {
      const left = root.scrollHeight - root.scrollTop - root.clientHeight
      setBoom((was) => left < (was ? 90 : 30))
      if (left >= 90) setTip('')
    }
    check()
    root.addEventListener('scroll', check, { passive: true })
    // a new scatter only once the block is out of sight, so icons never jump while you watch them
    const whole = new IntersectionObserver(([e]) => { if (!e.isIntersecting) setSpots(scatter()) })
    if (box.current) whole.observe(box.current)
    return () => { root.removeEventListener('scroll', check); whole.disconnect() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={box} data-boom={boom} className="blast relative select-none pt-[calc(var(--h)+5rem)] text-center">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 text-slate-500 dark:text-slate-400">
        {items.map(({ key, icon: Icon, name }, i) => {
          const s = spots[i] ?? { x: 0, k: 0.5, turn: 0, wait: 0 }
          const side = s.x > 25 ? 'right-0' : s.x < -25 ? 'left-0' : 'left-1/2 -translate-x-1/2'   // keeps edge labels on screen
          return (
            <span key={key} role="img" aria-label={name} tabIndex={0} onPointerEnter={() => setTip(key)} onPointerLeave={() => setTip('')} onFocus={() => setTip(key)} onBlur={() => setTip('')} onClick={() => setTip(key)} className="rocket pointer-events-auto rounded-lg hover:z-20 focus:z-20" style={{ '--x': `${s.x}vw`, '--k': s.k, '--turn': `${s.turn}deg`, '--d': `${s.wait}ms` } as CSSProperties}>
              <span className={`block h-full w-full transition-transform duration-300 ease-out motion-reduce:transition-none ${tip === key ? 'scale-125' : ''}`}><Icon size="100%" strokeWidth={1.4} aria-hidden /></span>
              <span aria-hidden style={{ rotate: `${-s.turn}deg` }} className={`pointer-events-none absolute bottom-full mb-2 whitespace-nowrap rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white shadow-lg transition duration-200 dark:bg-white dark:text-slate-900 ${side} ${tip === key ? 'opacity-100' : 'translate-y-1 opacity-0'}`}>{name}</span>
            </span>
          )
        })}
      </div>
      <p aria-hidden className="pointer-events-none relative z-10 bg-gradient-to-b from-slate-700 to-slate-400 bg-clip-text text-[15vw] font-black leading-none tracking-tighter text-transparent dark:from-slate-100 dark:to-slate-600">RUN IT<span className="ml-[0.06em] inline-block aspect-square w-[0.19em] rounded-full bg-slate-400 dark:bg-slate-600" /></p>
    </div>
  )
}

/** Lets the moving feature strip be dragged: it scrubs the same CSS animation, so the loop stays endless. */
export function useDragLoop(ref: RefObject<HTMLUListElement>) {
  useEffect(() => {
    const row = ref.current
    if (!row || still()) return
    let from: { x: number; t: number; anim: Animation } | null = null
    const down = (e: PointerEvent) => {
      const anim = row.getAnimations()[0]
      if (!anim || e.button !== 0) return
      from = { x: e.clientX, t: Number(anim.currentTime ?? 0), anim }
      row.setPointerCapture(e.pointerId)
      row.classList.add('dragging')   // CSS pauses it; calling anim.play() would override the hover pause
    }
    const move = (e: PointerEvent) => {
      if (!from) return
      const d = Number(from.anim.effect?.getTiming().duration)
      // one loop moves half the row (the two copies are identical)
      const t = from.t - ((e.clientX - from.x) / (row.scrollWidth / 2)) * d
      from.anim.currentTime = ((t % d) + d) % d
    }
    const up = () => { from = null; row.classList.remove('dragging') }
    row.addEventListener('pointerdown', down); row.addEventListener('pointermove', move)
    row.addEventListener('pointerup', up); row.addEventListener('pointercancel', up)
    return () => { row.removeEventListener('pointerdown', down); row.removeEventListener('pointermove', move); row.removeEventListener('pointerup', up); row.removeEventListener('pointercancel', up) }
  }, [ref])
}

export function still() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches }

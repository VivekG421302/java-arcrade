/** Motion for the landing page: pointer effects, scroll reveals, hiding header. */
import { type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'

export const ACCENT: Record<string, string> = { java: '#f97316', rust: '#ef4444', postgres: '#3b82f6', mulesoft: '#06b6d4', python: '#eab308', gha: '#a855f7', devops: '#10b981' }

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

/** The footer word. The course icons pop out in front of it when it comes into view. */
export function Blast({ items }: { items: { key: string; icon: LucideIcon; name: string }[] }) {
  const [boom, setBoom] = useState(false)
  const [spots, setSpots] = useState<{ x: number; y: number; turn: number; wait: number }[]>([])
  const word = useRef<HTMLParagraphElement>(null)
  const [tip, setTip] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Out at the very bottom; a short scroll up tucks them away again while it is still on screen.
    const root = box.current?.closest('.landing')
    if (!root) return
    const check = () => {
      const left = root.scrollHeight - root.scrollTop - root.clientHeight
      setBoom((was) => left < (was ? 90 : 30))
      if (left >= 90) setTip('')
    }
    check()
    root.addEventListener('scroll', check, { passive: true })
    // Natural scatter, measured in px: random spots that stay on screen, never lower than the bottom of the letters,
    // clear of the word, and apart from each other. x is from the centre, y is up from the bottom of the block.
    const scatter = () => {
      const el = box.current, p = word.current
      if (!el || !p) return
      const text = document.createRange()
      text.selectNodeContents(p)
      const size = Math.min(56, Math.max(28, innerWidth * 0.045)), em = parseFloat(getComputedStyle(p).fontSize)
      const foot = el.getBoundingClientRect().bottom, line = p.getBoundingClientRect()
      const low = foot - line.bottom + em * 0.12, top = foot - line.top - em * 0.12   // the letters' bottom and top
      const wide = text.getBoundingClientRect().width / 2 + size * 0.7
      const side = root.clientWidth / 2 - size / 2 - 12
      // how far below the screen's top the block's bottom is once scrolled to the end
      const under = root.scrollHeight - (el.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop) - el.offsetHeight
      const high = Math.max(top + size * 2, Math.min(el.offsetHeight, root.clientHeight - under - 12) - size)
      const placed: { x: number; y: number }[] = []
      for (let i = 0; i < items.length; i++) {
        let best = { x: 0, y: high }, room = -1
        for (let t = 0; t < 80 && room < size * 2.2; t++) {
          const c = { x: (Math.random() * 2 - 1) * side, y: low + Math.random() * (high - low) }
          if (Math.abs(c.x) < wide && c.y < top + size * 0.3) continue   // on the word
          const gap = Math.min(Infinity, ...placed.map((q) => Math.hypot(q.x - c.x, q.y - c.y)))
          if (gap > room) { best = c; room = gap }
        }
        placed.push(best)
      }
      setSpots(placed.map((q) => ({ ...q, turn: Math.round(Math.random() * 50 - 25), wait: Math.round(Math.random() * 180) })))
    }
    scatter()
    document.fonts.ready.then(scatter)
    window.addEventListener('resize', scatter)
    // a new scatter only once the block is out of sight, so icons never jump while you watch them
    const whole = new IntersectionObserver(([e]) => { if (!e.isIntersecting) scatter() })
    if (box.current) whole.observe(box.current)
    return () => { window.removeEventListener('resize', scatter); root.removeEventListener('scroll', check); whole.disconnect() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={box} data-boom={boom} className="blast relative select-none pt-[calc(var(--h)+5rem)] text-center">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 text-slate-600 dark:text-slate-300">
        {items.map(({ key, icon: Icon, name }, i) => {
          const s = spots[i] ?? { x: 0, y: 0, turn: 0, wait: 0 }
          const side = s.x > innerWidth / 4 ? 'right-0' : s.x < -innerWidth / 4 ? 'left-0' : 'left-1/2 -translate-x-1/2'   // keeps edge labels on screen
          return (
            <span key={key} role="img" aria-label={name} tabIndex={0} onPointerEnter={() => setTip(key)} onPointerLeave={() => setTip('')} onFocus={() => setTip(key)} onBlur={() => setTip('')} onClick={() => setTip(key)} className="rocket pointer-events-auto rounded-lg hover:z-20 focus:z-20" style={{ '--x': `${s.x}px`, '--y': `${s.y}px`, '--turn': `${s.turn}deg`, '--d': `${s.wait}ms` } as CSSProperties}>
              <span className={`block h-full w-full transition-transform duration-300 ease-out motion-reduce:transition-none ${tip === key ? 'scale-125' : ''}`}><Icon size="100%" strokeWidth={1.4} aria-hidden /></span>
              <span aria-hidden style={{ rotate: `${-s.turn}deg` }} className={`pointer-events-none absolute bottom-full mb-2 whitespace-nowrap rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white shadow-lg transition duration-200 dark:bg-white dark:text-slate-900 ${side} ${tip === key ? 'opacity-100' : 'translate-y-1 opacity-0'}`}>{name}</span>
            </span>
          )
        })}
      </div>
      <p ref={word} aria-hidden className="pointer-events-none relative z-10 bg-gradient-to-b from-slate-700 to-slate-400 bg-clip-text text-[15vw] font-black leading-none tracking-tighter text-transparent dark:from-slate-100 dark:to-slate-600">RUN IT<span className="ml-[0.06em] inline-block aspect-square w-[0.19em] rounded-full bg-slate-400 dark:bg-slate-600" /></p>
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

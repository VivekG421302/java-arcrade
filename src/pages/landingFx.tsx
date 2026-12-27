/** Motion for the landing page: the filmed code demo, pointer effects, scroll reveals, hiding header. */
import { BookOpen, type LucideIcon, Check, MousePointer2, Play } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'

// Scripted, not executed: keep every output exactly what the code would print. A course without an entry just shows its screenshot.
type Script = { file: string; code: string; out: string }
export const DEMOS: Record<string, Script> = {
  java: { file: 'Main.java', code: 'public class Main {\n  public static void main(String[] args) {\n    int total = 0;\n    for (int i = 1; i <= 5; i++) total += i;\n    System.out.println("Total: " + total);\n  }\n}', out: '$ javac Main.java && java Main\nTotal: 15' },
  rust: { file: 'main.rs', code: 'fn main() {\n    let nums = [1, 2, 3, 4, 5];\n    let total: i32 = nums.iter().sum();\n    println!("Total: {total}");\n}', out: '$ rustc main.rs && ./main\nTotal: 15' },
  postgres: { file: 'query.sql', code: "CREATE TABLE city (name text, people int);\nINSERT INTO city VALUES\n  ('Thane', 1841488),\n  ('Mumbai', 12442373);\nSELECT name FROM city\nORDER BY people DESC;", out: '$ psql -f query.sql\n  name\n Mumbai\n Thane' },
  mulesoft: { file: 'transform.dwl', code: '%dw 2.0\noutput application/json\n---\n{\n  total: sum([1, 2, 3, 4, 5])\n}', out: '{\n  "total": 15\n}' },
  python: { file: 'main.py', code: 'nums = [1, 2, 3, 4, 5]\ntotal = sum(nums)\nprint("Total:", total)', out: '$ python main.py\nTotal: 15' },
  gha: { file: 'terminal', code: 'git switch -c feature/login\ngit commit --allow-empty -m "Add login"\ngit switch main\ngit merge feature/login', out: "Switched to a new branch 'feature/login'\nSwitched to branch 'main'\nFast-forward" },
  devops: { file: 'terminal', code: 'mvn clean package\nscp target/app.jar me@server:/opt/app/\nssh me@server\njava -jar /opt/app/app.jar', out: '[INFO] BUILD SUCCESS\napp.jar  100%\nStarted Application' },
}


export const ACCENT: Record<string, string> = { java: '#f97316', rust: '#ef4444', postgres: '#3b82f6', mulesoft: '#06b6d4', python: '#eab308', gha: '#a855f7', devops: '#10b981' }

// where the camera looks in each shot: [x, y, zoom], as fractions of the scene
const SHOTS = { wide: [0.5, 0.5, 1], code: [0.5, 0.36, 1.45], run: [0.9, 0.08, 1.9], out: [0.3, 0.86, 1.5] }

/** One take: wide shot, zoom in while typing, cursor presses Run, zoom to the output, pull back. */
export function Demo({ name, title, playing, onDone }: { name: string; title: string; playing: boolean; onDone: () => void }) {
  const { file, code, out } = DEMOS[name]
  const lines = out.split('\n')
  const typed = 20 + Math.ceil(code.length / 2), pressed = typed + 24, printed = pressed + 14 + lines.length * 8, end = printed + 55
  const [t, setT] = useState(() => (still() ? printed + 30 : 0))
  useEffect(() => {
    if (still() || !playing) return
    if (t >= end) { onDone(); return }
    const id = setTimeout(() => setT(t + 1), 40)
    return () => clearTimeout(id)
  }, [t, playing]) // eslint-disable-line react-hooks/exhaustive-deps
  const shot = still() || t < 20 || t >= printed + 20 ? 'wide' : t < typed ? 'code' : t < pressed + 8 ? 'run' : 'out'
  const [sx, y, sk] = SHOTS[shot as keyof typeof SHOTS]
  // text is left aligned: with no sidebar (phones) keep the camera on the left edge
  const x = window.innerWidth < 640 && (shot === 'code' || shot === 'out') ? 0.3 : sx
  const k = window.innerWidth < 640 && shot !== 'run' ? Math.min(sk, 1.15) : sk
  const at = (v: number) => Math.min(0, Math.max(1 - k, 0.5 - v * k)) * 100
  const panel = (on: boolean) => `rounded-xl border p-3 transition duration-700 ${shot === 'wide' ? 'border-white/10' : on ? 'border-white/30 bg-white/[0.03]' : 'border-white/5 opacity-30 blur-[1px]'}`
  const shown = Math.max(0, Math.floor((t - pressed - 14) / 8) + 1)
  return (
    <div aria-hidden className={`${!still() && t > end - 14 ? 'opacity-0' : 'opacity-100'} transition-opacity duration-500 absolute inset-0 overflow-hidden bg-[#0b0d12] text-left font-mono text-[11px] leading-relaxed text-slate-200 sm:text-sm`}>
      <div className="absolute inset-0 flex origin-top-left flex-col gap-2 p-2 transition-transform duration-[900ms] ease-[cubic-bezier(.7,0,.2,1)] sm:p-4" style={{ transform: `translate(${at(x)}%, ${at(y)}%) scale(${k})` }}>
        <div className={`${panel(shot === 'run')} flex items-center justify-between !py-1.5`}>
          <span className="font-sans font-semibold">{title} <span className="ml-2 font-mono font-normal text-slate-400">{file}</span></span>
          <span className={`relative inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-1 font-sans font-semibold transition-transform ${t >= pressed && t < pressed + 6 ? 'scale-75' : ''}`}>
            <Play size={12} /> Run{t >= pressed && t < pressed + 14 && <span className="absolute inset-0 animate-ping rounded-lg bg-emerald-400/70" />}
          </span>
        </div>
        <div className="flex min-h-0 flex-1 gap-2">
          <div className={`${panel(false)} hidden w-1/5 space-y-2 sm:block`}><BookOpen size={16} className="text-[color:var(--c)]" />{[90, 70, 80, 55, 75].map((w, i) => <span key={i} className="block h-2 rounded bg-white/15" style={{ width: `${w}%` }} />)}</div>
          <pre className={`${panel(shot === 'code')} min-w-0 flex-1 overflow-hidden whitespace-pre-wrap`}>{code.slice(0, Math.max(0, t - 20) * 2 + (still() ? code.length : 0))}<span className="animate-pulse text-[color:var(--c)]">▍</span></pre>
        </div>
        <pre className={`${panel(shot === 'out')} min-h-[30%] whitespace-pre-wrap text-emerald-300`}>{shown ? lines.slice(0, shown).join('\n') : t > pressed ? 'Running…' : ''}{t >= printed && <span className="ml-3 inline-flex animate-[pop_.4s] items-center gap-1 rounded-full bg-emerald-500 px-2 font-sans text-xs font-bold text-slate-950"><Check size={12} /> Done</span>}</pre>
      </div>
      {!still() && (
        <MousePointer2 size={30} className={`absolute fill-white text-slate-900 transition-all duration-700 ${t > typed - 8 && t < pressed + 12 ? 'opacity-100' : 'opacity-0'}`} style={t > typed ? { left: `${at(0.93) + 93 * k}%`, top: `${at(0.07) + 7 * k}%` } : { left: '55%', top: '60%' }} />
      )}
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
    const pile = () => {
      // equal heights and one shared base keep every covered card's top edge showing, even on a short window
      cards.forEach((c) => { c.style.minHeight = '' })
      const tall = Math.max(0, ...cards.map((c) => c.offsetHeight)), step = 22
      const base = Math.min(40, innerHeight - tall - 16 - step * (cards.length - 1))
      cards.forEach((c, i) => { c.style.minHeight = `${tall}px`; c.style.top = `${base + i * step}px` })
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
      inner.style.transform = p === 1 ? '' : `perspective(1200px) rotateX(${(1 - p) * 16}deg) scale(${0.78 + 0.22 * p})`
    }
    onScroll()
    window.addEventListener('resize', pile)
    root.addEventListener('scroll', onScroll, { passive: true })
    if (still()) return () => { root.removeEventListener('scroll', onScroll); window.removeEventListener('resize', pile) }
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
    return () => { window.removeEventListener('resize', pile); seen.disconnect(); root.removeEventListener('scroll', onScroll); root.removeEventListener('pointermove', aim); root.removeEventListener('pointerdown', aim) }
  }, [page, stage, setHidden])
}

/** The footer word. The course icons pop out from behind it when it comes into view. */
export function Blast({ items }: { items: { key: string; icon: LucideIcon; name: string }[] }) {
  const ref = useRef<HTMLParagraphElement>(null)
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
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Burst when the word is in view. Re-arm only when the whole block has left, so icons never vanish in sight.
    const word = new IntersectionObserver(([e]) => { if (e.intersectionRatio >= 0.9) setBoom(true) }, { threshold: [0, 0.9] })
    const whole = new IntersectionObserver(([e]) => { if (!e.isIntersecting) { setBoom(false); setSpots(scatter()) } })
    if (ref.current) word.observe(ref.current)
    if (box.current) whole.observe(box.current)
    return () => { word.disconnect(); whole.disconnect() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={box} data-boom={boom} className="blast relative select-none pt-[calc(var(--h)+5rem)] text-center">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 text-slate-500 dark:text-slate-400">
        {items.map(({ key, icon: Icon, name }, i) => {
          const s = spots[i] ?? { x: 0, k: 0.5, turn: 0, wait: 0 }
          const side = s.x > 25 ? 'right-0' : s.x < -25 ? 'left-0' : 'left-1/2 -translate-x-1/2'   // keeps edge labels on screen
          return (
            <span key={key} role="img" aria-label={name} tabIndex={0} className="rocket group pointer-events-auto rounded-lg hover:z-20 focus:z-20" style={{ '--x': `${s.x}vw`, '--k': s.k, '--turn': `${s.turn}deg`, animationDelay: `${s.wait}ms` } as CSSProperties}>
              <span className="block h-full w-full transition-transform duration-300 ease-out group-hover:scale-125 group-focus:scale-125 motion-reduce:transition-none"><Icon size="100%" strokeWidth={1.4} aria-hidden /></span>
              <span aria-hidden style={{ rotate: `${-s.turn}deg` }} className={`pointer-events-none absolute bottom-full mb-2 translate-y-1 whitespace-nowrap rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white opacity-0 shadow-lg transition duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus:translate-y-0 group-focus:opacity-100 dark:bg-white dark:text-slate-900 ${side}`}>{name}</span>
            </span>
          )
        })}
      </div>
      <p ref={ref} aria-hidden className="relative z-10 bg-gradient-to-b from-slate-700 to-slate-400 bg-clip-text text-[15vw] font-black leading-none tracking-tighter text-transparent dark:from-slate-100 dark:to-slate-600">RUN IT<span className="ml-[0.06em] inline-block aspect-square w-[0.19em] rounded-full bg-slate-400 dark:bg-slate-600" /></p>
    </div>
  )
}

export function still() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches }

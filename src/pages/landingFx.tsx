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
    <div aria-hidden className="absolute inset-0 overflow-hidden bg-[#0b0d12] text-left font-mono text-[11px] leading-relaxed text-slate-200 sm:text-sm">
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
      {!still() && t > typed - 8 && t < pressed + 12 && (
        <MousePointer2 size={30} className="absolute fill-white text-slate-900 transition-all duration-700" style={t > typed ? { left: `${at(0.93) + 93 * k}%`, top: `${at(0.07) + 7 * k}%` } : { left: '55%', top: '60%' }} />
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
      // a card taller than the screen gets a negative top, so its lower half is seen before it pins
      const tops = cards.map((c, i) => Math.min(40 + i * 22, innerHeight - c.offsetHeight - 16))
      cards.forEach((c, i) => { c.style.top = `${tops[i]}px` })
      if (still()) return
      let depth = 0   // how many cards are lying on this one, counted from the last card up
      for (let i = cards.length - 2; i >= 0; i--) {
        const gap = tops[i + 1] - tops[i], travel = Math.max(1, cards[i].offsetHeight - gap)
        depth += Math.min(1, Math.max(0, (tops[i] + cards[i].offsetHeight - cards[i + 1].getBoundingClientRect().top) / travel))
        cards[i].style.scale = `${1 - depth * 0.06}`
        cards[i].style.filter = depth ? `brightness(${1 - depth * 0.14})` : ''
      }
    }
    const onScroll = () => {
      pile()
      const y = root.scrollTop
      if (Math.abs(y - last) > 6) { setHidden(y > last && y > 90); last = y }
      const box = stage.current, inner = box?.firstElementChild as HTMLElement | null
      if (!box || !inner || still()) return
      const p = Math.min(1, Math.max(0, (innerHeight - box.getBoundingClientRect().top) / (innerHeight * 0.75)))
      inner.style.transform = p === 1 ? '' : `perspective(1200px) rotateX(${(1 - p) * 16}deg) scale(${0.82 + 0.18 * p})`
    }
    onScroll()
    window.addEventListener('resize', pile)
    root.addEventListener('scroll', onScroll, { passive: true })
    if (still()) return () => { root.removeEventListener('scroll', onScroll); window.removeEventListener('resize', pile) }
    // one pointer handler: cards light up and tip under the mouse, buttons lean towards it, clicks ripple from the spot
    let pulled: HTMLElement | null = null
    const aim = (e: PointerEvent) => {
      const el = (e.target as Element).closest<HTMLElement>('.glow, .btn')
      if (pulled && pulled !== el) { pulled.style.translate = ''; pulled.style.rotate = ''; pulled = null }
      if (!el) return
      const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
      el.style.setProperty('--x', `${x}px`); el.style.setProperty('--y', `${y}px`)
      if (e.pointerType !== 'mouse') return
      const dx = x / r.width - 0.5, dy = y / r.height - 0.5
      if (el.classList.contains('btn')) el.style.translate = `${dx * 12}px ${dy * 10}px`
      else el.style.rotate = `${-dy} ${dx} 0 7deg`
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

/** The footer word. When it comes into view the course icons burst out from behind it, and again on each return. */
export function Blast({ items }: { items: { key: string; icon: LucideIcon }[] }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [boom, setBoom] = useState(false)
  useEffect(() => {
    // watch the word itself (not the space above it); re-arm only once it has left, so it never flickers
    const io = new IntersectionObserver(([e]) => { if (e.intersectionRatio >= 0.9) setBoom(true); else if (!e.isIntersecting) setBoom(false) }, { threshold: [0, 0.9] })
    if (ref.current) io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  return (
    <div aria-hidden data-boom={boom} className="blast relative select-none pt-48 text-center md:pt-64">
      <div className="pointer-events-none absolute inset-x-0 bottom-[6vw]">
        <span className="shock" />
        {Array.from({ length: 28 }, (_, i) => {
          const a = Math.PI * (0.04 + 0.92 * (i / 27)), d = 18 + ((i * 13) % 27)
          return <span key={i} className="spark" style={{ '--x': `${Math.cos(a) * d * 1.6}vw`, '--y': `${-Math.sin(a) * d * 8}px`, background: Object.values(ACCENT)[i % 7] } as CSSProperties} />
        })}
        {items.map(({ key, icon: Icon }, i) => {
          const a = Math.PI * (1 - (i + 0.5) / items.length)   // fan from left to right over the word
          const style = { '--x': `${Math.cos(a) * 42}vw`, '--k': Math.sin(a), '--r': `${(i - (items.length - 1) / 2) * 9}deg`, '--c': ACCENT[key] ?? '#0ea5e9', animationDelay: `${i * 45}ms` } as CSSProperties
          return <span key={key} className="rocket" style={style}><span style={{ animationDelay: `${1.2 + i * 0.2}s` }}><Icon size="100%" strokeWidth={1.5} /></span></span>
        })}
      </div>
      <p ref={ref} className="word relative z-10 whitespace-pre text-[15vw] font-black leading-none tracking-tighter">
        {[...'RUN IT.'].map((ch, i) => (
          <span key={i} style={{ '--d': `${i * 80}ms` } as CSSProperties} className="inline-block origin-bottom bg-gradient-to-b from-slate-700 to-slate-400 bg-clip-text text-transparent dark:from-slate-100 dark:to-slate-600">{ch}</span>
        ))}
      </p>
    </div>
  )
}

export function still() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches }

/**
 * The hero demo: one app window that never reloads. A pointer types a line, runs it, then uses the course switcher
 * to move on. Scripted, not executed: keep every output exactly what the code would print.
 * Everything sits at fixed spots on a 1280 x 800 screen, so the camera and pointer cannot miss.
 */
import { Check, ChevronDown, Loader2, MousePointer2, Play, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { COURSES, type CourseId } from '../lib/content'
import { STAGE_CATALOG } from '../courses/devops/data/catalog'

// code = what is already there, type = what the pointer types, load = shown while running
type Script = { file: string; code: string; type: string; load: string; out: string }
export const DEMOS: Record<string, Script> = {
  java: { file: 'Main.java', code: 'public class Main {\n  public static void main(String[] args) {\n    int total = 0;\n    for (int i = 1; i <= 5; i++) total += i;\n    ', type: 'System.out.println("Total: " + total);\n  }\n}', load: 'Compiling Main.java', out: '$ javac Main.java && java Main\nTotal: 15' },
  rust: { file: 'main.rs', code: 'fn main() {\n    let nums = [1, 2, 3, 4, 5];\n    let total: i32 = nums.iter().sum();\n    ', type: 'println!("Total: {total}");\n}', load: 'Compiling main.rs', out: '$ rustc main.rs && ./main\nTotal: 15' },
  postgres: { file: 'query.sql', code: "CREATE TABLE city (name text, people int);\nINSERT INTO city VALUES\n  ('Thane', 1841488), ('Mumbai', 12442373);\n", type: 'SELECT name FROM city\nORDER BY people DESC;', load: 'Running query', out: '$ psql -f query.sql\n  name\n--------\n Mumbai\n Thane' },
  mulesoft: { file: 'transform.dwl', code: '%dw 2.0\noutput application/json\n---\n{\n  ', type: 'total: sum([1, 2, 3, 4, 5])\n}', load: 'Running transform', out: '{\n  "total": 15\n}' },
  python: { file: 'main.py', code: 'nums = [1, 2, 3, 4, 5]\ntotal = sum(nums)\n', type: 'print("Total:", total)', load: 'Starting Python', out: '$ python main.py\nTotal: 15' },
  gha: { file: 'terminal', code: 'git switch -c feature/login\ngit commit --allow-empty -m "Add login"\ngit switch main\n', type: 'git merge feature/login', load: 'Merging', out: 'Updating branch main\nFast-forward' },
  devops: { file: 'terminal', code: 'mvn clean package\nscp target/app.jar me@server:/opt/app/\nssh me@server\n', type: 'java -jar /opt/app/app.jar', load: 'Starting the application', out: '[INFO] BUILD SUCCESS\napp.jar  100%\nStarted Application' },
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const STEPS = ['intro', 'arrive', 'focus', 'type', 'aim', 'press', 'load', 'out', 'switch', 'menu', 'pick', 'choose'] as const
const HOLD = [1000, 1100, 350, 500, 1100, 350, 1500, 2300, 1100, 700, 900, 350]
const EASE = 'duration-[1000ms] ease-[cubic-bezier(.6,0,.2,1)]'
const WORDS = /("[^"]*"|'[^']*'|\b(?:public|class|static|void|int|for|fn|let|print|println|SELECT|FROM|ORDER|BY|CREATE|TABLE|INSERT|INTO|VALUES|DESC|git|mvn|scp|ssh|java)\b|\b\d+\b)/g
const paint = (text: string): ReactNode => text.split(WORDS).map((w, i) => (i % 2 ? <span key={i} className={/^["']/.test(w) ? 'text-orange-300' : /^\d/.test(w) ? 'text-emerald-300' : 'text-sky-400'}>{w}</span> : w))

const box = (x: number, y: number, w: number, h: number) => ({ left: x, top: y, width: w, height: h })
export type FilmItem = { key: string; name: string; icon: LucideIcon }

export function Film({ items, at, playing, onNext }: { items: FilmItem[]; at: number; playing: boolean; onNext: () => void }) {
  const now = items[at], next = items[(at + 1) % items.length]
  const { file, code, type, load, out } = DEMOS[now.key]
  const view = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [saved, setState] = useState({ key: now.key, i: 0, n: 0 })
  const state = saved.key === now.key ? saved : { key: now.key, i: 0, n: 0 }   // a new course starts its own scene
  const step = still() ? 'out' : STEPS[state.i]
  const past = (s: (typeof STEPS)[number]) => still() || state.i >= STEPS.indexOf(s)
  useEffect(() => {
    if (!view.current) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(view.current)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (still() || !playing) return
    const typing = STEPS[state.i] === 'type' && state.n < type.length
    const id = setTimeout(() => {
      if (typing) setState({ ...state, n: state.n + 1 })
      else if (state.i + 1 < STEPS.length) setState({ ...state, i: state.i + 1 })
      else onNext()
    }, typing ? 45 + (state.n % 4) * 20 : HOLD[state.i])   // uneven, like a person typing
    return () => clearTimeout(id)
  }, [state.i, state.n, state.key, playing]) // eslint-disable-line react-hooks/exhaustive-deps

  const modules = now.key === 'devops' ? STAGE_CATALOG.map((s) => s.title) : COURSES[now.key as CourseId].phases.map((p) => p.title)
  const before = code.split('\n')
  const line = { x: 440 + before[before.length - 1].length * 12, y: 94 + (before.length - 1) * 34 }   // where typing starts
  const row = (i: number) => 92 + i * 46
  // camera: what each step looks at, and where the pointer is
  const view_: Record<string, number[] | null> = { intro: null, out: [388, 490, 640, 300] }
  const shot = view_[step] !== undefined ? view_[step]
    : ['arrive', 'focus', 'type'].includes(step) ? [388, Math.max(60, line.y - 170), 660, 340]
    : step === 'aim' || step === 'press' ? [860, 0, 420, 240] : step === 'load' ? [388, 490, 640, 300] : [0, 0, 620, 460]
  const point: Record<string, [number, number]> = {
    intro: [760, 520], arrive: [line.x + 6, line.y], focus: [line.x + 6, line.y], type: [line.x + 380, line.y + 80], aim: [1204, 36], press: [1204, 36],
    load: [1080, 560], out: [900, 640], switch: [150, 36], menu: [150, 36], pick: [170, row((at + 1) % items.length)], choose: [170, row((at + 1) % items.length)],
  }
  const wide = Math.min(size.w / 1280, size.h / 800) * 0.95
  const s = shot ? Math.max(wide, Math.min((size.w / shot[2]) * 0.96, (size.h / shot[3]) * 0.96, 1.7)) : wide
  const place = (view: number, full: number, centre: number) => (full <= view ? (view - full) / 2 : Math.min(0, Math.max(view - full, view / 2 - centre * s)))
  const tx = place(size.w, 1280 * s, shot ? shot[0] + shot[2] / 2 : 640), ty = place(size.h, 800 * s, shot ? shot[1] + shot[3] / 2 : 400)
  const [px, py] = point[step]
  const click = step === 'focus' || step === 'press' || step === 'menu' || step === 'choose'
  const typed = past('aim') ? type : step === 'type' ? type.slice(0, state.n) : ''
  const chapter = still() ? 2 : past('switch') ? 3 : past('out') ? 2 : past('aim') ? 1 : 0
  return (
    <div className="absolute inset-0 flex flex-col bg-[#07080b] text-left">
      <div ref={view} aria-hidden className="relative min-h-0 flex-1 overflow-hidden">
        {size.w > 0 && (
          // drawn at double size and scaled down, so text stays sharp however close the camera goes
          <div className={`absolute left-0 top-0 origin-top-left transition-transform ${EASE}`} style={{ transform: `translate(${tx}px, ${ty}px) scale(${s / 2})` }}>
            <div className="relative overflow-hidden rounded-2xl bg-[#0f1115] text-slate-200 ring-1 ring-white/10" style={{ width: 1280, height: 800, zoom: 2 }}>
              <div className="absolute rounded-2xl bg-[#171920]" style={box(10, 10, 360, 780)} />
              <div className="absolute rounded-2xl bg-[#1d2028]" style={box(380, 10, 890, 476)} />
              <div className="absolute rounded-2xl bg-[#171920]" style={box(380, 496, 890, 294)} />
              <div className={`absolute flex items-center justify-center gap-2 rounded-lg text-lg font-semibold ${past('switch') && !still() ? 'bg-white/10' : ''}`} style={box(70, 18, 230, 36)}><now.icon size={18} />{now.name}<ChevronDown size={16} /></div>
              <div key={now.key} className="motion-safe:animate-[fadeIn_.7s]">
                <p className="absolute text-[34px] font-extrabold leading-tight" style={box(32, 78, 320, 90)}>{now.name}</p>
                {modules.slice(0, 8).map((m, i) => <p key={m} className={`absolute truncate border-t border-white/10 pt-4 text-[17px] ${i ? 'text-slate-500' : 'font-semibold'}`} style={box(32, 190 + i * 66, 316, 66)}>{m}</p>)}
                <p className="absolute text-center text-[17px] text-slate-400" style={box(520, 24, 480, 26)}>{file}</p>
                <pre className="absolute font-mono text-[20px] leading-[34px]" style={{ left: 440, top: 77 }}>{paint(code + typed)}{!past('aim') && <span className="ml-px inline-block h-6 w-0.5 translate-y-1 animate-pulse bg-white" />}</pre>
                <pre className="absolute font-mono text-[17px] leading-[34px] text-slate-600" style={{ left: 398, top: 77 }}>{Array.from({ length: (code + type).split('\n').length }, (_, i) => i + 1).join('\n')}</pre>
                <p className="absolute text-[15px] text-slate-500" style={box(404, 510, 200, 22)}>Terminal</p>
                {step === 'load' && (
                  <div className="absolute font-mono text-[19px] text-slate-300" style={box(404, 548, 560, 90)}>
                    <p className="flex items-center gap-3"><Loader2 size={20} className="animate-spin text-emerald-400" />{load}…</p>
                    <span className="mt-4 block h-1.5 w-96 overflow-hidden rounded-full bg-white/10"><span className="block h-full origin-left animate-[load_1.4s_cubic-bezier(.3,.6,.4,1)_both] bg-emerald-500" /></span>
                  </div>
                )}
                {past('out') && out.split('\n').map((l, i) => <pre key={i} className="absolute font-mono text-[19px] text-emerald-300 motion-safe:animate-[fadeIn_.3s_both]" style={{ left: 404, top: 546 + i * 31, animationDelay: `${i * 0.22}s` }}>{l}</pre>)}
                {past('out') && <span className="absolute flex items-center gap-1 text-[15px] font-semibold text-emerald-400 motion-safe:animate-[fadeIn_.4s_1.2s_both]" style={{ left: 404, top: 740 }}><Check size={16} />Done</span>}
              </div>
              <span className={`absolute flex items-center justify-center gap-2 rounded-lg bg-emerald-600 text-[17px] font-bold text-white transition-transform ${step === 'press' ? 'scale-90 brightness-125' : ''}`} style={box(1160, 18, 98, 38)}>{step === 'load' ? <Loader2 size={17} className="animate-spin" /> : <Play size={17} />}Run</span>
              <div className={`absolute origin-top rounded-xl bg-[#232733] shadow-2xl ring-1 ring-white/15 transition duration-300 ${step === 'menu' || step === 'pick' || step === 'choose' ? '' : 'pointer-events-none scale-y-75 opacity-0'}`} style={box(50, 62, 270, items.length * 46 + 14)}>
                {items.map((m, i) => <p key={m.key} className={`absolute flex items-center gap-3 rounded-lg px-4 text-lg ${(step === 'pick' || step === 'choose') && m.key === next.key ? 'bg-white/15 font-semibold text-white' : 'text-slate-300'}`} style={box(8, 8 + i * 46, 254, 44)}><m.icon size={18} />{m.name}</p>)}
              </div>
            </div>
          </div>
        )}
        {!still() && size.w > 0 && (
          // same timing as the camera, so the pointer stays glued to what it is aiming at
          <span className={`pointer-events-none absolute left-0 top-0 transition-transform ${EASE}`} style={{ transform: `translate(${tx + px * s}px, ${ty + py * s}px)` }}>
            {click && <span className="absolute -left-7 -top-7 h-14 w-14 animate-ping rounded-full border-2 border-white bg-white/30" />}
            <MousePointer2 size={40} strokeWidth={1.5} className={`relative -ml-2 -mt-2 fill-white text-slate-900 drop-shadow-[0_4px_10px_rgba(0,0,0,.6)] transition-transform duration-150 ${click ? 'scale-75' : ''}`} />
          </span>
        )}
      </div>
      <p className="flex shrink-0 justify-center gap-6 py-3 text-sm font-bold sm:text-lg">
        {['Write', 'Run', 'See it', 'Next'].map((c, i) => <span key={c} className={`border-b-2 pb-1 transition duration-500 ${i === chapter ? 'border-white text-white' : 'border-transparent text-white/30'}`}>{c}</span>)}
      </p>
      <p className="sr-only">Demonstration of the {now.name} course: code is typed and run, and its output appears.</p>
    </div>
  )
}

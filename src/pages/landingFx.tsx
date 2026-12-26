/** Motion for the landing page: the scripted code demo, scroll reveals and the preview that grows into place. */
import { Play } from 'lucide-react'
import { useEffect, useState, type RefObject } from 'react'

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

export const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Types the code, presses Run, prints the output, then calls onDone. With reduced motion it shows the end result and stays. */
export function Demo({ name, onDone }: { name: string; onDone: () => void }) {
  const { file, code, out } = DEMOS[name]
  const end = code.length + 70   // 40ms ticks: typing, then about 3s for Run and the output
  const [t, setT] = useState(() => (still() ? end : 0))
  useEffect(() => {
    if (still()) return
    if (t >= end) { onDone(); return }
    const id = setTimeout(() => setT(t + 1), t < code.length ? 30 : 40)
    return () => clearTimeout(id)
  }, [t]) // eslint-disable-line react-hooks/exhaustive-deps
  const running = t > code.length + 5
  return (
    <div aria-hidden className="absolute inset-0 flex flex-col gap-1.5 bg-[#0f1115] p-2 text-left font-mono text-[10px] leading-snug text-slate-200 motion-safe:animate-[fadeIn_.3s] sm:gap-3 sm:p-5 sm:text-sm">
      <div className="flex items-center justify-between">
        <span className="rounded-md bg-white/10 px-2 py-0.5">{file}</span>
        <span className={`inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-0.5 font-sans font-semibold text-white transition-transform ${running && t < code.length + 14 ? 'scale-90 ring-4 ring-emerald-400/40' : ''}`}><Play size={12} /> Run</span>
      </div>
      <pre className="min-h-0 flex-1 overflow-hidden whitespace-pre-wrap">{code.slice(0, t)}<span className="text-sky-400">▍</span></pre>
      <pre className="whitespace-pre-wrap rounded-lg bg-black/50 p-2 text-emerald-300">{t > code.length + 20 ? out : running ? 'Running…' : 'Press Run'}</pre>
    </div>
  )
}

export function useLandingFx(page: RefObject<HTMLDivElement>, frame: RefObject<HTMLDivElement>) {
  useEffect(() => {
    const root = page.current
    if (!root || still()) return
    const seen = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.setAttribute('data-reveal', 'in'); seen.unobserve(e.target) }
    }), { root, rootMargin: '0px 0px -8% 0px' })
    root.querySelectorAll('[data-reveal]').forEach((el) => seen.observe(el))
    // the preview starts smaller and tipped back, and settles at full width as you reach it
    const grow = () => {
      const box = frame.current, inner = box?.firstElementChild as HTMLElement | null
      if (!box || !inner) return
      const p = Math.min(1, Math.max(0, (innerHeight - box.getBoundingClientRect().top) / (innerHeight * 0.75)))
      inner.style.transform = p === 1 ? '' : `perspective(1200px) rotateX(${(1 - p) * 14}deg) scale(${0.82 + 0.18 * p})`
    }
    grow()
    root.addEventListener('scroll', grow, { passive: true })
    window.addEventListener('resize', grow)
    return () => { seen.disconnect(); root.removeEventListener('scroll', grow); window.removeEventListener('resize', grow) }
  }, [page, frame])
}

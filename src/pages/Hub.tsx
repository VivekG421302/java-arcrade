import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, CircleCheck, Cloud, Coffee, Hammer, Lock, LockOpen, Pause, Play, Type, Workflow, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { ReminderEngine, SiteFooter } from '../components/Layout'
import { ProgressBar } from '../components/ui'
import { CONTENT_COURSES, MODULES, courseHome, type Count, type CourseStatus } from '../courses/registry'
import { useAuth } from '../hooks/useAuth'
import { COURSE_IDS, COURSE_META } from '../lib/content'
import { ACCENT, Blast, still, useDragLoop, useLandingFx } from './landingFx'
import { RECORDED, Recordings } from './Recordings'
import { PAGES } from '../lib/infoPages'
import { courseProgress } from '../lib/hubData'
import { supabase } from '../lib/supabase'
import { STAGE_CATALOG } from '../courses/devops/data/catalog'

const STATUS: Record<CourseStatus, { label: string; icon: LucideIcon; tone: string }> = {
  live: { label: 'Live', icon: CircleCheck, tone: 'text-emerald-700 dark:text-emerald-400' },
  'in-progress': { label: 'In progress', icon: Hammer, tone: 'text-amber-700 dark:text-amber-400' },
}

// everything comes from the registry: a new entry there appears here without touching this file
type Item = { key: string; to: string; name: string; unit: string; verb: string; count: (uid: string, synced: number[]) => Count }
const rows = [
  ...COURSE_IDS.map((id) => {
    const c = CONTENT_COURSES[id]
    const item: Item = { key: id, to: courseHome(id), name: c.meta.name, verb: 'passed', unit: `${COURSE_META[id].unit.toLowerCase()}s`, count: (uid, synced) => courseProgress(id, uid, synced) }
    return { ...c, ...item }
  }),
  ...MODULES.map((m) => ({ ...m, key: m.id, to: m.path, verb: 'complete', count: (() => m.progress()) as Item['count'] })),
]

/** A signed-in learner's completed modules. One read; nothing is written. */
function useSynced(userId: string | undefined) {
  const [ids, setIds] = useState<number[]>([])
  useEffect(() => {
    setIds([])
    if (!supabase || !userId) return
    let live = true
    void supabase.from('phase_progress').select('phase_id,status').eq('user_id', userId).then(({ data }) => {
      if (live && data) setIds(data.filter((d) => d.status === 'completed').map((d) => d.phase_id as number))
    })
    return () => { live = false }
  }, [userId])
  return ids
}

const BRAND = 'Java Mastery Platform'
const NAV = [['courses', 'Courses'], ['features', 'Features'], ['how', 'How it works']] as const
const wrap = 'mx-auto w-full max-w-6xl px-5 md:px-8'
const h2 = 'text-3xl font-black tracking-tight md:text-5xl'
const muted = 'text-slate-600 dark:text-slate-400'
const accent = (key: string) => ({ '--c': ACCENT[key] ?? '#0ea5e9' }) as CSSProperties

const SHOWCASE = [
  { img: 'postgres', key: 'postgres', to: courseHome('postgres'), go: 'Open PostgreSQL', title: 'Code beside the lesson', text: 'Read, type and run on one screen. SQL, Python and DataWeave run in your browser; Java and Rust use a remote judge.' },
  { img: 'java', key: 'java', to: courseHome('java'), go: 'Open Java', title: 'From first class to Spring', text: 'Twelve modules, from the story of Java to Spring, databases and production.' },
  { img: 'rust', key: 'rust', to: courseHome('rust'), go: 'Open Rust', title: 'Ownership, then async', text: 'Seven modules from the memory model to web services and production Rust.' },
  { img: 'python', key: 'python', to: courseHome('python'), go: 'Open Python', title: 'Run Python in the page', text: 'From your first line to data and web APIs, with code that runs in your browser.' },
  { img: 'devops', key: 'devops', to: '/devops', go: 'Open DevOps', title: 'A server you can break', text: `${STAGE_CATALOG.filter((x) => x.live).length} stages from a bare Linux box to Kubernetes, all simulated.` },
  { img: 'mule', key: 'mulesoft', to: '/lab', go: 'Open Mule Lab', title: 'Trace every Mule event', text: 'Edit the flow, deploy it to a simulated runtime and follow each request.' },
  { img: 'gha', key: 'gha', to: courseHome('gha'), go: 'Open GitHub Actions', title: 'Watch branches grow', text: 'Commit, merge and rebase in a practice repository with a live tree.' },
]
const EXTRAS: [LucideIcon, string, string][] = [
  [Lock, 'Module tests', 'Score 80% to unlock the next one.'],
  [BookOpen, 'Practice sets', 'Questions, anti-patterns, scenarios and projects in selected courses.'],
  [Workflow, 'Diagrams', 'Flows drawn inside the lessons.'],
  [Type, 'Your way of reading', 'Themes, larger text, reading mode and print.'],
  [Cloud, 'Saved progress', 'In this browser, or synced where sign-in is on.'],
  [Play, 'Continue', 'Back to the last page you studied.'],
]
const STEPS = [['Pick a course', 'Start where you need to.'], ['Read and run', 'Try each idea as you meet it.'], ['Pass and unlock', 'Take the module test and move on.']]

function Shot({ name, alt }: { name: string; alt: string }) {
  const cls = 'w-full transition duration-700 motion-safe:group-hover:scale-110'
  return (
    <span className="mx-auto block max-w-[calc((100vh-220px)*1.6)] overflow-hidden rounded-xl ring-1 ring-slate-300/70 dark:ring-white/10">
      <img src={`/landing/${name}-light.webp`} alt={alt} width={1280} height={800} loading="lazy" className={`${cls} dark:hidden`} />
      <img src={`/landing/${name}-dark.webp`} alt={alt} width={1280} height={800} loading="lazy" className={`${cls} hidden dark:block`} />
    </span>
  )
}

/** A small looping picture of each step: choosing, running, unlocking. */
function Scene({ step }: { step: number }) {
  if (step === 0) return (
    <div className="relative">
      <span className="move-pick absolute inset-x-0 top-0 h-10 rounded-lg bg-white/10 ring-1 ring-white/30" />
      {rows.slice(0, 3).map((r) => <span key={r.key} className="relative flex h-10 items-center gap-3 px-3 font-sans text-sm font-semibold"><r.icon size={16} />{r.name}</span>)}
    </div>
  )
  if (step === 1) return (
    <div className="space-y-2">
      {['total = 0', 'for n in range(1, 6):', '    total += n', 'print(total)'].map((line, i) => <pre key={line} className="move-type" style={{ animationDelay: `${i * 0.5}s` }}>{line}</pre>)}
      <pre className="move-out border-t border-white/10 pt-2 text-emerald-300">15</pre>
    </div>
  )
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 font-sans">
      <span className="relative grid h-14 w-14 place-items-center rounded-full ring-1 ring-white/20">
        <Lock size={24} className="move-locked absolute" /><LockOpen size={24} className="move-open absolute text-emerald-400" />
      </span>
      <span className="h-2 w-full overflow-hidden rounded-full bg-white/10"><span className="move-fill block h-full origin-left bg-emerald-500" /></span>
      <span className="move-out text-sm font-semibold text-emerald-300">Next module unlocked</span>
    </div>
  )
}

export default function Hub() {
  const [hidden, setHidden] = useState(false)
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(true)
  const page = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), tabs = useRef<HTMLDivElement>(null)
  const drag = useRef<number | null>(null)   // where the finger went down
  const dragged = useRef(false)              // so that the end of a swipe is not also read as a tap
  const { user } = useAuth()
  const uid = user?.id ?? 'guest'
  const synced = useSynced(user?.id)
  const films = rows.filter((r) => r.key in RECORDED)
  const now = films[at]
  const go = (i: number) => setAt((i + films.length) % films.length)
  useLandingFx(page, stage, setHidden)
  const strip = useRef<HTMLUListElement>(null)
  useDragLoop(strip)
  useEffect(() => {   // keep the chosen tab in view without scrolling the page
    const row = tabs.current, el = row?.children[at] as HTMLElement | undefined
    if (row && el) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' })
  }, [at])
  // swipe or drag the demo. The handlers sit on the box around the video AND the two half buttons that cover it.
  const dragStart = (e: PointerEvent<HTMLDivElement>) => { if (e.isPrimary && e.button === 0) { drag.current = e.clientX; dragged.current = false } }
  const dragMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current === null) return
    const d = e.clientX - drag.current, frame = e.currentTarget.firstElementChild as HTMLElement
    if (Math.abs(d) < 8) return
    if (!dragged.current) { dragged.current = true; e.currentTarget.setPointerCapture(e.pointerId) }
    frame.style.transition = 'none'
    frame.style.translate = `${d * 0.6}px`
  }
  const dragEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current === null) return
    const d = e.clientX - drag.current, frame = e.currentTarget.firstElementChild as HTMLElement
    drag.current = null
    frame.style.transition = still() ? 'none' : 'translate .3s ease'
    frame.style.translate = ''
    if (e.type === 'pointerup' && Math.abs(d) > 40) go(at + (d < 0 ? 1 : -1))
  }
  const half = 'half group absolute inset-y-0 z-10 flex w-1/2 cursor-pointer items-center p-2 focus-visible:outline-offset-[-4px]'
  const arrow = 'grid h-[44px] w-[44px] place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/25 backdrop-blur transition duration-200 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 group-active:scale-90 [@media(hover:none)]:opacity-40'
  const navLink = 'inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-medium hover:text-sky-500'
  return (
    <div ref={page} className="landing h-full overflow-y-auto overflow-x-clip">
      <ReminderEngine />
      <header className={`sticky top-0 z-30 px-3 pt-2 transition-transform duration-300 focus-within:translate-y-0 ${hidden ? '-translate-y-[120%]' : ''}`}>
        <div className="mx-auto flex min-h-[56px] max-w-5xl items-center gap-2 rounded-full border border-slate-200 bg-white/85 pl-5 pr-2 shadow-lg backdrop-blur-xl dark:border-white/10 dark:bg-[#151821]/85">
          <Coffee size={22} aria-hidden className="shrink-0 text-sky-500" />
          <span className="min-w-0 flex-1 truncate font-bold">{BRAND}</span>
          <nav aria-label="Page sections" className="hidden md:flex">{NAV.map(([id, t]) => <a key={id} href={`#${id}`} className={navLink}>{t}</a>)}{PAGES.map(([p, t]) => <Link key={p} to={`/${p}`} className={navLink}>{t}</Link>)}</nav>
          <details className="relative md:hidden">
            <summary className={`${navLink} cursor-pointer list-none`}>Menu</summary>
            <nav aria-label="Pages" className="absolute right-0 top-full mt-2 flex w-40 flex-col rounded-2xl border border-slate-200 bg-white p-2 text-left shadow-xl dark:border-white/10 dark:bg-[#151821]">{PAGES.map(([p, t]) => <Link key={p} to={`/${p}`} className={navLink}>{t}</Link>)}</nav>
          </details>
        </div>
      </header>
      <main>
        <section className="relative pb-20 pt-12 text-center" style={accent(now.key)}>
          <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-20 h-[640px] opacity-30 transition-colors duration-700" style={{ background: 'radial-gradient(60% 60% at 50% 30%, var(--c), transparent)' }} />
          <div className={`${wrap} relative`}>
            <h1 className="text-5xl font-black leading-[1.05] tracking-tighter md:text-7xl">
              Learn <span key={now.key} className="inline-block text-[color:var(--c)] motion-safe:animate-[rise_.5s]">{now.name}</span><span className="block">by running it.</span>
            </h1>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <a href="#courses" className="btn btn-main">Browse courses <ArrowRight size={18} aria-hidden className="go shrink-0" /></a>
              <Link to={now.to} className="btn btn-line">
                {/* every name shares one grid cell, so the button keeps its width as the demo moves on */}
                <span className="grid text-center">{films.map((f) => <span key={f.key} className={`col-start-1 row-start-1 ${f.key === now.key ? '' : 'invisible'}`}>Open {f.name}</span>)}</span>
                <ArrowRight size={18} aria-hidden className="go shrink-0" />
              </Link>
            </div>
            <section aria-roledescription="carousel" aria-label="Course demos" className="relative left-1/2 mt-10 w-[min(calc(100vw-40px),clamp(1120px,(100vh-40px)*1.7778,1240px))] -translate-x-1/2"
              onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); go(at + (e.key === 'ArrowRight' ? 1 : -1)) } }}>
              <div ref={tabs} className="relative flex gap-2 overflow-x-auto p-2 [scrollbar-width:none]">
                {films.map((r, i) => (
                  <button key={r.key} type="button" onClick={() => go(i)} aria-current={i === at} style={accent(r.key)}
                    className={`btn !min-h-[44px] shrink-0 !px-4 text-sm first:ml-auto last:mr-auto ${i === at ? 'btn-main' : 'btn-line'}`}>
                    <r.icon size={16} aria-hidden /> {r.name}
                  </button>
                ))}
              </div>
              <div ref={stage} className="mt-3">
                <div className="relative origin-top touch-pan-y select-none" onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd}
                  onClickCapture={(e) => { if (dragged.current) { e.preventDefault(); e.stopPropagation(); dragged.current = false } }}>
                  <div className="relative aspect-[4/5] touch-pan-y overflow-hidden rounded-3xl shadow-[0_18px_44px_-18px_rgba(15,23,42,0.45)] dark:shadow-[0_18px_48px_-14px_rgba(0,0,0,0.85)] sm:aspect-[16/10] lg:aspect-[16/9]">
                    <Recordings items={films} at={at} playing={playing} onNext={() => go(at + 1)} />
                  </div>
                  <button type="button" onClick={() => go(at - 1)} aria-label="Previous demo" className={`${half} cur-prev left-0 justify-start`}><span className={arrow}><ChevronLeft size={22} aria-hidden /></span></button>
                  <button type="button" onClick={() => go(at + 1)} aria-label="Next demo" className={`${half} cur-next right-0 justify-end`}><span className={arrow}><ChevronRight size={22} aria-hidden /></span></button>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {!still() && <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause demo' : 'Play demo'} className="btn btn-line !px-3">{playing ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}</button>}
              </div>
            </section>
          </div>
        </section>

        <section id="courses" className={`${wrap} scroll-mt-24 py-16`}>
          <h2 data-reveal className={h2}>Pick your track</h2>
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {rows.map((r, i) => {
              const s = STATUS[r.status], n = r.count(uid, synced)
              return (
                <li data-reveal key={r.key} className={`flex min-w-0 ${i === 0 ? 'lg:col-span-2' : ''}`} style={{ ...accent(r.key), transitionDelay: `${(i % 4) * 90}ms` }}>
                  <div className="glow group relative flex w-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-slate-50 hover:border-[color:var(--c)] dark:border-white/10 dark:bg-white/[0.04]">
                    <r.icon size={150} strokeWidth={0.8} aria-hidden className="pointer-events-none absolute -bottom-8 -right-8 opacity-[0.06] transition duration-500 motion-safe:group-hover:-rotate-12 motion-safe:group-hover:scale-125" />
                    <Link to={r.to} className="relative flex flex-1 flex-col p-6">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <r.icon size={36} strokeWidth={1.4} aria-hidden className="text-slate-700 transition motion-safe:group-hover:-translate-y-1 dark:text-slate-200" />
                        <span className={`inline-flex items-center gap-1 text-xs font-semibold ${s.tone}`}><s.icon size={13} aria-hidden /> {s.label}</span>
                      </span>
                      <span className="mt-8 text-2xl font-black">{r.name}</span>
                      <span className={`mt-1 flex-1 text-sm ${muted}`}>{r.blurb}</span>
                      {n.started && <span className="mt-4 block"><ProgressBar pct={Math.round((n.done / n.total) * 100)} label={`${r.name} progress`} /></span>}
                      <span className="mt-4 flex items-center justify-between gap-2 text-sm font-semibold">
                        {n.started ? `${n.done} of ${n.total} ${r.unit} ${r.verb}` : `${n.total} ${n.total === 1 ? r.unit.slice(0, -1) : r.unit}`}
                        <ArrowRight size={20} aria-hidden className="go shrink-0" />
                      </span>
                    </Link>
                    {r.tool && <Link to={r.tool.path} className="relative inline-flex min-h-[44px] items-center gap-2 border-t border-slate-200 px-6 text-sm font-semibold hover:text-[color:var(--c)] dark:border-white/10"><r.tool.icon size={16} aria-hidden /> {r.tool.label}</Link>}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        <section id="features" className={`${wrap} scroll-mt-24 py-16`}>
          <h2 data-reveal className={h2}>Do it, don’t just read it</h2>
          <div className="mt-10 space-y-8">
            {SHOWCASE.map((f) => (
              // pinned and shrunk by useLandingFx, so they stack as you scroll
              <article key={f.img} style={accent(f.key)} className="stack glow group sticky origin-top grid items-center gap-8 rounded-[2rem] border border-slate-200 border-t-4 border-t-[color:var(--c)] bg-white p-6 shadow-2xl dark:border-white/10 dark:border-t-[color:var(--c)] dark:bg-[#141720] md:p-10 lg:grid-cols-5">
                <div className="min-w-0 lg:col-span-2">
                  <h3 className="text-2xl font-black md:text-4xl">{f.title}</h3>
                  <p className={`mt-4 ${muted}`}>{f.text}</p>
                  <Link to={f.to} className="btn btn-line mt-6">{f.go} <ArrowRight size={18} aria-hidden className="go shrink-0" /></Link>
                </div>
                <div className="min-w-0 lg:col-span-3"><Shot name={f.img} alt={f.title} /></div>
              </article>
            ))}
          </div>
        </section>

        <section aria-label="More features" className="marquee overflow-hidden py-10">
          <ul ref={strip} className="marquee-row flex w-max motion-reduce:pl-5">
            {[0, 1].flatMap((copy) => EXTRAS.map(([I, t, d]) => (
              <li key={`${copy}${t}`} aria-hidden={copy === 1} className={`mr-5 w-64 shrink-0 rounded-3xl border border-slate-200 p-5 dark:border-white/10 ${copy ? 'twin' : ''}`}><I size={28} aria-hidden className="text-sky-500" /><h3 className="mt-4 font-bold">{t}</h3><p className={`mt-1 text-sm ${muted}`}>{d}</p></li>
            )))}
          </ul>
        </section>

        <section id="how" className={`${wrap} scroll-mt-24 py-20`}>
          <h2 data-reveal className={h2}>Three moves</h2>
          <ol className="moves mt-10 grid gap-5 lg:grid-cols-3">
            {STEPS.map(([t, d], i) => (
              <li data-reveal key={t} style={{ transitionDelay: `${i * 150}ms` }} className="relative flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-slate-50 p-6 dark:border-white/10 dark:bg-white/[0.04]">
                <span aria-hidden className="absolute right-4 top-1 text-8xl font-black text-slate-900/[0.07] dark:text-white/[0.07]">{i + 1}</span>
                <div aria-hidden className="mb-6 mt-10 h-40 rounded-2xl bg-[#0f1115] p-4 font-mono text-xs text-slate-300"><Scene step={i} /></div>
                <h3 className="text-2xl font-black">{t}</h3>
                <p className={`mt-1 ${muted}`}>{d}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="overflow-hidden border-t border-slate-200 pt-12 dark:border-white/10">
        <nav aria-label="Courses" className={`${wrap} flex flex-wrap justify-center gap-2`}>{rows.map((r) => <Link key={r.key} to={r.to} className="btn btn-line !min-h-[44px] text-sm"><r.icon size={16} aria-hidden /> {r.name}</Link>)}</nav>
        <Blast items={rows} />
        <SiteFooter className="px-5 md:px-10" />
      </footer>
    </div>
  )
}

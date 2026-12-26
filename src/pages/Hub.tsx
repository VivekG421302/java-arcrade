import { CircleCheck, ArrowRight, BookOpen, ChevronLeft, ChevronRight, Pause, CircleCheck as Check, Coffee, Hammer, Lock, Play, SlidersHorizontal, Type, Workflow, Cloud, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import SettingsDialog from '../components/SettingsDialog'
import { AuthModal, ReminderEngine, SettingsExtras, SiteFooter } from '../components/Layout'
import { ProgressBar } from '../components/ui'
import { CONTENT_COURSES, MODULES, courseHome, type Count, type CourseStatus } from '../courses/registry'
import { useAuth } from '../hooks/useAuth'
import { useCourse } from '../hooks/useCourse'
import { COURSE_IDS, COURSE_META } from '../lib/content'
import { DEMOS, Demo, still, useLandingFx } from './landingFx'
import { courseProgress, resumeTarget } from '../lib/hubData'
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
const h2 = 'text-2xl font-bold tracking-tight md:text-4xl'
const sub = 'mt-3 max-w-2xl text-slate-600 dark:text-slate-400'
const cta = 'inline-flex min-h-[48px] items-center gap-2 rounded-xl px-5 py-2 font-semibold'

const SHOWCASE = [
  { img: 'postgres', to: courseHome('postgres'), go: 'Open PostgreSQL', title: 'Write code next to the lesson', text: 'The editor and terminal sit beside what you are reading.', points: ['SQL, Python and DataWeave run inside your browser', 'Java and Rust run on a remote judge', 'Exercises sit between lesson sections'] },
  { img: 'devops', to: '/devops', go: 'Open DevOps', title: 'Deploy to a server you are allowed to break', text: `${STAGE_CATALOG.filter((x) => x.live).length} stages, from copying a jar onto a Linux box to Kubernetes.`, points: ['A simulated terminal and file transfer', 'Break-and-fix labs', 'Nothing touches a real server'] },
  { img: 'mule', to: '/lab', go: 'Open Mule Lab', title: 'Build Mule flows and trace every event', text: 'Edit the XML, deploy it to a simulated runtime and send requests.', points: ['Step-by-step trace of each request', 'Automatic checks on your solution'] },
  { img: 'gha', to: courseHome('gha'), go: 'Open GitHub Actions', title: 'See your branches as you make them', text: 'Commit, branch, merge and rebase in a practice repository.', points: ['A live branch tree', 'No GitHub account needed'] },
]
const EXTRAS: [LucideIcon, string, string][] = [
  [Lock, 'Tests that unlock modules', 'Score 80% on a module test to open the next one.'],
  [BookOpen, 'Beyond the lessons', 'Question banks, code review anti-patterns, production scenarios and projects in selected courses.'],
  [Workflow, 'Diagrams', 'Flows and sequences drawn inside the lessons.'],
  [Type, 'Comfortable reading', 'Light and dark themes, larger text, reading mode and printing.'],
  [Cloud, 'Your progress', 'Guests are saved in this browser. Where sign-in is enabled, module progress syncs.'],
  [Check, 'Pick up again', 'Continue takes you back to the last page you studied.'],
]
const STEPS = [['Pick a course', 'Start from the basics of the one you need.'], ['Read and try', 'Work through each section and run the examples.'], ['Pass the test', 'Unlock the next module and keep going.']]

function Shot({ name, alt, eager }: { name: string; alt: string; eager?: boolean }) {
  const cls = 'w-full rounded-2xl shadow-2xl ring-1 ring-slate-300/70 dark:ring-white/10'
  return (
    <>
      <img src={`/landing/${name}-light.webp`} alt={alt} width={1280} height={800} loading={eager ? 'eager' : 'lazy'} className={`${cls} dark:hidden`} />
      <img src={`/landing/${name}-dark.webp`} alt={alt} width={1280} height={800} loading={eager ? 'eager' : 'lazy'} className={`${cls} hidden dark:block`} />
    </>
  )
}

/** One preview per course, from public/landing/<course key>-<theme>.webp. Loops in both directions without rewinding. */
function Carousel({ page }: { page: React.RefObject<HTMLDivElement> }) {
  const n = rows.length
  const [at, setAt] = useState(0)
  const [auto, setAuto] = useState(() => !still())
  const [held, setHeld] = useState(false)   // mouse or keyboard is on the carousel
  const [watch, setWatch] = useState(false)   // "Watch demo", for touch and keyboard
  const frame = useRef<HTMLDivElement>(null)
  const touch = useRef(0)
  const tabs = useRef<HTMLDivElement>(null)
  const go = (i: number) => setAt((i + n) % n)
  useEffect(() => {
    if (!auto || held || watch) return
    const t = setTimeout(() => setAt((at + 1) % n), 5000)
    return () => clearTimeout(t)
  }, [at, auto, held, watch, n])
  useEffect(() => {   // keep the chosen name in view, without scrolling the page
    const row = tabs.current, el = row?.children[at] as HTMLElement | undefined
    if (row && el) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' })
  }, [at])
  const half = 'half group absolute inset-y-0 z-10 flex w-1/2 cursor-pointer items-center p-2 focus-visible:outline-offset-[-4px]'
  const arrow = 'grid h-[44px] w-[44px] place-items-center rounded-full bg-slate-900/70 text-white ring-1 ring-white/20 backdrop-blur transition group-hover:scale-110 group-hover:bg-sky-600 group-active:scale-90'
  const now = rows[at]
  const demo = (held || watch) && now.key in DEMOS
  useLandingFx(page, frame)
  return (
    <section aria-roledescription="carousel" aria-label="Course previews" className="mx-auto mt-12 max-w-5xl"
      onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); go(at + (e.key === 'ArrowRight' ? 1 : -1)) } }}
>
      <div ref={tabs} className="relative flex gap-2 overflow-x-auto p-1 [scrollbar-width:none]">
        {rows.map((r, i) => (
          <button key={r.key} type="button" onClick={() => go(i)} aria-current={i === at}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium first:ml-auto last:mr-auto ${i === at ? 'bg-sky-600 text-white' : 'bg-white ring-1 ring-inset ring-slate-300 hover:ring-sky-500 dark:bg-white/5 dark:ring-white/10'}`}>
            <r.icon size={16} aria-hidden /> {r.name}
          </button>
        ))}
      </div>
      <div ref={frame} className="mt-3">
      <div className="relative origin-top" onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHeld(true) }} onPointerLeave={() => setHeld(false)}
        onFocus={(e) => { if (e.target.matches(':focus-visible')) setHeld(true) }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHeld(false) }}>
        <div className="relative aspect-[8/5] touch-pan-y overflow-hidden rounded-2xl ring-1 ring-slate-300/70 dark:ring-white/10" onTouchStart={(e) => { touch.current = e.touches[0].clientX }}
          onTouchEnd={(e) => { const d = e.changedTouches[0].clientX - touch.current; if (Math.abs(d) > 40) go(at + (d < 0 ? 1 : -1)) }}>
          {rows.map((r, i) => {
            let d = (i - at + n) % n
            if (d > n / 2) d -= n   // shortest way round, so the first follows the last from the right
            return (
              <div key={r.key} data-slide={r.key} aria-hidden={d !== 0} style={{ transform: `translateX(${d * 100}%)` }}
                className={`absolute inset-0 ${Math.abs(d) <= 1 ? 'motion-safe:transition-transform motion-safe:duration-500' : 'invisible'}`}>
                <Shot name={r.key} alt={`The ${r.name} course screen`} eager={i === 0} />
              </div>
            )
          })}
          {demo && <Demo key={now.key} name={now.key} onDone={() => { if (auto) go(at + 1) }} />}
        </div>
        <button type="button" onClick={() => go(at - 1)} aria-label="Previous preview" className={`${half} left-0 justify-start`}><span className={arrow}><ChevronLeft size={22} aria-hidden /></span></button>
        <button type="button" onClick={() => go(at + 1)} aria-label="Next preview" className={`${half} right-0 justify-end`}><span className={arrow}><ChevronRight size={22} aria-hidden /></span></button>
      </div>
      </div>
      <div className="mt-3 flex items-center justify-center gap-3">
        <Link to={now.to} className="inline-flex min-h-[44px] items-center gap-2 px-2 font-semibold text-sky-700 hover:underline dark:text-sky-400">Open {now.name} <ArrowRight size={16} aria-hidden /></Link>
        <button type="button" onClick={() => setWatch(!watch)} aria-pressed={watch} className="inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-medium ring-1 ring-slate-300 dark:ring-white/15">{watch ? 'Stop demo' : 'Watch demo'}</button>
        <button type="button" onClick={() => setAuto(!auto)} aria-label={auto ? 'Pause slideshow' : 'Play slideshow'} className="grid h-[44px] w-[44px] place-items-center rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10">{auto ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}</button>
      </div>
    </section>
  )
}

export default function Hub() {
  const [settings, setSettings] = useState(false)
  const [signIn, setSignIn] = useState(false)
  const page = useRef<HTMLDivElement>(null)
  const { user } = useAuth()
  const { course, setCourse } = useCourse()
  const uid = user?.id ?? 'guest'
  const synced = useSynced(user?.id)
  const resume = resumeTarget(uid, course)
  const navLink = 'inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-slate-600 hover:text-sky-600 dark:text-slate-300 dark:hover:text-sky-400'
  return (
    <div ref={page} className="landing h-full overflow-y-auto overscroll-contain motion-safe:scroll-smooth">
      <ReminderEngine />
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/90 backdrop-blur dark:border-white/10 dark:bg-[#0f1115]/90">
        <div className={`${wrap} flex min-h-[64px] items-center gap-2`}>
          <Coffee size={22} aria-hidden className="shrink-0 text-sky-500" />
          <span className="min-w-0 flex-1 truncate font-bold">{BRAND}</span>
          <nav aria-label="Page sections" className="hidden md:flex">{NAV.map(([id, t]) => <a key={id} href={`#${id}`} className={navLink}>{t}</a>)}</nav>
          <button type="button" onClick={() => setSettings(true)} aria-haspopup="dialog" aria-expanded={settings} aria-label="Settings" className="grid h-[44px] w-[44px] shrink-0 place-items-center rounded-md hover:bg-slate-200/70 dark:hover:bg-white/10"><SlidersHorizontal size={20} aria-hidden /></button>
        </div>
      </header>
      <main>
        <section className="bg-gradient-to-b from-sky-100 to-transparent dark:from-sky-950/60">
          <div className={`${wrap} py-14 text-center md:py-20`}>
            <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight md:text-6xl">Learn it by running it.</h1>
            <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-600 dark:text-slate-300">Courses in Java, Rust, PostgreSQL, MuleSoft, Python, Git and DevOps, with code and labs beside the lessons.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <a href="#courses" className={`${cta} bg-sky-600 text-white hover:bg-sky-500`}>Browse courses <ArrowRight size={18} aria-hidden /></a>
              {resume && (
                <Link to={resume.path} onClick={() => { if (resume.course) setCourse(resume.course) }} className={`${cta} bg-white text-left ring-1 ring-slate-300 hover:ring-sky-500 dark:bg-white/5 dark:ring-white/15`}>
                  <Play size={18} aria-hidden className="shrink-0 text-sky-500" />
                  <span className="min-w-0">Continue where you left off<span className="block text-xs font-normal text-slate-500 dark:text-slate-400">{resume.label}</span></span>
                </Link>
              )}
            </div>
            <Carousel page={page} />
          </div>
        </section>

        <section id="courses" className={`${wrap} scroll-mt-20 py-14`}>
          <h2 data-reveal className={h2}>Choose a course</h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => {
              const s = STATUS[r.status], n = r.count(uid, synced)
              return (
                <li data-reveal key={r.key} className="flex min-w-0 flex-col rounded-2xl bg-slate-100 p-2 ring-1 ring-transparent hover:ring-sky-500 dark:bg-white/5">
                  <Link to={r.to} className="flex flex-1 flex-col rounded-xl p-3">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <r.icon size={28} aria-hidden className="text-sky-600 dark:text-sky-400" />
                      <span className={`inline-flex items-center gap-1 text-xs font-medium ${s.tone}`}><s.icon size={13} aria-hidden /> {s.label}</span>
                    </span>
                    <span className="mt-4 text-lg font-bold">{r.name}</span>
                    <span className="mt-1 flex-1 text-sm text-slate-600 dark:text-slate-400">{r.blurb}</span>
                    {n.started && <span className="mt-4 block"><ProgressBar pct={Math.round((n.done / n.total) * 100)} label={`${r.name} progress`} /></span>}
                    <span className="mt-2 text-xs text-slate-500 dark:text-slate-400">{n.started ? `${n.done} of ${n.total} ${r.unit} ${r.verb}` : `${n.total} ${n.total === 1 ? r.unit.slice(0, -1) : r.unit}`}</span>
                  </Link>
                  {r.tool && <Link to={r.tool.path} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-medium text-sky-700 hover:underline dark:text-sky-400"><r.tool.icon size={16} aria-hidden /> {r.tool.label}</Link>}
                </li>
              )
            })}
          </ul>
        </section>

        <div id="features" className="scroll-mt-16">
          {SHOWCASE.map((f, i) => (
            <section key={f.img} className={i % 2 ? '' : 'bg-slate-50 dark:bg-white/[0.03]'}>
              <div data-reveal className={`${wrap} grid items-center gap-8 py-14 lg:grid-cols-5`}>
                <div className={`min-w-0 lg:col-span-2 ${i % 2 ? 'lg:order-2' : ''}`}>
                  <h2 data-reveal className={h2}>{f.title}</h2>
                  <p className={sub}>{f.text}</p>
                  <ul className="mt-5 space-y-2">{f.points.map((t) => <li key={t} className="flex gap-3"><Check size={18} aria-hidden className="mt-1 shrink-0 text-emerald-500" />{t}</li>)}</ul>
                  <Link to={f.to} className={`${cta} mt-6 bg-sky-600 text-white hover:bg-sky-500`}>{f.go} <ArrowRight size={18} aria-hidden /></Link>
                </div>
                <div className="min-w-0 lg:col-span-3"><Shot name={f.img} alt={f.title} /></div>
              </div>
            </section>
          ))}
        </div>

        <section className={`${wrap} py-14`}>
          <h2 data-reveal className={h2}>Everything around the lessons</h2>
          <ul className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {EXTRAS.map(([I, t, d]) => <li data-reveal key={t} className="border-t-2 border-sky-500/40 pt-4"><I size={24} aria-hidden className="text-sky-500" /><h3 className="mt-3 font-bold">{t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{d}</p></li>)}
          </ul>
        </section>

        <section id="how" className={`${wrap} scroll-mt-20 py-14`}>
          <h2 data-reveal className={h2}>How it works</h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {STEPS.map(([t, d], i) => <li data-reveal key={t} className="flex gap-4"><span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sky-600 font-bold text-white">{i + 1}</span><span><span className="block font-bold">{t}</span><span className="text-sm text-slate-600 dark:text-slate-400">{d}</span></span></li>)}
          </ol>
          <div data-reveal className="mt-14 rounded-3xl bg-sky-700 px-6 py-12 text-center text-white">
            <h2 data-reveal className={h2}>Ready to start?</h2>
            <p className="mt-2 text-sky-100">No account needed to begin.</p>
            <a href="#courses" className={`${cta} mt-6 bg-white text-sky-800 hover:bg-sky-50`}>Choose a course</a>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/70 pt-10 dark:border-white/10">
        <div className={`${wrap} grid gap-8 pb-8 md:grid-cols-2`}>
          <div>
            <p className="flex items-center gap-2 font-bold"><Coffee size={20} aria-hidden className="text-sky-500" /> {BRAND}</p>
            <p className={`${sub} text-sm`}>Lessons, practice and labs for backend developers.</p>
          </div>
          <nav aria-label="Courses" className="grid grid-cols-2 gap-x-4">{rows.map((r) => <Link key={r.key} to={r.to} className={navLink}>{r.name}</Link>)}</nav>
        </div>
        <SiteFooter className="px-5 md:px-10" />
      </footer>
      {settings && <SettingsDialog onClose={() => setSettings(false)} extras={<SettingsExtras onClose={() => setSettings(false)} onSignIn={() => { setSettings(false); setSignIn(true) }} />} />}
      {signIn && <AuthModal onClose={() => setSignIn(false)} />}
    </div>
  )
}

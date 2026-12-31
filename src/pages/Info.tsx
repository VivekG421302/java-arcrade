import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useEffect } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { SiteFooter } from '../components/Layout'
import { CONTENT_COURSES, MODULES, courseHome } from '../courses/registry'
import { COURSE_IDS } from '../lib/content'
import { PAGES } from '../lib/infoPages'

const card = 'rounded-3xl border border-slate-200 bg-slate-50 p-6 dark:border-white/10 dark:bg-white/[0.04]'
const muted = 'text-slate-600 dark:text-slate-400'

// built from the registry, so the roadmap never drifts from what is really in the app
const tracks = [
  ...COURSE_IDS.map((id) => ({ key: id, name: CONTENT_COURSES[id].meta.name, text: CONTENT_COURSES[id].meta.tagline, status: CONTENT_COURSES[id].status, to: courseHome(id) })),
  ...MODULES.map((m) => ({ key: m.id, name: m.name, text: m.blurb, status: m.status, to: m.path })),
]

const ABOUT = [
  ['What this is', 'A set of courses where you try each idea as you meet it, then take a module test to move on.'],
  ['Where code runs', 'SQL, Python and DataWeave run in your browser. Java and Rust use a remote judge. The DevOps server and the Mule runtime are simulations.'],
  ['Where progress lives', 'In this browser, or synced to your account where sign-in is turned on.'],
]
const FAQ = [
  ['Do I need an account?', 'No. In guest mode your progress is saved in this browser.'],
  ['How do I unlock the next module?', 'Score 80% on the module test.'],
  ['Do I have to install anything?', 'No. Lessons, editors and labs open in the browser.'],
  ['Is the DevOps server real?', 'No, it is simulated, so you can break it safely. Try the same commands on a real machine once you are comfortable.'],
  ['Why did my progress not appear on another device?', 'Guest progress stays in the browser where you made it.'],
  ['Can I change how lessons look?', 'Yes. You can change the theme and text size, use reading mode, and print.'],
]

function Body({ page }: { page: string }) {
  if (page === 'about') return (
    <div className="grid gap-4">{ABOUT.map(([t, d]) => <section key={t} className={card}><h2 className="text-xl font-black">{t}</h2><p className={`mt-2 ${muted}`}>{d}</p></section>)}</div>
  )
  if (page === 'faq') return (
    <div className="grid gap-3">{FAQ.map(([q, a]) => <details key={q} className={card}><summary className="cursor-pointer font-bold">{q}</summary><p className={`mt-3 ${muted}`}>{a}</p></details>)}</div>
  )
  return (
    <>
      {([['live', 'Ready now'], ['in-progress', 'Being built']] as const).map(([status, title]) => {
        const list = tracks.filter((t) => t.status === status)
        return list.length > 0 && (
          <section key={status} className="mb-10">
            <h2 className="mb-4 text-2xl font-black">{title}</h2>
            <ul className="grid gap-3">{list.map((t) => (
              <li key={t.key}><Link to={t.to} className={`${card} group flex items-center gap-4 hover:border-sky-500`}><span className="min-w-0 flex-1"><span className="block font-black">{t.name}</span><span className={`block text-sm ${muted}`}>{t.text}</span></span><ArrowRight size={18} aria-hidden className="shrink-0" /></Link></li>
            ))}</ul>
          </section>
        )
      })}
    </>
  )
}

export default function Info({ page }: { page: 'about' | 'faq' | 'roadmap' }) {
  const title = PAGES.find(([p]) => p === page)![1]
  useEffect(() => {
    const before = document.title
    document.title = `${title} · Java Mastery Platform`
    return () => { document.title = before }
  }, [title])
  return (
    <div key={page} className="landing h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-5 py-8">
        <nav aria-label="Pages" className="flex flex-wrap items-center gap-2">
          <Link to="/" className="btn btn-line !min-h-[44px] mr-auto text-sm"><ArrowLeft size={16} aria-hidden /> Home</Link>
          {PAGES.map(([p, t]) => <NavLink key={p} to={`/${p}`} className={({ isActive }) => `btn !min-h-[44px] !px-4 text-sm ${isActive ? 'btn-main' : 'btn-line'}`}>{t}</NavLink>)}
        </nav>
        <main className="py-10">
          <h1 className="mb-8 text-4xl font-black tracking-tight md:text-6xl">{title}</h1>
          <Body page={page} />
        </main>
        <SiteFooter className="" />
      </div>
    </div>
  )
}

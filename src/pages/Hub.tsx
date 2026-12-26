import { CircleCheck, Coffee, Hammer, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import SettingsDialog from '../components/SettingsDialog'
import { AuthModal, ReminderEngine, SettingsExtras, SiteFooter } from '../components/Layout'
import { CONTENT_COURSES, MODULES, courseHome, type CourseStatus } from '../courses/registry'
import { COURSE_IDS } from '../lib/content'

const STATUS: Record<CourseStatus, { label: string; icon: LucideIcon; tone: string }> = {
  live: { label: 'Live', icon: CircleCheck, tone: 'text-emerald-700 dark:text-emerald-400' },
  'in-progress': { label: 'In progress', icon: Hammer, tone: 'text-amber-700 dark:text-amber-400' },
}

// everything comes from the registry: a new entry there appears here without touching this file
const rows = [
  ...COURSE_IDS.map((id) => { const c = CONTENT_COURSES[id]; return { key: id as string, name: c.meta.name, to: courseHome(id), ...c } }),
  ...MODULES.map((m) => ({ key: m.id, to: m.path, ...m })),
]

export default function Hub() {
  const [settings, setSettings] = useState(false)
  const [signIn, setSignIn] = useState(false)
  return (
    <div className="flex h-full flex-col">
      <ReminderEngine />
      <header className="flex h-14 shrink-0 items-center justify-between px-2 md:px-4">
        <span className="grid h-[44px] w-[44px] place-items-center text-slate-500"><Coffee size={18} aria-hidden /></span>
        <button type="button" onClick={() => setSettings(true)} aria-haspopup="dialog" aria-expanded={settings} aria-label="Settings" data-tip="Settings" data-tip-end="" className="grid h-[44px] w-[44px] place-items-center rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-white/10 dark:hover:text-slate-100"><SlidersHorizontal size={20} aria-hidden /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <main className="px-5 pb-10 pt-4 md:px-10">
          <div className="mx-auto max-w-[760px]">
            <h1 className="text-3xl font-bold tracking-tight">Your courses</h1>
            <ul className="mt-6 divide-y divide-slate-200/70 dark:divide-white/10">
              {rows.map((r) => {
                const s = STATUS[r.status]
                return (
                  <li key={r.key} className="py-2">
                    <Link to={r.to} className="group flex min-w-0 gap-4 rounded-xl px-2 py-3 hover:bg-slate-100 dark:hover:bg-white/5">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600 group-hover:text-sky-600 dark:bg-white/5 dark:text-slate-300 dark:group-hover:text-sky-400 max-[400px]:h-9 max-[400px]:w-9"><r.icon size={20} aria-hidden /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-x-3">
                          <span className="font-semibold group-hover:text-sky-600 dark:group-hover:text-sky-400">{r.name}</span>
                          <span className={`inline-flex items-center gap-1 text-xs font-medium ${s.tone}`}><s.icon size={13} aria-hidden /> {s.label}</span>
                        </span>
                        <span className="mt-0.5 block text-sm text-slate-500 dark:text-slate-400">{r.blurb}</span>
                      </span>
                    </Link>
                    {r.tool && (
                      <Link to={r.tool.path} className="ml-[68px] inline-flex min-h-[44px] items-center gap-2 rounded-lg px-2 text-sm font-medium text-sky-700 hover:underline dark:text-sky-400 max-[400px]:ml-[60px]">
                        <r.tool.icon size={16} aria-hidden /> {r.tool.label}
                      </Link>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        </main>
        <SiteFooter className="px-5 md:px-10" />
      </div>
      {settings && <SettingsDialog onClose={() => setSettings(false)} extras={<SettingsExtras onClose={() => setSettings(false)} onSignIn={() => { setSettings(false); setSignIn(true) }} />} />}
      {signIn && <AuthModal onClose={() => setSignIn(false)} />}
    </div>
  )
}

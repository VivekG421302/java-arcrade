import { CircleCheck, Coffee, Hammer, Play, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SettingsDialog from '../components/SettingsDialog'
import { AuthModal, ReminderEngine, SettingsExtras, SiteFooter } from '../components/Layout'
import { ProgressBar } from '../components/ui'
import { CONTENT_COURSES, MODULES, courseHome, type Count, type CourseStatus } from '../courses/registry'
import { useAuth } from '../hooks/useAuth'
import { useCourse } from '../hooks/useCourse'
import { COURSE_IDS, COURSE_META } from '../lib/content'
import { courseProgress, resumeTarget } from '../lib/hubData'
import { supabase } from '../lib/supabase'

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

export default function Hub() {
  const [settings, setSettings] = useState(false)
  const [signIn, setSignIn] = useState(false)
  const { user } = useAuth()
  const { course, setCourse } = useCourse()
  const uid = user?.id ?? 'guest'
  const synced = useSynced(user?.id)
  const resume = resumeTarget(uid, course)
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
            {resume && (
              <Link to={resume.path} onClick={() => { if (resume.course) setCourse(resume.course) }} className="mt-5 flex min-h-[44px] items-center gap-3 rounded-xl bg-sky-500/10 px-4 py-3 hover:bg-sky-500/20">
                <Play size={18} aria-hidden className="shrink-0 text-sky-600 dark:text-sky-400" />
                <span className="min-w-0">
                  <span className="block font-medium">Continue where you left off</span>
                  <span className="block text-sm text-slate-600 dark:text-slate-400">{resume.label}</span>
                </span>
              </Link>
            )}
            <ul className="mt-6 divide-y divide-slate-200/70 dark:divide-white/10">
              {rows.map((r) => {
                const s = STATUS[r.status]
                const n = r.count(uid, synced)
                const passed = `${n.done} of ${n.total} ${r.unit} ${r.verb}`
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
                        {n.started ? (
                          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="w-32"><ProgressBar pct={Math.round((n.done / n.total) * 100)} label={`${r.name} progress`} /></span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">{passed}</span>
                          </span>
                        ) : (
                          <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{n.total} {n.total === 1 ? r.unit.slice(0, -1) : r.unit}, not started</span>
                        )}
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

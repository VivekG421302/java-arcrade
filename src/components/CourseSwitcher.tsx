import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown } from 'lucide-react'
import { COURSE_IDS, COURSE_META, COURSES, type CourseId } from '../lib/content'
import { useCourse } from '../hooks/useCourse'
import { CONTENT_COURSES, MODULES, courseHome } from '../courses/registry'
import { tip } from '../lib/shortcuts'

const counts = (c: CourseId, d: (typeof COURSES)[CourseId]) =>
  [`${d.phases.length} ${COURSE_META[c].unit.toLowerCase()}s`, d.questions.length ? `${d.questions.length} problems` : '', d.projects.length ? `${d.projects.length} projects` : ''].filter(Boolean).join(' · ')

function useSwitch() {
  const { course, setCourse } = useCourse()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const module = MODULES.find((m) => pathname === m.path || pathname.startsWith(`${m.path}/`))
  return { course, module, nav, pick: (c: CourseId) => { if (c !== course || module) { setCourse(c); nav(courseHome(c)) } } }
}

/** Course selector for the middle of the top bar. */
function CourseDropdown() {
  const { course, pick, module, nav } = useSwitch()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', down)
    window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', down); window.removeEventListener('keydown', esc) }
  }, [open])
  const Icon = module?.icon ?? CONTENT_COURSES[course].icon
  const label = module?.name ?? COURSE_META[course].name
  return (
    <div ref={ref} className="relative min-w-0 max-w-full">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`Course: ${label}. Change course`} {...tip('Choose course', 'course')} onClick={() => setOpen(!open)}
        className="inline-flex h-11 min-w-[44px] max-w-full items-center justify-center gap-2 rounded-xl px-3 max-sm:gap-[2px] max-sm:px-[4px] text-sm font-semibold text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10">
        <Icon size={17} aria-hidden className="shrink-0 max-sm:hidden" />
        <span className="truncate">{label}</span>
        <ChevronDown size={14} aria-hidden className={`shrink-0 text-slate-500 transition-transform max-[400px]:hidden ${open ? 'rotate-180' : ''}`} />
      </button>
      <div className="pointer-events-none absolute left-1/2 top-12 z-40 w-64 max-w-[90vw] -translate-x-1/2 max-sm:fixed max-sm:top-14">
        <AnimatePresence>
          {open && (
            <motion.ul role="listbox" aria-label="Course" initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={{ duration: 0.15 }}
              className="pointer-events-auto rounded-xl bg-white p-1 shadow-xl ring-1 ring-slate-200 dark:bg-[#171a20] dark:ring-white/10">
              {COURSE_IDS.map((c) => {
                const I = CONTENT_COURSES[c].icon, d = COURSES[c]
                return (
                  <li key={c} role="option" aria-selected={!module && course === c}>
                    <button type="button" onClick={() => { pick(c); setOpen(false) }}
                      className="flex min-h-[48px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-900/5 dark:hover:bg-white/10">
                      <I size={18} aria-hidden className="shrink-0 text-slate-600 dark:text-slate-300" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{COURSE_META[c].name}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">{counts(c, d)}</span>
                      </span>
                      {!module && course === c && <Check size={16} aria-hidden className="shrink-0 text-sky-600 dark:text-sky-400" />}
                    </button>
                  </li>
                )
              })}
              {MODULES.map((m) => (
                <li key={m.id} role="option" aria-selected={module?.id === m.id}>
                  <button type="button" onClick={() => { nav(m.path); setOpen(false) }}
                    className="flex min-h-[48px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-900/5 dark:hover:bg-white/10">
                    <m.icon size={18} aria-hidden className="shrink-0 text-slate-600 dark:text-slate-300" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{m.name}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">{m.summary}</span>
                    </span>
                    {module?.id === m.id && <Check size={16} aria-hidden className="shrink-0 text-sky-600 dark:text-sky-400" />}
                  </button>
                </li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

/** Compact course selector for the top bar. */
export default function CourseSwitcher() {
  return <CourseDropdown />
}

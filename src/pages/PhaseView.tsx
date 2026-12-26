import { courseHome } from '../courses/registry'
import { Check, Lock } from 'lucide-react'
import { Fragment, useEffect } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { useCourse } from '../hooks/useCourse'
import { useProgress } from '../hooks/useProgress'
import { Markdown } from '../components/content'
import { PhaseBadge, ProgressBar } from '../components/ui'
import ExerciseCard from '../components/ExerciseCard'
import { exercisesOf } from '../lib/exercises'
import { useExercises } from '../hooks/useExercises'

export default function PhaseView() {
  const { id } = useParams()
  const { data, meta, course } = useCourse()
  const { isDone: exDone } = useExercises()
  const PHASES = data.phases
  const unit = meta.unit
  const { hash } = useLocation()
  const { statusOf, row, readPct, isRead, toggleRead } = useProgress()
  const phase = PHASES.find((p) => p.id === Number(id))
  useEffect(() => { if (hash) setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 50) }, [hash, id])
  if (!phase) return <Navigate to={courseHome(meta.id)} replace />
  const st = statusOf(phase.id)
  if (st === 'locked')
    return (
      <div className="py-16 text-center">
        <Lock size={48} aria-hidden className="mx-auto text-slate-400" />
        <h1 className="mt-4 text-2xl font-bold">{unit} {phase.id} is locked</h1>
        <p className="mt-2 text-slate-500">Pass the {unit} {phase.id - 1} test with 80% or higher to unlock it.</p>
        <Link to={`/phase/${phase.id - 1}`} className="mt-6 inline-flex min-h-[44px] items-center rounded-md bg-sky-600 px-5 font-medium text-white">Go to {unit} {phase.id - 1}</Link>
      </div>
    )
  const pct = readPct(phase)
  const score = row(phase.id)?.test_score
  const exs = meta.ide ? exercisesOf(course).filter((e) => e.module === phase.id) : []   // hands-on exercises placed between this module's sections
  return (
    <article>
      <header className="badge-box mb-8">
        <PhaseBadge status={st} score={score != null ? Math.round(score) : null} pct={pct} />
        <h1 className="mt-3 text-3xl font-bold tracking-tight">{unit} {phase.id}: {phase.title}</h1>
        <div className="mt-4"><ProgressBar pct={pct} label="Sections read" /><p className="mt-1 text-xs text-slate-500">{pct}% of sections read{exs.length > 0 && ` · ${exs.filter((e) => exDone(e.id)).length}/${exs.length} exercises done`}</p></div>
      </header>
      {phase.sections.map((s, i) => (
        <Fragment key={s.id}>
        <section id={s.id} className="scroll-mt-20 py-10 [&:not(:first-of-type)]:border-t [&:not(:first-of-type)]:border-slate-200/70 [&:not(:first-of-type)]:dark:border-white/10">
          <h2 className="text-2xl font-semibold">{s.title}</h2>
          <Markdown md={s.md} />
          <button type="button" aria-pressed={isRead(s.id)} onClick={() => toggleRead(s.id)}
            className={`mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-md border px-4 text-sm ${isRead(s.id) ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500' : 'border-slate-400'}`}>
            {isRead(s.id) ? <><Check size={16} aria-hidden /> Marked as read</> : 'Mark as read'}
          </button>
        </section>
        {exs.filter((e) => e.after === i + 1).map((e) => <ExerciseCard key={e.id} ex={e} />)}
        </Fragment>
      ))}
      <footer className="mt-10 border-t border-slate-200/70 pt-6 dark:border-white/10">
        <Link to={`/phase/${phase.id}/test`} className="inline-flex min-h-[44px] items-center rounded-md bg-sky-600 px-5 font-medium text-white">{st === 'completed' ? `Retake ${unit.toLowerCase()} test` : `Take ${unit.toLowerCase()} test`}</Link>
        <p className="mt-2 text-xs text-slate-400">5 questions · 80% to pass · 3 attempts per session</p>
      </footer>
    </article>
  )
}

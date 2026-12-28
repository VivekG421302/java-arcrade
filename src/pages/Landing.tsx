import { Link } from 'react-router-dom'
import { useCourse } from '../hooks/useCourse'
import { useIde } from '../hooks/useIde'
import { useAuth } from '../hooks/useAuth'
import { useProgress } from '../hooks/useProgress'
import { PhaseBadge, ProgressBar } from '../components/ui'

export default function Landing() {
  const { data: content, meta } = useCourse()
  const unit = meta.unit
  const PHASES = content.phases
  const { statusOf, row, readPct } = useProgress()
  const { enabled } = useAuth()
  const ide = useIde()
  const done = PHASES.filter((p) => statusOf(p.id) === 'completed').length
  const next = PHASES.find((p) => statusOf(p.id) === 'in_progress')   // undefined once every test is passed
  const started = done > 0 || (next != null && readPct(next) > 0)
  const parts = ([
    ['/questions', 'Question Bank', content.questions.length],
    ['/anti-patterns', 'Code Review Anti-Patterns', content.antiPatterns.length + content.antiMatrix.length],
    ['/scenarios', 'Production Scenarios', content.scenarios.length + content.scenarioMatrix.length],
    ['/projects', 'Projects to Build', content.projects.length],
  ] as const).filter(([, , n]) => n > 0)
  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">{meta.title}</h1>
      <p className="mt-2 font-serif text-slate-500">{meta.tagline} Score 80% on each {unit.toLowerCase()} test to unlock the next.</p>
      {!enabled && <p className="mt-2 text-xs text-slate-400">Guest mode: progress is saved in this browser.</p>}
      {next && (
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link to={`/phase/${next.id}`} className="inline-flex min-h-[44px] items-center rounded-md bg-sky-600 px-5 font-medium text-white hover:bg-sky-500">{started ? 'Continue' : 'Start'} {unit} {next.id}</Link>
          <p className="text-sm text-slate-500 dark:text-slate-400">{done} of {PHASES.length} {unit.toLowerCase()} tests passed</p>
        </div>
      )}
      <ul className="badge-box mt-6 divide-y divide-slate-200/70 dark:divide-white/10">
        {PHASES.map((p) => {
          const st = statusOf(p.id)
          const score = row(p.id)?.test_score
          const inner = (
            <>
              <div className={`min-w-0 flex-1 ${st === 'locked' ? 'opacity-50' : ''}`}>   {/* only the title dims, never the chip */}
                <p className="font-semibold">{unit} {p.id}: {p.title}</p>
                {st === 'in_progress' && <div className="mt-2 max-w-xs"><ProgressBar pct={readPct(p)} label={`${unit} ${p.id} read progress`} /></div>}
              </div>
              <PhaseBadge status={st} score={score != null ? Math.round(score) : null} pct={readPct(p)} />
            </>
          )
          return (
            <li key={p.id}>
              {st === 'locked' ? (
                <div data-tip={`Complete ${unit} ${p.id - 1} test to unlock`} data-tip-start="" className="group/row flex items-center gap-4 py-4">{inner}</div>
              ) : (
                <Link to={`/phase/${p.id}`} className="group/row flex items-center gap-4 py-4 hover:text-sky-500">{inner}</Link>
              )}
            </li>
          )
        })}
      </ul>
      <ul className="mt-10 space-y-1">
        {parts.map(([to, t, n]) => (
          <li key={to}><Link to={to} className="flex min-h-[44px] items-baseline justify-between py-2 hover:text-sky-500"><span className="font-medium">{t}</span><span className="text-sm text-slate-400">{n}</span></Link></li>
        ))}
      </ul>
      {meta.id === 'gha' && <button type="button" onClick={() => ide.openFor(null)} className="mt-8 flex min-h-[44px] w-full items-center justify-between rounded-xl bg-emerald-500/15 px-4 py-3 font-medium hover:text-emerald-500"><span>Open the Timeline lab beside your lessons</span><span aria-hidden>→</span></button>}
    </div>
  )
}

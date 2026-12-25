import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { run } from './engine/git'
import { build, TASKS } from './engine/tasks'
import { byTime, ancestors, filesAt, short, subject, changedPaths, type Repo } from './engine/repo'
import { decorations } from './engine/git'
import { diffLines } from './engine/diff3'

const COLORS = ['#10b981', '#0ea5e9', '#f59e0b', '#a78bfa', '#f472b6']
const KEY = 'gha:v1:lab:'
const load = (id: string): Repo => {
  try { const s = localStorage.getItem(KEY + id); if (s) return JSON.parse(s) as Repo } catch { /* start fresh */ }
  return build(TASKS.find((t) => t.id === id)!.setup)
}

/** One lane per branch; main is always leftmost. Commits no branch or tag reaches are hidden. */
function layout(r: Repo) {
  const names = Object.keys(r.branches).sort((a, b) => (a === 'main' ? -1 : b === 'main' ? 1 : a.localeCompare(b)))
  const tips = [...names.map((n) => r.branches[n]), ...Object.values(r.tags), ...(r.head.commit ? [r.head.commit] : [])]
  const rows = byTime(r, new Set(tips.flatMap((t) => [...ancestors(r, t)])))
  const lane: Record<string, number> = {}
  let next = 0
  const claim = (from: string | undefined) => {
    if (!from || from in lane) return
    for (let id: string | undefined = from; id && !(id in lane); id = r.commits[id].parents[0]) lane[id] = next
    next++
  }
  tips.forEach(claim)
  rows.forEach((c) => claim(c.id))
  return { rows, lane, width: 24 + next * 22 }
}

function Tree({ repo, sel, onSel }: { repo: Repo; sel: string | null; onSel: (id: string) => void }) {
  const { rows, lane, width } = layout(repo)
  const H = 52, x = (id: string) => 14 + lane[id] * 22
  const y = Object.fromEntries(rows.map((c, i) => [c.id, i * H + H / 2]))
  return (
    <div className="relative">
      <svg width={width} height={rows.length * H} className="absolute left-0 top-0" aria-hidden>
        {rows.flatMap((c) => c.parents.map((p) => <path key={c.id + p} fill="none" strokeWidth={2} stroke={COLORS[Math.max(lane[c.id], lane[p]) % 5]} d={`M${x(c.id)},${y[c.id]} C${x(c.id)},${y[c.id] + 30} ${x(p)},${y[p] - 30} ${x(p)},${y[p]}`} />))}
        {rows.map((c) => <circle key={c.id} cx={x(c.id)} cy={y[c.id]} r={sel === c.id ? 9 : 6} fill={COLORS[lane[c.id] % 5]} />)}
      </svg>
      {rows.map((c) => (
        <button key={c.id} onClick={() => onSel(c.id)} style={{ height: H, paddingLeft: width }} className={`flex w-full min-w-0 flex-col justify-center rounded-lg pr-2 text-left ${sel === c.id ? 'bg-sky-500/10' : ''}`}>
          <span className="w-full truncate text-sm">{subject(c)}</span>
          <span className="w-full truncate font-mono text-xs text-slate-500">{short(c.id)} {decorations(repo, c.id).join(', ')}</span>
        </button>
      ))}
    </div>
  )
}

export default function Lab() {
  const [taskId, setTaskId] = useState('free')
  const [repo, setRepo] = useState(() => load('free'))
  const [log, setLog] = useState<string[]>([])
  const [cmd, setCmd] = useState('')
  const [name, setName] = useState('apollo')
  const [sel, setSel] = useState<string | null>(null)
  const [hint, setHint] = useState(false)
  const task = TASKS.find((t) => t.id === taskId)!

  useEffect(() => { try { localStorage.setItem(KEY + taskId, JSON.stringify(repo)) } catch { /* not saved */ } }, [repo, taskId])

  const exec = (...lines: string[]) => {
    let r = repo
    const out: string[] = []
    for (const l of lines) { const x = run(r, l); r = x.repo; out.push('$ ' + l, x.out); if (x.code) break }
    setRepo(r)
    setLog((o) => [...o, ...out.filter(Boolean)].slice(-60))
  }
  const open = (id: string) => { setTaskId(id); setRepo(load(id)); setLog([]); setSel(null); setHint(false) }
  const reset = () => { setRepo(build(task.setup)); setLog([]); setSel(null) }
  const others = Object.keys(repo.branches).filter((b) => b !== repo.head.branch)
  const picked = sel ? repo.commits[sel] : undefined
  const btn = 'min-h-[44px] rounded-lg bg-slate-100 px-3 text-sm hover:text-sky-500 dark:bg-white/10'
  const field = 'min-h-[44px] min-w-0 rounded-lg border border-slate-300 bg-transparent px-3 dark:border-white/20'

  return (
    <div className="min-h-screen bg-white p-3 text-slate-800 dark:bg-[#0f1115] dark:text-slate-100">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <Link to="/" className={btn + ' flex items-center'}>← Course</Link>
        <h1 className="mr-auto font-semibold">Timeline lab</h1>
        <select aria-label="Practice task" value={taskId} onChange={(e) => open(e.target.value)} className={field + ' bg-white dark:bg-[#0f1115]'}>
          {TASKS.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
        <button onClick={reset} className={btn}>Reset</button>
      </header>
      <p className="rounded-lg bg-sky-500/10 p-3 text-sm">
        {task.done(repo) && <strong className="text-emerald-500">✓ Solved. </strong>}{task.goal}{' '}
        <button className="underline" onClick={() => setHint(!hint)}>Hint</button>{hint && <span className="block text-slate-500">{task.hint}</span>}
      </p>
      <p className="mt-1 text-xs text-slate-500">Pretend Git in your browser: one repository, common commands only, no interactive rebase or stash. Nothing touches a real GitHub account.</p>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <section aria-label="Branch tree" className="min-w-0">
          <Tree repo={repo} sel={sel} onSel={setSel} />
          {picked && (
            <div className="mt-2 rounded-lg bg-slate-100 p-3 text-xs dark:bg-white/5">
              <p className="font-medium">{picked.message}</p>
              <div className="my-2 flex flex-wrap gap-2">
                <button className={btn} onClick={() => exec(`git revert ${picked.parents.length > 1 ? '-m 1 ' : ''}${short(picked.id)}`)}>Revert</button>
                <button className={btn} onClick={() => exec(`git cherry-pick ${short(picked.id)}`)}>Cherry-pick</button>
                <button className={btn} onClick={() => exec(`git branch ${name} ${short(picked.id)}`)}>Branch here</button>
              </div>
              {changedPaths(filesAt(repo, picked.parents[0] ?? null), picked.files).map((p) => <pre key={p} className="overflow-x-auto">{p + '\n' + diffLines(filesAt(repo, picked.parents[0] ?? null)[p] ?? '', picked.files[p] ?? '').join('\n')}</pre>)}
            </div>
          )}
        </section>
        <section aria-label="Work area" className="min-w-0 space-y-3">
          <p className="text-sm">On <strong className="font-mono">{repo.head.branch ?? 'detached HEAD'}</strong>{repo.pending && <span className="text-amber-500"> — {repo.pending.kind} in progress</span>}</p>
          <div className="flex gap-2">
            <input aria-label="New branch name" value={name} onChange={(e) => setName(e.target.value.replace(/[^\w./-]/g, ''))} className={field + ' flex-1'} />
            <button className={btn} onClick={() => name && exec(`git switch -c ${name}`)}>New branch</button>
          </div>
          <button className={btn} onClick={() => exec(`echo "entry ${Object.keys(repo.commits).length}" >> events.txt`, 'git add .', `git commit -m "Entry ${Object.keys(repo.commits).length}"`)}>+ Commit</button>
          {others.map((b) => (
            <div key={b} className="flex flex-wrap items-center gap-2">
              <span className="mr-auto font-mono text-sm">{b}</span>
              {(['switch', 'merge', 'rebase'] as const).map((v) => <button key={v} className={btn} onClick={() => exec(`git ${v} ${b}`)}>{v}</button>)}
              <button className={btn} onClick={() => exec(`git branch -d ${b}`)}>delete</button>
            </div>
          ))}
          {Object.keys(repo.work).sort().map((p) => (
            <label key={p} className="block text-xs text-slate-500">{p}{repo.pending?.conflicts.includes(p) && ' (conflict: edit, then Stage all, then Commit staged)'}
              <textarea value={repo.work[p]} onChange={(e) => setRepo({ ...repo, work: { ...repo.work, [p]: e.target.value } })} rows={Math.min(8, repo.work[p].split('\n').length + 1)} spellCheck={false} className={field + ' block w-full py-2 font-mono text-sm text-slate-800 dark:text-slate-100'} />
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            {['git status', 'git add .', repo.pending ? 'git commit --no-edit' : 'git commit -m "Staged work"', 'git merge --abort', 'git rebase --continue'].map((c, i) => <button key={c} className={btn} onClick={() => exec(c)}>{['Status', 'Stage all', 'Commit staged', 'Abort merge', 'Continue rebase'][i]}</button>)}
          </div>
          <pre aria-live="polite" className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-black p-3 text-xs text-slate-200">{log.join('\n') || 'Command output appears here.'}</pre>
          <form onSubmit={(e) => { e.preventDefault(); if (cmd.trim()) exec(cmd); setCmd('') }} className="flex gap-2">
            <input aria-label="Type a git command" value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="git log --oneline" autoCapitalize="off" autoCorrect="off" spellCheck={false} className={field + ' flex-1 font-mono text-base'} />
            <button className={btn}>Run</button>
          </form>
        </section>
      </div>
    </div>
  )
}

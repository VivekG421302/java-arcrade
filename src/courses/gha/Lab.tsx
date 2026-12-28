import { useEffect, useRef, useState } from 'react'
import { run } from './engine/git'
import { blockers, conflicted } from './engine/pr'
import { build, TASKS } from './engine/tasks'
import { byTime, ancestors, filesAt, short, subject, changedPaths, headId, type Repo } from './engine/repo'
import { diffLines } from './engine/diff3'

const COLORS = ['#8b7cf6', '#38bdf8', '#f472b6', '#fbbf24', '#34d399']
const KEY = 'gha:v2:lab:'
const load = (id: string): Repo => {
  try { const s = localStorage.getItem(KEY + id); if (s) return JSON.parse(s) as Repo } catch { /* start fresh */ }
  return build(TASKS.find((t) => t.id === id)!.setup)
}

/** One lane per branch; main is always leftmost. Commits no branch or tag reaches are hidden. */
function layout(r: Repo) {
  const names = Object.keys(r.branches).sort((a, b) => Number(b === 'main') - Number(a === 'main'))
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
  return { rows, lane }
}

const W = 76, LANE = 66

// All motion lives here, and all of it switches off for people who ask for reduced motion.
const MOTION = `
.tl g[role=button]:focus{outline:none}.tl g[role=button]:focus-visible circle:nth-of-type(2){stroke:#fff;stroke-width:3}
.tl-draw{stroke-dasharray:1;animation:tl-draw .7s cubic-bezier(.4,0,.2,1) backwards}
.tl-line{transition:d .5s cubic-bezier(.4,0,.2,1)}
.tl-move{transition:transform .5s cubic-bezier(.34,1.3,.64,1)}
.tl-pop{animation:tl-pop .45s cubic-bezier(.34,1.56,.64,1) backwards}
.tl-dot{transition:r .2s}.tl g[role=button]:hover .tl-dot{r:12px}
.tl-pulse{animation:tl-pulse 1.8s ease-in-out infinite}
.tl-rise{animation:tl-rise .4s ease-out backwards}
.tl button{transition:transform .12s,color .15s}.tl button:active{transform:scale(.95)}
@keyframes tl-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes tl-pop{from{opacity:0;transform:scale(0)}}
@keyframes tl-pulse{50%{opacity:.35}}
@keyframes tl-rise{from{opacity:0;transform:translateY(8px)}}
@media (prefers-reduced-motion:reduce){.tl *{animation:none!important;transition:none!important}}
`

/** Left is the past. main runs through the middle; other timelines split off above and below it. */
function Tree({ repo, sel, onSel }: { repo: Repo; sel: string | null; onSel: (id: string) => void }) {
  const { rows, lane } = layout(repo)
  const box = useRef<HTMLDivElement>(null)
  const settled = useRef(false)
  useEffect(() => { settled.current = true }, [])
  // First view: the history plays from the past. Later: a new dot lands as its line arrives.
  const delay = (i: number) => `${settled.current ? 0.45 : Math.min(i * 0.07, 1.2)}s`
  const move = (px: number, py: number) => ({ transform: `translate(${px}px, ${py}px)` })
  const nodes = [...rows].reverse()
  const col = Object.fromEntries(nodes.map((c, i) => [c.id, i]))
  const side = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2)
  const names = Object.keys(repo.branches).sort((a, b) => Number(b === 'main') - Number(a === 'main'))

  // A branch with no commit of its own still shows as a new strand, so creating it is visible.
  let lanes = Math.max(0, ...Object.values(lane)) + 1
  const used = new Set<number>()
  const tips = names.map((n) => {
    const id = repo.branches[n]
    const own = !used.has(lane[id])
    const l = own ? lane[id] : lanes++
    used.add(l)
    return { n, id, l, own }
  })
  const ys = [...Object.values(lane), ...tips.map((t) => t.l)].map(side)
  const top = Math.min(-1, ...ys), bottom = Math.max(1, ...ys)
  const x = (id: string) => 40 + col[id] * W
  const yl = (l: number) => (side(l) - top) * LANE + 40
  const y = (id: string) => yl(lane[id])
  const width = 40 + nodes.length * W + 80, height = (bottom - top) * LANE + 80
  const colour = (l: number) => COLORS[l % COLORS.length]
  const bend = (x1: number, y1: number, x2: number, y2: number) => `C${x1 + (x2 - x1) / 2},${y1} ${x1 + (x2 - x1) / 2},${y2} ${x2},${y2}`
  const path = (p: string, c: string, merge: boolean) => {
    const [x1, y1, x2, y2] = [x(p), y(p), x(c), y(c)]
    if (y1 === y2) return `M${x1},${y1} H${x2}`
    return merge ? `M${x1},${y1} H${x2 - W} ${bend(x2 - W, y1, x2, y2)}` : `M${x1},${y1} ${bend(x1, y1, x1 + W, y2)} H${x2}`
  }
  const head = headId(repo)
  const headTip = tips.find((t) => t.n === repo.head.branch)
  const at = (t: { id: string; l: number; own: boolean }) => ({ x: x(t.id) + (t.own ? 0 : 52), y: yl(t.l) })

  useEffect(() => { box.current?.scrollTo({ left: width, behavior: 'smooth' }) }, [width])

  return (
    <div ref={box} className="overflow-x-auto rounded-xl bg-black">
      <svg width={width} height={height} className="mx-auto block">
        {nodes.flatMap((c) => c.parents.map((p, i) => {
          const colr = colour(i ? lane[p] : lane[c.id])
          const d = path(p, c.id, i > 0)
          return <g key={c.id + p} fill="none" stroke={colr} strokeLinecap="round"><path d={d} style={{ d: `path("${d}")`, animationDelay: delay(col[c.id]) }} strokeWidth={14} opacity={0.18} className="tl-line tl-rise" /><path d={d} style={{ d: `path("${d}")`, animationDelay: delay(Math.max(0, col[c.id] - 1)) }} strokeWidth={5} pathLength={1} className="tl-line tl-draw" /></g>
        }))}
        {tips.filter((t) => !t.own).map((t) => <path key={t.n} d={`M${x(t.id)},${y(t.id)} ${bend(x(t.id), y(t.id), at(t).x, at(t).y)}`} fill="none" stroke={colour(t.l)} strokeWidth={5} strokeLinecap="round" pathLength={1} className="tl-draw" />)}
        {nodes.map((c) => (
          <g key={c.id} role="button" tabIndex={0} aria-label={`Commit ${subject(c)}`} aria-pressed={sel === c.id} onClick={() => onSel(c.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSel(c.id) } }} className="tl-move cursor-pointer" style={move(x(c.id), y(c.id))}>
            <circle r={22} fill="transparent" />
            <g className="tl-pop" style={{ animationDelay: delay(col[c.id]) }}>
              <circle r={sel === c.id ? 12 : 9} fill={colour(lane[c.id])} className="tl-dot" />
              <circle r={4} fill="#fff" pointerEvents="none" />
            </g>
          </g>
        ))}
        {tips.filter((t) => !t.own).map((t) => <g key={t.n} className="tl-move" style={move(at(t).x, at(t).y)}><circle r={8} fill="#000" stroke={colour(t.l)} strokeWidth={4} className="tl-pop" style={{ animationDelay: '.5s' }} /></g>)}
        {tips.map((t) => {
          const w = t.n.length * 7 + 18, p = at(t), below = side(t.l) > 0
          return <g key={t.n} pointerEvents="none" className="tl-move" style={move(p.x, p.y)}><g className="tl-rise" style={{ animationDelay: delay(col[t.id]) }}><rect x={-w / 2} y={below ? 14 : -34} width={w} height={20} rx={10} fill={colour(t.l)} /><text y={below ? 28 : -20} textAnchor="middle" className="fill-black font-mono text-[11px]">{t.n}</text></g></g>
        })}
        {head && <g className="tl-move" pointerEvents="none" style={move(headTip ? at(headTip).x : x(head), headTip ? at(headTip).y : y(head))}><circle r={18} fill="none" stroke="#f472b6" strokeWidth={3} className="tl-pulse" /></g>}
      </svg>
    </div>
  )
}

export default function Lab({ onClose }: { onClose: () => void }) {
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
    <div className="tl min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
      <style>{MOTION}</style>
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto font-semibold">Timeline lab</h1>
        <select aria-label="Practice task" value={taskId} onChange={(e) => open(e.target.value)} className={field + ' bg-white dark:bg-[#0f1115]'}>
          {TASKS.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
        <button onClick={reset} className={btn}>Reset</button>
        <button onClick={onClose} aria-label="Close the lab" className={btn}>✕</button>
      </header>
      <p className="rounded-lg bg-sky-500/10 p-3 text-sm">
        {task.done(repo) && <strong className="tl-pop inline-block text-emerald-500">✓ Solved. </strong>}{task.goal}{' '}
        <button type="button" aria-expanded={hint} className="px-2 py-3 underline" onClick={() => setHint(!hint)}>Hint</button>{hint && <span className="block text-slate-500">{task.hint}</span>}
      </p>
      {task.stages && <ul className="mt-2 text-sm">{task.stages.map(([label, ok]) => <li key={label + ok(repo)} className={ok(repo) ? 'tl-rise text-emerald-500' : ''}>{ok(repo) ? '✓' : '○'} {label}</li>)}</ul>}
      <details className="mt-1 text-xs text-slate-500"><summary className="min-h-[44px] cursor-pointer py-3">How real is this?</summary>Pretend Git in your browser: one repository, common commands only, no interactive rebase or stash. The runner knows only push, pull_request, workflow_dispatch (no inputs), branch, tag and path filters using * ** and !, needs, run steps (echo, cat, ls, npm test), checkout and setup-node, matrix, if, job outputs, artifacts, a simplified cache, reusable workflows and composite actions from this repository (one level, no outputs), secrets and contents permission (read only by default here; on GitHub the default is a setting), runs matrix jobs one after another, environment approval through the lab-only environment and approve commands, a short list of branch rules set with the lab-only protect command, and its error wording differs from GitHub. Nothing touches a real GitHub account.</details>
      <div className="mt-3 space-y-4">
        <section aria-label="Branch tree" className="min-w-0">
          <Tree repo={repo} sel={sel} onSel={setSel} />
          {picked && (
            <div key={picked.id} className="tl-rise mt-2 rounded-lg bg-slate-100 p-3 text-xs dark:bg-white/5">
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
        <section aria-label="Work area" className="mx-auto max-w-3xl min-w-0 space-y-3">
          <p className="text-sm">On <strong className="font-mono">{repo.head.branch ?? 'detached HEAD'}</strong>{repo.pending && <span className="text-amber-500"> — {repo.pending.kind} in progress</span>}</p>
          <div className="flex gap-2">
            <input aria-label="New branch name" value={name} onChange={(e) => setName(e.target.value.replace(/[^\w./-]/g, ''))} className={field + ' flex-1'} />
            <button className={btn} onClick={() => name && exec(`git switch -c ${name}`)}>New branch</button>
          </div>
          <button className={btn} onClick={() => exec(`echo "entry ${Object.keys(repo.commits).length}" >> events.txt`, 'git add .', `git commit -m "Entry ${Object.keys(repo.commits).length}"`)}>+ Commit</button>
          <div className="space-y-2 rounded-lg bg-slate-100 p-2 text-sm dark:bg-white/5">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="mr-auto">Pull requests</strong>
              <button className={btn} onClick={() => exec(repo.upstream[repo.head.branch ?? ''] ? 'git push' : `git push -u origin ${repo.head.branch}`)}>Push</button>
              <button className={btn} onClick={() => exec('gh pr create')}>Open pull request</button>
              <button className={btn} onClick={() => exec('git pull')}>Pull</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="mr-auto">main rules: {repo.protection ? ['pull request', ...repo.protection.checks.map((c) => `check ${c}`), ...(repo.protection.review ? ['review'] : []), ...(repo.protection.upToDate ? ['up to date'] : [])].join(', ') : 'none'}</span>
              <button className={btn} onClick={() => exec('protect --require-pr --check test')}>Require test</button>
              <button className={btn} onClick={() => exec('protect --clear')}>Clear rules</button>
            </div>
            {(repo.prs ?? []).map((p) => (
              <div key={p.id} className="space-y-1">
                <p>#{p.id} <span className="font-mono">{p.head} → {p.base}</span> · {p.state}{p.state === 'open' && repo.origin.branches[p.head] && conflicted(repo, p).length > 0 && <span className="text-amber-500"> · has conflicts</span>}</p>
                {p.state === 'open' && repo.origin.branches[p.head] && blockers(repo, p).map((b) => <p key={b} className="text-amber-500">{b}</p>)}
                {p.note && <p className={p.review === 'approved' ? 'text-emerald-500' : 'text-amber-500'}>keeper: {p.note}</p>}
                {p.state === 'open' && (
                  <div className="flex flex-wrap gap-2">
                    <button className={btn} onClick={() => exec(`gh pr edit ${p.id} --add-reviewer keeper`)}>Request review</button>
                    {(['merge', 'squash', 'rebase'] as const).map((m) => <button key={m} className={btn} onClick={() => exec(`gh pr merge ${p.id} --${m}`)}>{m === 'merge' ? 'Merge commit' : m === 'squash' ? 'Squash and merge' : 'Rebase and merge'}</button>)}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="space-y-1 rounded-lg bg-slate-100 p-2 text-sm dark:bg-white/5">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="mr-auto">Workflow runs</strong>
              {Object.keys(filesAt(repo, repo.origin.branches.main ?? null)).filter((p) => p.startsWith('.github/workflows/') && filesAt(repo, repo.origin.branches.main)[p].includes('workflow_dispatch')).map((p) => <button key={p} className={btn} onClick={() => exec(`gh workflow run ${p.split('/').pop()}`)}>Run {p.split('/').pop()}</button>)}
            </div>
            {(repo.secrets || repo.releases?.length) && <p className="text-xs">Secrets: {Object.keys(repo.secrets ?? {}).join(', ') || 'none'} · Releases: {repo.releases?.join(', ') || 'none'}</p>}
            {repo.environments && <p className="text-xs">Production shows: <span className="font-mono">{[...(repo.deployments ?? [])].reverse().find((d) => d.env === 'production')?.content || 'nothing yet'}</span></p>}
            {repo.runs?.filter((x) => x.status === 'waiting').map((x) => <button key={x.id} className={btn} onClick={() => exec(`approve ${x.id}`)}>Approve deployment (run {x.id})</button>)}
            {!repo.runs?.length && <p className="text-slate-500">None yet. Runs start when you push a commit that holds a workflow file.</p>}
            {[...(repo.runs ?? [])].reverse().slice(0, 6).map((x) => (
              <details key={x.id + x.status} className="tl-rise" open={x.id === repo.runs!.length}>
                <summary className="min-h-[44px] cursor-pointer py-3"><span className={x.status === 'success' ? 'text-emerald-500' : x.status === 'waiting' ? 'tl-pulse inline-block text-amber-500' : 'text-red-500'}>{x.status === 'success' ? '✓' : x.status === 'waiting' ? '…' : '✗'}</span> {x.name} · {x.event} · {x.branch} · <span className="font-mono">{x.sha}</span></summary>
                {x.error && <pre className="whitespace-pre-wrap text-xs text-red-500">{x.error}</pre>}
                {Object.keys(x.artifacts ?? {}).length > 0 && <p className="text-xs">Artifacts: {Object.keys(x.artifacts!).join(', ')}</p>}
                {x.jobs.map((j, i) => <div key={j.name + j.status} className="tl-rise mb-2" style={{ animationDelay: `${i * 0.35}s` }}><p>{j.status === 'success' ? '✓' : j.status === 'failure' ? '✗' : '⊘'} job {j.name} ({j.status}){!!j.needs?.length && <span className="text-slate-500"> · needs {j.needs.join(', ')}</span>}</p><pre className="max-h-40 overflow-auto rounded bg-black p-2 text-xs text-slate-200">{j.log.join('\n')}</pre></div>)}
              </details>
            ))}
          </div>
          {others.map((b) => (
            <div key={b} className="flex flex-wrap items-center gap-2">
              <span className="mr-auto font-mono text-sm">{b}</span>
              {(['switch', 'merge', 'rebase'] as const).map((v) => <button key={v} className={btn} onClick={() => exec(`git ${v === 'merge' ? 'merge --no-ff' : v} ${b}`)}>{v}</button>)}
              <button className={btn} onClick={() => exec(`git branch -d ${b}`)}>delete</button>
            </div>
          ))}
          {Object.keys(repo.work).sort().map((p) => (
            <label key={p} className="block text-xs text-slate-500">{p}{repo.pending?.conflicts.includes(p) && ' (conflict: edit, then Stage all, then Commit staged)'}
              <textarea value={repo.work[p]} onChange={(e) => setRepo({ ...repo, work: { ...repo.work, [p]: e.target.value } })} rows={Math.min(14, repo.work[p].split('\n').length + 1)} spellCheck={false} className={field + ' block w-full py-2 font-mono text-sm text-slate-800 dark:text-slate-100'} />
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

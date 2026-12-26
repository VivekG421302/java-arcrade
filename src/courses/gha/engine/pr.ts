// Pretend pull requests. They live on origin, like on github.com.
import { trigger } from './actions'
import { ancestors, byTime, changedPaths, fail, makeCommit, mergeBase, mergeFiles, subject, type Repo } from './repo'

export interface PR { id: number; head: string; base: string; title: string; state: 'open' | 'merged'; review: 'none' | 'approved' | 'changes'; note: string }

const merged = (r: Repo, base: string, ours: string, theirs: string, from = mergeBase(r, ours, theirs)) =>
  mergeFiles(from ? r.commits[from].files : {}, r.commits[ours].files, r.commits[theirs].files, base, 'the pull request')

const find = (r: Repo, id: number) => r.prs?.find((p) => p.id === id && p.state === 'open') ?? fail(`no open pull request #${id}`)

export const conflicted = (r: Repo, p: PR) => merged(r, p.base, r.origin.branches[p.base], r.origin.branches[p.head]).conflicts

function create(r: Repo) {
  const head = r.head.branch ?? fail('you are not on a branch')
  if (head === 'main') fail('switch to the branch you want to merge into main')
  const base = r.origin.branches.main ?? fail('main is not on origin yet. Run: git push origin main')
  const tip = r.origin.branches[head] ?? fail(`push the branch first: git push -u origin ${head}`)
  if (ancestors(r, base).has(tip)) fail(`No commits between main and ${head}`)
  r.prs ??= []
  if (r.prs.some((p) => p.head === head && p.state === 'open')) fail(`a pull request for ${head} is already open`)
  r.prs.push({ id: r.prs.length + 1, head, base: 'main', title: subject(r.commits[tip]), state: 'open', review: 'none', note: '' })
  return `Opened pull request #${r.prs.length}: ${head} into main`
}

/** The scripted second Keeper rejects any line that still says TODO. */
function review(r: Repo, p: PR) {
  const tip = r.origin.branches[p.head] ?? fail('the branch is gone')
  const bad = Object.entries(r.commits[tip].files).find(([, v]) => v.includes('TODO'))
  p.review = bad ? 'changes' : 'approved'
  p.note = bad ? `${bad[0]} still says TODO. Please finish it.` : 'Looks right. Approved.'
  return `keeper: ${p.note}`
}

function merge(r: Repo, p: PR, how: string) {
  const base = r.origin.branches[p.base], tip = r.origin.branches[p.head] ?? fail('the branch is gone')
  const why = blockers(r, p)
  if (why.length) fail(`Merging is blocked.\n${why.join('\n')}`)
  if (conflicted(r, p).length) fail('This branch has conflicts that must be resolved. Merge main into your branch, fix, then push.')
  let next = base
  if (how === '--merge') next = makeCommit(r, [base, tip], `Merge pull request #${p.id} from ${p.head}`, merged(r, p.base, base, tip).files)
  else if (how === '--squash') next = makeCommit(r, [base], `${p.title} (#${p.id})`, merged(r, p.base, base, tip).files)
  else {
    const known = ancestors(r, base)
    for (const c of byTime(r, [...ancestors(r, tip)].filter((i) => !known.has(i))).reverse().filter((k) => k.parents.length < 2)) {
      const m = merged(r, p.base, next, c.id, c.parents[0] ?? null)
      if (m.conflicts.length) fail('This branch cannot be rebased due to conflicts.')
      next = makeCommit(r, [next], c.message, m.files, c.author)
    }
  }
  r.origin.branches[p.base] = next
  p.state = 'merged'
  return `Merged #${p.id} on origin. Your local main is behind: git switch main, then git pull.`
}

export interface Protection { checks: string[]; review: boolean; upToDate: boolean }

/** The latest result of a job with this name on the pull request's newest commit. */
export function checkState(r: Repo, p: PR, name: string): 'passed' | 'failed' | 'pending' {
  const tip = r.origin.branches[p.head] ?? ''
  const run = [...(r.runs ?? [])].reverse().find((x) => tip.startsWith(x.sha) && x.jobs.some((j) => j.name === name))
  const job = run?.jobs.find((j) => j.name === name)
  return !job ? 'pending' : job.status === 'success' || job.status === 'skipped' ? 'passed' : 'failed'
}

export function blockers(r: Repo, p: PR): string[] {
  const rules = r.protection
  if (!rules) return []
  const out = rules.checks.flatMap((c) => {
    const s = checkState(r, p, c)
    return s === 'passed' ? [] : [s === 'pending' ? `Required status check "${c}" is expected (Pending).` : `Required status check "${c}" is failing.`]
  })
  if (rules.review && p.review !== 'approved') out.push('At least 1 approving review is required.')
  if (rules.upToDate && !ancestors(r, r.origin.branches[p.head]).has(r.origin.branches[p.base])) out.push('This branch is out-of-date with the base branch.')
  return out
}

/** A lab-only command standing in for the branch protection settings page. */
export function protect(r: Repo, args: string[]): string {
  if (args[0] === '--clear') { delete r.protection; return 'main is no longer protected' }
  const rules = (r.protection ??= { checks: [], review: false, upToDate: false })
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--check' && args[i + 1]) { const c = args[++i]; if (!rules.checks.includes(c)) rules.checks.push(c) }
    else if (args[i] === '--review') rules.review = true
    else if (args[i] === '--up-to-date') rules.upToDate = true
    else if (args[i] !== '--require-pr') fail('usage: protect [--require-pr] [--check NAME] [--review] [--up-to-date] | protect --clear')
  }
  return 'main is protected: changes need a pull request'
}

/** A small slice of the GitHub CLI: gh pr create | list | edit <n> --add-reviewer keeper | merge <n> */
export function gh(r: Repo, args: string[]): string {
  const [group, cmd, n, ...rest] = args
  if (group === 'workflow' && cmd === 'run') return dispatch(r, n)
  if (group === 'secret' && cmd === 'set' && n && rest[0] === '--body' && rest[1]) {
    ;(r.secrets ??= {})[n] = rest[1]
    return `✓ Set Actions secret ${n}`
  }
  if (group !== 'pr') fail('only "gh pr" and "gh workflow run" are simulated here')
  if (cmd === 'create') return create(r)
  if (cmd === 'list') return (r.prs ?? []).map((p) => `#${p.id} ${p.head} → ${p.base} [${p.state}]`).join('\n') || 'no pull requests'
  if (cmd === 'edit' && rest.includes('--add-reviewer')) return review(r, find(r, Number(n)))
  if (cmd === 'merge') return merge(r, find(r, Number(n)), rest.find((a) => ['--merge', '--squash', '--rebase'].includes(a)) ?? '--merge')
  return fail(`gh pr ${cmd ?? ''} is not simulated here`)
}

/** After a command: fire push events, then pull_request events for new or updated PRs. */
export function react(before: Repo, r: Repo, pushed: { ref: string; before: string | null; after: string | null }[]) {
  const files = (id: string | null | undefined) => (id ? r.commits[id].files : {})
  const heads: string[] = []
  for (const e of pushed) {
    if (!e.after) continue
    const isTag = e.ref.startsWith('refs/tags/')
    const name = e.ref.replace(/^refs\/(heads|tags)\//, '')
    if (!isTag) heads.push(name)
    // A new branch is compared with where it left main.
    const main = r.origin.branches.main
    const from = e.before ?? (main && main !== e.after ? mergeBase(r, main, e.after) : r.commits[e.after].parents[0])
    trigger(r, 'push', name, name, e.after, files(e.after), changedPaths(files(from), files(e.after)), isTag)
  }
  // Merging a pull request is also a push to the base branch.
  for (const p of r.prs ?? []) {
    if (p.state !== 'merged' || before.prs?.find((q) => q.id === p.id)?.state !== 'open') continue
    const now = r.origin.branches[p.base], was = before.origin.branches[p.base]
    trigger(r, 'push', p.base, p.base, now, files(now), changedPaths(files(was), files(now)))
  }
  for (const p of r.prs ?? []) {
    const fresh = !before.prs?.some((q) => q.id === p.id)
    if (p.state !== 'open' || !(fresh || heads.includes(p.head))) continue
    const tip = r.origin.branches[p.head], base = r.origin.branches[p.base], m = merged(r, p.base, base, tip)
    if (!m.conflicts.length) trigger(r, 'pull_request', p.head, p.base, tip, m.files, changedPaths(files(mergeBase(r, base, tip)), files(tip)))
  }
}

/** gh workflow run <file>: only works when the file on main listens for workflow_dispatch. */
function dispatch(r: Repo, file: string) {
  const sha = r.origin.branches.main ?? fail('main is not on origin yet')
  const path = `.github/workflows/${file}`
  const text = r.commits[sha].files[path] ?? fail(`could not find ${path} on main`)
  const count = r.runs?.length ?? 0
  const others = Object.entries(r.commits[sha].files).filter(([p]) => !p.startsWith('.github/workflows/'))
  trigger(r, 'workflow_dispatch', 'main', 'main', sha, { ...Object.fromEntries(others), [path]: text })
  return (r.runs?.length ?? 0) > count ? `Started ${file} on main` : fail(`${file} does not have a workflow_dispatch trigger`)
}

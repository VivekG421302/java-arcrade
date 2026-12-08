// `git` (add, commit, push, status, log, diff, branch, remote) and `gh` (run list|view|rerun, secret set|list|delete, workflow list) for Stage 7.
// A push to main runs every workflow in the pushed commit, right away, and `gh run` shows the result.
import { ci, head, makeCommit, newId, shortSha, workTree, WORKFLOW_DIR, REPO, type Run } from './ci'
import { runWorkflow } from './workflow'
import { LOCAL_PROJECT } from './world'
import type { CmdCtx, CmdFn } from './shellTypes'

const out = (c: CmdCtx, ...l: string[]) => l.forEach((x) => c.out(x))
const age = (w: CmdCtx['w'], t: number) => { const s = Math.max(0, w.clock - t); return s < 60 ? 'less than a minute ago' : s < 3600 ? `about ${Math.floor(s / 60)} minute${Math.floor(s / 60) === 1 ? '' : 's'} ago` : `about ${Math.floor(s / 3600)} hour${Math.floor(s / 3600) === 1 ? '' : 's'} ago` }
const dur = (s: number) => `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`

/** Where the shell is relative to the project folder, or null when it is not inside the repository. */
function repoRel(c: CmdCtx): string | null {
  const cwd = c.sh.localCwd
  return cwd === LOCAL_PROJECT || cwd.startsWith(`${LOCAL_PROJECT}/`) ? cwd.slice(LOCAL_PROJECT.length + 1) : null
}

function changes(c: CmdCtx) {
  const s = ci(c.w), h = head(s)
  const now = workTree(c.w), base = h?.tree ?? {}
  const modified: string[] = [], untracked: string[] = [], deleted: string[] = []
  for (const [p, v] of Object.entries(now)) { if (!(p in base)) untracked.push(p); else if (base[p] !== v) modified.push(p) }
  for (const p of Object.keys(base)) if (!(p in now)) deleted.push(p)
  return { modified, untracked, deleted }
}
const stagedPaths = (c: CmdCtx) => Object.keys(ci(c.w).staged)

const git: CmdFn = async (c) => {
  const [sub, ...rest] = c.argv.slice(1)
  const w = c.w, s = ci(w)
  if (!sub) { out(c, 'usage: git [--version] <command> [<args>]'); return 1 }
  if (sub === '--version') { out(c, 'git version 2.43.0'); return 0 }
  if (repoRel(c) === null || !head(s)) { c.err('fatal: not a git repository (or any of the parent directories): .git'); return 128 }
  const ch = changes(c)
  switch (sub) {
    case 'status': {
      const staged = stagedPaths(c)
      out(c, 'On branch main')
      out(c, s.pushed >= s.commits.length - 1 ? "Your branch is up to date with 'origin/main'." : `Your branch is ahead of 'origin/main' by ${s.commits.length - 1 - s.pushed} commit${s.commits.length - 1 - s.pushed === 1 ? '' : 's'}.\n  (use "git push" to publish your local commits)`)
      out(c, '')
      if (staged.length) { out(c, 'Changes to be committed:', '  (use "git restore --staged <file>..." to unstage)'); staged.forEach((p) => out(c, `\t${s.staged[p] === null ? 'deleted:   ' : head(s)!.tree[p] === undefined ? 'new file:   ' : 'modified:   '}${p}`)); out(c, '') }
      const unstagedMod = [...ch.modified, ...ch.deleted].filter((p) => !staged.includes(p) || (s.staged[p] !== undefined && s.staged[p] !== workTree(w)[p]))
      if (unstagedMod.length) { out(c, 'Changes not staged for commit:', '  (use "git add <file>..." to update what will be committed)'); unstagedMod.forEach((p) => out(c, `\t${ch.deleted.includes(p) ? 'deleted:    ' : 'modified:   '}${p}`)); out(c, '') }
      const un = ch.untracked.filter((p) => !staged.includes(p))
      if (un.length) { out(c, 'Untracked files:', '  (use "git add <file>..." to include in what will be committed)'); un.forEach((p) => out(c, `\t${p}`)); out(c, '') }
      if (!staged.length && !unstagedMod.length && !un.length) out(c, 'nothing to commit, working tree clean')
      return 0
    }
    case 'add': {
      const targets = rest.filter((a) => !a.startsWith('-'))
      if (!targets.length) { c.err('Nothing specified, nothing added.'); return 0 }
      const now = workTree(w)
      const all = [...ch.modified, ...ch.untracked, ...ch.deleted]
      for (const t of targets) {
        const rel = t === '.' || t === '-A' ? '' : (repoRel(c) ? `${repoRel(c)}/${t}` : t).replace(/^\/+/, '').replace(/\/$/, '')
        const hit = all.filter((p) => rel === '' || p === rel || p.startsWith(`${rel}/`))
        if (!hit.length && !(rel in now) && !Object.keys(now).some((p) => p.startsWith(`${rel}/`))) { c.err(`fatal: pathspec '${t}' did not match any files`); return 128 }
        for (const p of hit) s.staged[p] = p in now ? now[p] : null
      }
      return 0
    }
    case 'commit': {
      const mi = rest.indexOf('-m'), msg = mi >= 0 ? rest[mi + 1] : rest.find((a) => a.startsWith('-m'))?.slice(2)
      if (!msg) { c.err('Aborting commit due to empty commit message.'); return 1 }
      let paths = stagedPaths(c)
      if (rest.includes('-a') || rest.includes('-am')) for (const p of [...ch.modified, ...ch.deleted]) { s.staged[p] = p in workTree(w) ? workTree(w)[p] : null }
      paths = stagedPaths(c)
      if (!paths.length) { out(c, 'On branch main'); out(c, 'nothing to commit, working tree clean'); return 1 }
      const tree = { ...head(s)!.tree }
      for (const p of paths) { if (s.staged[p] === null) delete tree[p]; else tree[p] = s.staged[p] as string }
      const commit = makeCommit(w, msg, tree)
      s.commits.push(commit); s.staged = {}
      out(c, `[main ${shortSha(commit.sha)}] ${msg}`)
      out(c, ` ${paths.length} file${paths.length === 1 ? '' : 's'} changed`)
      return 0
    }
    case 'push': {
      if (s.pushed >= s.commits.length - 1) { out(c, 'Everything up-to-date'); return 0 }
      const from = s.commits[s.pushed]?.sha ?? '0000000', toC = head(s)!
      out(c, 'Enumerating objects: 9, done.', 'Counting objects: 100% (9/9), done.', 'Writing objects: 100% (5/5), 1.21 KiB | 1.21 MiB/s, done.', 'Total 5 (delta 2), reused 0 (delta 0)', `To github.com:${REPO}.git`, `   ${shortSha(from)}..${shortSha(toC.sha)}  main -> main`)
      s.pushed = s.commits.length - 1
      const files = Object.keys(toC.tree).filter((p) => p.startsWith(`${WORKFLOW_DIR}/`) && /\.ya?ml$/.test(p))
      if (!files.length) { c.tip('No workflow file in this commit, so nothing ran. A pipeline lives in .github/workflows/deploy.yml.'); return 0 }
      for (const f of files) {
        const r = await runWorkflow(w, f.split('/').pop()!, toC.tree[f], toC)
        if ('err' in r) { if (r.err !== 'not triggered') c.err(`Invalid workflow file: ${r.err}`); continue }
        out(c, `\n${r.conclusion === 'success' ? '✓' : 'X'} workflow "${r.workflow}" run #${r.id} ${r.conclusion === 'success' ? 'completed' : 'failed'}: gh run view ${r.id}`)
      }
      return 0
    }
    case 'log': {
      const oneline = rest.includes('--oneline')
      for (const cm of [...s.commits].reverse()) { if (oneline) out(c, `${shortSha(cm.sha)} ${cm.msg}`); else { out(c, `commit ${cm.sha}`, 'Author: Learner <learner@example.com>', '', `    ${cm.msg}`, '') } }
      return 0
    }
    case 'diff': {
      for (const p of ch.modified) { out(c, `diff --git a/${p} b/${p}`); const a = (head(s)!.tree[p] ?? '').split('\n'), b = (workTree(w)[p] ?? '').split('\n'); a.filter((l) => !b.includes(l)).forEach((l) => out(c, `-${l}`)); b.filter((l) => !a.includes(l)).forEach((l) => out(c, `+${l}`)) }
      return 0
    }
    case 'branch': out(c, '* main'); return 0
    case 'remote': out(c, rest.includes('-v') ? `origin\tgit@github.com:${REPO}.git (fetch)\norigin\tgit@github.com:${REPO}.git (push)` : 'origin'); return 0
    default: c.err(`git: '${sub}' is not a git command in this simulator. Try: status, add, commit, push, log, diff, branch.`); return 1
  }
}

// ---------- gh ----------

const icon = (r: { conclusion: string }) => (r.conclusion === 'success' ? '✓' : r.conclusion === 'skipped' ? '-' : 'X')

function viewRun(c: CmdCtx, r: Run, log: boolean, failedOnly: boolean) {
  const w = c.w
  if (log) {
    for (const j of r.jobs) for (const st of j.steps) { if (failedOnly && st.ok) continue; for (const l of st.log) out(c, `${j.name}\t${st.name}\t${l}`) }
    return
  }
  out(c, `${icon(r)} main ${r.workflow} · ${r.id}`, `Triggered via push ${age(w, r.at)}`, '', 'JOBS')
  for (const j of r.jobs) {
    out(c, `${icon(j)} ${j.name}${j.conclusion === 'skipped' ? ' (skipped: a job it needs did not succeed)' : ` in ${dur(j.secs)}`}`)
    for (const st of j.steps) out(c, `  ${st.skipped ? '-' : st.ok ? '✓' : 'X'} ${st.name}`)
  }
  const bad = r.jobs.find((j) => j.conclusion === 'failure')
  if (bad) { out(c, '', 'ANNOTATIONS', `X Process completed with exit code 1.`, `${bad.name}: .github/workflows`, '', `To see what failed, try: gh run view ${r.id} --log-failed`) }
}

const gh: CmdFn = async (c) => {
  const [group, act, ...rest] = c.argv.slice(1)
  const w = c.w, s = ci(w)
  const flag = (n: string, short?: string) => { const i = rest.findIndex((a) => a === n || (short && a === short)); return i >= 0 ? rest[i + 1] : undefined }
  if (group === 'run') {
    if (act === 'list') {
      out(c, 'STATUS  TITLE                           WORKFLOW  BRANCH  EVENT  ID   ELAPSED  AGE')
      for (const r of [...s.runs].reverse()) out(c, `${icon(r).padEnd(7)} ${r.msg.slice(0, 31).padEnd(31)} ${r.workflow.padEnd(9)} main    push   ${String(r.id).padEnd(4)} ${dur(r.secs).padEnd(8)} ${age(w, r.at)}`)
      if (!s.runs.length) out(c, '(no workflow runs yet: push a commit that contains .github/workflows/deploy.yml)')
      return 0
    }
    if (act === 'view' || act === 'rerun') {
      const id = Number(rest.find((a) => /^\d+$/.test(a)) ?? s.runs[s.runs.length - 1]?.id)
      const r = s.runs.find((x) => x.id === id)
      if (!r) { c.err(`could not find any workflow run with ID ${rest.find((a) => /^\d+$/.test(a)) ?? ''}`); return 1 }
      if (act === 'view') { viewRun(c, r, rest.includes('--log') || rest.includes('--log-failed'), rest.includes('--log-failed')); return 0 }
      const commit = s.commits.find((x) => x.sha === r.sha)!
      const file = Object.keys(commit.tree).find((p) => p.startsWith(`${WORKFLOW_DIR}/`))!
      const nr = await runWorkflow(w, file.split('/').pop()!, commit.tree[file], commit)
      if ('err' in nr) { c.err(nr.err); return 1 }
      out(c, `${nr.conclusion === 'success' ? '✓' : 'X'} Requested rerun of run ${id}: new run #${nr.id} ${nr.conclusion === 'success' ? 'completed' : 'failed'}`)
      return 0
    }
    c.err('gh run: try list, view or rerun'); return 1
  }
  if (group === 'secret') {
    if (act === 'set') {
      const name = rest.find((a) => !a.startsWith('-')), body = flag('--body', '-b')
      if (!name) { c.err('accepts 1 arg(s), received 0'); return 1 }
      if (body === undefined) { c.err('Paste your secret: not available here. Give the value with --body "..."'); return 1 }
      s.secrets[name] = body
      out(c, `✓ Set Actions secret ${name} for ${REPO}`); return 0
    }
    if (act === 'list') { out(c, 'NAME             UPDATED'); Object.keys(s.secrets).forEach((n) => out(c, `${n.padEnd(16)} less than a minute ago`)); return 0 }
    if (act === 'delete') { const n = rest[0]; if (!n || !(n in s.secrets)) { c.err(`could not find secret ${n ?? ''}`); return 1 } delete s.secrets[n]; out(c, `✓ Deleted secret ${n} from ${REPO}`); return 0 }
    c.err('gh secret: try set, list or delete'); return 1
  }
  if (group === 'workflow' && act === 'list') { out(c, 'NAME    STATE   ID'); if (head(s) && Object.keys(head(s)!.tree).some((p) => p.startsWith(`${WORKFLOW_DIR}/`))) out(c, 'deploy  active  1234567'); return 0 }
  if (group === '--version') { out(c, 'gh version 2.57.0'); return 0 }
  c.err('gh: try gh run list | view | rerun, gh secret set | list | delete, gh workflow list'); return 1
}

void newId
export const GIT: Record<string, CmdFn> = { git, gh }

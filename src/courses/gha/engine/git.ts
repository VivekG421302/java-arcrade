// The `git` commands, plus echo/cat/ls/rm so files can be changed from the terminal.
import { parse, type SimpleCmd } from '../../devops/engine/parse'
import { approve } from './actions'
import { diffLines } from './diff3'
import { gh, protect, react } from './pr'
import {
  ancestors, byTime, changedPaths, dirtyPaths, fail, filesAt, GitError, hardReset, headFiles, headId, isAncestor,
  makeCommit, mergeBase, mergeFiles, moveHead, need, resolve, short, subject, switchFiles, type Files, type Pending, type Repo,
} from './repo'

/** Something GitHub would react to. The workflow runner consumes these. */
export type GitEvent = { type: 'push'; ref: string; before: string | null; after: string | null; forced: boolean }
export interface Result { repo: Repo; out: string; code: number; events: GitEvent[] }
interface Ctx { r: Repo; out: string[]; events: GitEvent[]; code: number }

const has = (args: string[], ...flags: string[]) => args.some((a) => flags.includes(a))
const plain = (args: string[]) => args.filter((a) => !a.startsWith('-'))
const optValue = (args: string[], flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined)
const curName = (r: Repo) => r.head.branch ?? 'HEAD'

function noPending(r: Repo) {
  if (r.pending) fail(`error: a ${r.pending.kind} is in progress. Finish it (--continue) or give up (--abort) first.`)
}
function clean(r: Repo, verb: string) {
  if (dirtyPaths(r).length) fail(`error: cannot ${verb}: You have uncommitted changes.\nPlease commit or stash them.`)
}
const matchPaths = (files: Files[], spec: string) =>
  [...new Set(files.flatMap((f) => Object.keys(f)))].filter((p) => spec === '.' || p === spec || p.startsWith(spec.replace(/\/?$/, '/')))

// ---------- looking ----------
function status(c: Ctx) {
  const { r, out } = c
  out.push(r.head.branch ? `On branch ${r.head.branch}` : `HEAD detached at ${short(r.head.commit!)}`)
  const b = r.head.branch
  if (b && r.upstream[b] && r.tracking[b]) {
    const mine = ancestors(r, headId(r)), theirs = ancestors(r, r.tracking[b])
    const ahead = [...mine].filter((i) => !theirs.has(i)).length, behind = [...theirs].filter((i) => !mine.has(i)).length
    out.push(!ahead && !behind ? `Your branch is up to date with 'origin/${b}'.`
      : ahead && behind ? `Your branch and 'origin/${b}' have diverged (${ahead} and ${behind} different commits each).`
      : ahead ? `Your branch is ahead of 'origin/${b}' by ${ahead} commit(s).`
      : `Your branch is behind 'origin/${b}' by ${behind} commit(s).`)
  }
  const bad = r.pending?.conflicts ?? []
  if (r.pending) out.push(bad.length ? `You have unmerged paths (${r.pending.kind} in progress).` : `All conflicts fixed, ${r.pending.kind} still in progress.`)
  const head = headFiles(r)
  const kind = (a: Files, z: Files, p: string) => (!(p in a) ? 'new file:   ' : !(p in z) ? 'deleted:    ' : 'modified:   ')
  const staged = changedPaths(head, r.index).filter((p) => !bad.includes(p))
  const unstaged = Object.keys(r.index).filter((p) => r.work[p] !== r.index[p] && !bad.includes(p)).sort()
  const untracked = Object.keys(r.work).filter((p) => !(p in r.index) && !bad.includes(p)).sort()
  if (staged.length) out.push('Changes to be committed:', ...staged.map((p) => '\t' + kind(head, r.index, p) + p))
  if (bad.length) out.push('Unmerged paths:', ...bad.map((p) => '\tboth modified:   ' + p))
  if (unstaged.length) out.push('Changes not staged for commit:', ...unstaged.map((p) => '\t' + kind(r.index, r.work, p) + p))
  if (untracked.length) out.push('Untracked files:', ...untracked.map((p) => '\t' + p))
  if (!staged.length && !bad.length && !unstaged.length && !untracked.length) out.push('nothing to commit, working tree clean')
}

export function decorations(r: Repo, id: string): string[] {
  const d: string[] = []
  if (headId(r) === id) d.push(r.head.branch ? `HEAD -> ${r.head.branch}` : 'HEAD')
  for (const [n, v] of Object.entries(r.tags)) if (v === id) d.push(`tag: ${n}`)
  for (const [n, v] of Object.entries(r.tracking)) if (v === id) d.push(`origin/${n}`)
  for (const [n, v] of Object.entries(r.branches)) if (v === id && n !== r.head.branch) d.push(n)
  return d
}

function log(c: Ctx, args: string[]) {
  const { r, out } = c
  const refs = plain(args.filter((a, i) => args[i - 1] !== '-n'))
  const starts = has(args, '--all')
    ? [...Object.values(r.branches), ...Object.values(r.tracking), ...Object.values(r.tags)]
    : [need(r, refs[0] ?? 'HEAD')]
  const ids = new Set(starts.flatMap((s) => [...ancestors(r, s)]))
  const count = Number(optValue(args, '-n') ?? args.find((a) => /^-\d+$/.test(a))?.slice(1) ?? 50)
  for (const k of byTime(r, ids).slice(0, count)) {
    const d = decorations(r, k.id)
    const tail = d.length ? ` (${d.join(', ')})` : ''
    if (has(args, '--oneline')) out.push(`${short(k.id)}${tail} ${subject(k)}`)
    else out.push(`commit ${k.id}${tail}`, ...(k.parents.length > 1 ? [`Merge: ${k.parents.map(short).join(' ')}`] : []), `Author: ${k.author}`, '', ...k.message.split('\n').map((l) => '    ' + l), '')
  }
}

function patch(out: string[], a: Files, b: Files, paths: string[]) {
  for (const p of paths) {
    if (a[p] === b[p]) continue
    out.push(`diff --git a/${p} b/${p}`, p in a ? `--- a/${p}` : '--- /dev/null', p in b ? `+++ b/${p}` : '+++ /dev/null', ...diffLines(a[p] ?? '', b[p] ?? ''))
  }
}

// ---------- changing ----------
function add(c: Ctx, args: string[]) {
  const { r } = c
  const specs = has(args, '-A', '--all') && !plain(args).length ? ['.'] : plain(args)
  if (!specs.length) fail('Nothing specified, nothing added.')
  for (const spec of specs) {
    const hit = matchPaths([r.work, r.index], spec)
    if (!hit.length && spec !== '.') fail(`fatal: pathspec '${spec}' did not match any files`)
    for (const p of hit) {
      if (p in r.work) r.index[p] = r.work[p]
      else delete r.index[p]
      if (r.pending) r.pending.conflicts = r.pending.conflicts.filter((x) => x !== p)
    }
  }
}

function commit(c: Ctx, args: string[]) {
  const { r, out } = c
  if (args.some((a) => /^-[a-z]*a[a-z]*$/.test(a))) for (const p of Object.keys(r.index)) {
    if (r.pending?.conflicts.includes(p)) continue
    if (p in r.work) r.index[p] = r.work[p]
    else delete r.index[p]
  }
  if (r.pending?.conflicts.length) fail('error: Committing is not possible because you have unmerged files.\nfix them up in the work tree, and then use \'git add <file>\' to mark resolution.')
  if (r.pending?.kind === 'rebase') fail('error: a rebase is in progress. Use: git rebase --continue')
  const at = args.findIndex((a) => /^-[a-z]*m$/.test(a))
  const msg = at >= 0 ? args[at + 1] : r.pending?.message
  if (!msg) fail('Aborting commit due to empty commit message. (Use: git commit -m "message")')
  const parent = headId(r)
  const merging = r.pending?.kind === 'merge' && !r.pending.squash
  if (!merging && !changedPaths(headFiles(r), r.index).length) fail('nothing to commit, working tree clean')
  const parents = [parent, merging ? r.pending!.theirs : null].filter(Boolean) as string[]
  const id = makeCommit(r, parents, msg!, r.index)
  moveHead(r, id, `commit: ${msg}`)
  r.pending = null
  out.push(`[${curName(r)} ${short(id)}] ${msg}`)
}

function restore(c: Ctx, args: string[]) {
  const { r } = c
  const source = args.find((a) => a.startsWith('--source='))?.slice(9)
  const specs = plain(args)
  if (!specs.length) fail('fatal: you must specify path(s) to restore')
  const staged = has(args, '--staged', '-S')
  const from = source ? filesAt(r, need(r, source)) : staged ? headFiles(r) : r.index
  const to = staged ? r.index : r.work
  for (const spec of specs) {
    const hit = matchPaths([from, to], spec)
    if (!hit.length) fail(`error: pathspec '${spec}' did not match any file(s) known to git`)
    for (const p of hit) {
      if (p in from) to[p] = from[p]
      else if (staged || p in r.index) delete to[p]
    }
  }
}

// ---------- branches ----------
function branch(c: Ctx, args: string[]) {
  const { r, out } = c
  const names = plain(args)
  if (has(args, '-d', '-D', '--delete')) {
    for (const n of names) {
      const id = r.branches[n] ?? fail(`error: branch '${n}' not found`)
      if (r.head.branch === n) fail(`error: cannot delete branch '${n}' used by the current worktree`)
      const merged = isAncestor(r, id, headId(r)!) || (r.upstream[n] && !!r.tracking[n] && isAncestor(r, id, r.tracking[n]))
      if (!merged && !has(args, '-D')) fail(`error: the branch '${n}' is not fully merged.\nIf you are sure you want to delete it, run 'git branch -D ${n}'`)
      delete r.branches[n]
      delete r.upstream[n]
      out.push(`Deleted branch ${n} (was ${short(id)}).`)
    }
    return
  }
  if (has(args, '-m')) {
    const [a, b] = names.length > 1 ? names : [r.head.branch!, names[0]]
    if (!b || !r.branches[a]) fail('fatal: branch rename needs an existing branch and a new name')
    if (r.branches[b]) fail(`fatal: a branch named '${b}' already exists`)
    r.branches[b] = r.branches[a]; delete r.branches[a]
    if (r.head.branch === a) r.head.branch = b
    return
  }
  if (!names.length) {
    for (const n of Object.keys(r.branches).sort()) out.push(`${n === r.head.branch ? '* ' : '  '}${n}`)
    if (has(args, '-a', '-r')) out.push(...Object.keys(r.tracking).sort().map((n) => `  remotes/origin/${n}`))
    return
  }
  createBranch(r, names[0], names[1] ?? 'HEAD')
}

function createBranch(r: Repo, name: string, start: string) {
  if (!/^[\w][\w./-]*$/.test(name) || name === 'HEAD' || name.includes('..') || name.endsWith('/')) fail(`fatal: '${name}' is not a valid branch name`)
  if (r.branches[name]) fail(`fatal: a branch named '${name}' already exists`)
  r.branches[name] = need(r, start)
}

function goTo(c: Ctx, ref: string, detachOk: boolean) {
  const { r, out } = c
  noPending(r)
  if (r.branches[ref]) {
    if (r.head.branch === ref) return void out.push(`Already on '${ref}'`)
    switchFiles(r, filesAt(r, r.branches[ref]), 'checkout')
    r.head = { branch: ref, commit: null }
    r.reflog.unshift({ id: r.branches[ref], what: `checkout: moving to ${ref}` })
    return void out.push(`Switched to branch '${ref}'`)
  }
  if (r.tracking[ref]) {                       // a branch that so far exists only on origin
    switchFiles(r, filesAt(r, r.tracking[ref]), 'checkout')
    r.branches[ref] = r.tracking[ref]
    r.upstream[ref] = true
    r.head = { branch: ref, commit: null }
    return void out.push(`branch '${ref}' set up to track 'origin/${ref}'.`, `Switched to a new branch '${ref}'`)
  }
  const id = resolve(r, ref) ?? fail(`fatal: invalid reference: ${ref}`)
  if (!detachOk) fail(`fatal: a branch is expected, got '${ref}'. Add --detach to look at it.`)
  switchFiles(r, filesAt(r, id), 'checkout')
  r.head = { branch: null, commit: id }
  r.reflog.unshift({ id, what: `checkout: moving to ${ref}` })
  out.push(`HEAD is now at ${short(id)} ${subject(r.commits[id])}`)
}

function switchCmd(c: Ctx, args: string[], old: boolean) {
  const { r, out } = c
  const make = old ? '-b' : '-c'
  if (args.includes(make)) {
    const [name, start] = args.slice(args.indexOf(make) + 1)
    if (!name) fail(`fatal: option '${make}' requires a value`)
    noPending(r)
    createBranch(r, name, start ?? 'HEAD')
    const id = r.branches[name]
    delete r.branches[name]
    switchFiles(r, filesAt(r, id), 'checkout')
    r.branches[name] = id
    r.head = { branch: name, commit: null }
    r.reflog.unshift({ id, what: `checkout: moving to ${name}` })
    return void out.push(`Switched to a new branch '${name}'`)
  }
  if (old && (has(args, '--ours', '--theirs') || args.includes('--'))) {
    const paths = plain(args)
    const side = has(args, '--ours') ? headId(r) : has(args, '--theirs') ? r.pending?.theirs ?? fail('fatal: nothing is being merged') : null
    for (const p of paths) {
      const from = side ? filesAt(r, side) : r.index
      if (!(p in from)) fail(`error: pathspec '${p}' did not match any file(s) known to git`)
      r.work[p] = from[p]
    }
    return
  }
  const ref = plain(args)[0] ?? fail('fatal: missing branch or commit argument')
  goTo(c, ref, old || has(args, '--detach', '-d'))
}

// ---------- joining ----------
function begin(r: Repo, p: Partial<Pending> & Pick<Pending, 'kind' | 'theirs' | 'message'>): Pending {
  return { conflicts: [], queue: [], branch: r.head.branch, origHead: headId(r)!, ...p }
}

function merge(c: Ctx, args: string[]) {
  const { r, out } = c
  if (has(args, '--abort')) return abort(c, 'merge')
  if (has(args, '--continue')) {
    if (r.pending?.kind !== 'merge') fail('fatal: There is no merge in progress (MERGE_HEAD missing).')
    return commit(c, [])
  }
  noPending(r)
  const msgAt = args.indexOf('-m')
  const ref = plain(args.filter((_, i) => msgAt < 0 || i !== msgAt + 1))[0] ?? fail('fatal: No commit specified to merge.')
  const theirs = resolve(r, ref) ?? fail(`merge: ${ref} - not something we can merge`)
  const ours = headId(r)!
  const squash = has(args, '--squash')
  if (isAncestor(r, theirs, ours)) return void out.push('Already up to date.')
  const ff = isAncestor(r, ours, theirs)
  if (!ff && has(args, '--ff-only')) fail('fatal: Not possible to fast-forward, aborting.')
  if (ff && !has(args, '--no-ff') && !squash) {
    switchFiles(r, filesAt(r, theirs), 'merge')
    moveHead(r, theirs, `merge ${ref}: Fast-forward`)
    return void out.push(`Updating ${short(ours)}..${short(theirs)}`, 'Fast-forward')
  }
  clean(r, 'merge')
  const base = mergeBase(r, ours, theirs)
  const m = mergeFiles(filesAt(r, base), filesAt(r, ours), filesAt(r, theirs), 'HEAD', ref)
  const message = msgAt >= 0 ? args[msgAt + 1] : squash ? `Squashed commit of ${ref}` : `Merge branch '${ref}'${r.head.branch === 'main' ? '' : ` into ${curName(r)}`}`
  r.pending = begin(r, { kind: 'merge', theirs, message, squash })
  applyMerged(r, m)
  out.push(...m.notes)
  if (m.conflicts.length) {
    c.code = 1
    return void out.push('Automatic merge failed; fix conflicts and then commit the result.')
  }
  if (squash) { r.pending = null; return void out.push('Squash commit -- not updating HEAD', 'Automatic merge went well; now run git commit') }
  const id = makeCommit(r, [ours, theirs], message, r.index)
  moveHead(r, id, `merge ${ref}: Merge made by the 'ort' strategy.`)
  r.pending = null
  out.push("Merge made by the 'ort' strategy.")
}

function applyMerged(r: Repo, m: { files: Files; conflicts: string[] }) {
  const before = { ...r.index }
  for (const p of changedPaths(before, m.files)) {
    if (p in m.files) r.work[p] = m.files[p]
    else delete r.work[p]
    if (m.conflicts.includes(p)) continue
    if (p in m.files) r.index[p] = m.files[p]
    else delete r.index[p]
  }
  r.pending!.conflicts = m.conflicts
}

/** Apply the change `from` -> `to` on top of HEAD. */
function applyChange(c: Ctx, from: Files, to: Files, label: string) {
  const m = mergeFiles(from, headFiles(c.r), to, 'HEAD', label)
  applyMerged(c.r, m)
  c.out.push(...m.notes)
  return m.conflicts.length === 0
}

function pick(c: Ctx, args: string[], kind: 'revert' | 'cherry-pick') {
  const { r, out } = c
  if (has(args, '--abort')) return abort(c, kind)
  if (has(args, '--continue')) {
    if (r.pending?.kind !== kind) fail(`error: no ${kind} in progress`)
    return commit(c, [])
  }
  noPending(r)
  clean(r, kind)
  const mAt = args.indexOf('-m')
  const ref = plain(args.filter((_, i) => mAt < 0 || i !== mAt + 1))[0] ?? fail(`usage: git ${kind} <commit>`)
  const target = r.commits[need(r, ref)]
  if (target.parents.length > 1 && mAt < 0) fail(`error: commit ${target.id} is a merge but no -m option was given.`)
  if (target.parents.length < 2 && mAt >= 0) fail(`error: mainline was specified but commit ${target.id} is not a merge.`)
  const parent = target.parents[mAt >= 0 ? Number(args[mAt + 1]) - 1 : 0] ?? null
  const before = filesAt(r, parent)
  const message = kind === 'revert' ? `Revert "${subject(target)}"\n\nThis reverts commit ${target.id}.` : target.message
  r.pending = begin(r, { kind, theirs: target.id, message })
  const ok = kind === 'revert'
    ? applyChange(c, target.files, before, `parent of ${short(target.id)}`)
    : applyChange(c, before, target.files, short(target.id))
  if (!ok) {
    c.code = 1
    return void out.push(`error: could not ${kind === 'revert' ? 'revert' : 'apply'} ${short(target.id)}... ${subject(target)}`)
  }
  if (!changedPaths(headFiles(r), r.index).length) { r.pending = null; return void out.push('nothing to commit, working tree clean') }
  const id = makeCommit(r, [headId(r)!], message, r.index, kind === 'cherry-pick' ? target.author : r.author)
  moveHead(r, id, `${kind}: ${subject(r.commits[id])}`)
  r.pending = null
  out.push(`[${curName(r)} ${short(id)}] ${subject(r.commits[id])}`)
}

function replay(c: Ctx) {
  const { r, out } = c
  const p = r.pending!
  while (p.queue.length) {
    const k = r.commits[p.queue.shift()!]
    p.theirs = k.id
    p.message = k.message
    if (!applyChange(c, filesAt(r, k.parents[0] ?? null), k.files, short(k.id))) {
      c.code = 1
      return void out.push(`error: could not apply ${short(k.id)}... ${subject(k)}`, 'Resolve all conflicts, mark them with "git add <file>", then run "git rebase --continue".')
    }
    commitReplayed(r)
  }
  if (p.branch) {
    r.branches[p.branch] = r.head.commit!
    r.head = { branch: p.branch, commit: null }
  }
  r.reflog.unshift({ id: headId(r)!, what: 'rebase (finish)' })
  r.pending = null
  out.push(`Successfully rebased and updated ${p.branch ? `refs/heads/${p.branch}` : 'HEAD'}.`)
}

function commitReplayed(r: Repo) {
  const p = r.pending!
  if (!changedPaths(headFiles(r), r.index).length) return
  moveHead(r, makeCommit(r, [headId(r)!], p.message, r.index, r.commits[p.theirs].author), `rebase (pick): ${p.message.split('\n')[0]}`)
}

function rebase(c: Ctx, args: string[]) {
  const { r, out } = c
  if (has(args, '--abort')) return abort(c, 'rebase')
  if (has(args, '--continue', '--skip')) {
    const p = r.pending
    if (p?.kind !== 'rebase') fail('fatal: no rebase in progress')
    if (has(args, '--skip')) { hardReset(r, headFiles(r)); p!.conflicts = [] }
    else {
      if (p!.conflicts.length) fail('error: you must resolve conflicts and then mark them as resolved using git add')
      commitReplayed(r)
    }
    return replay(c)
  }
  noPending(r)
  if (has(args, '-i', '--interactive')) fail('Interactive rebase is real Git, but it is not simulated here.')
  clean(r, 'rebase')
  const ref = plain(args)[0] ?? (r.head.branch && r.upstream[r.head.branch] ? `origin/${r.head.branch}` : fail('fatal: tell me what to rebase onto, e.g. git rebase main'))
  const onto = need(r, ref)
  const mine = headId(r)!
  if (isAncestor(r, onto, mine)) return void out.push(`Current branch ${curName(r)} is up to date.`)
  const known = ancestors(r, onto)
  const queue = byTime(r, [...ancestors(r, mine)].filter((i) => !known.has(i))).reverse().filter((k) => k.parents.length < 2).map((k) => k.id)
  const p = begin(r, { kind: 'rebase', theirs: onto, message: '', queue })
  switchFiles(r, filesAt(r, onto), 'checkout')
  r.head = { branch: null, commit: onto }
  r.pending = p
  replay(c)
}

function abort(c: Ctx, kind: Pending['kind']) {
  const { r } = c
  const p = r.pending
  if (p?.kind !== kind) fail(`fatal: There is no ${kind} to abort.`)
  const target = filesAt(r, p!.origHead)
  hardReset(r, target)
  r.head = p!.branch ? { branch: p!.branch, commit: null } : { branch: null, commit: p!.origHead }
  r.pending = null
}

function reset(c: Ctx, args: string[]) {
  const { r, out } = c
  const rest = plain(args)
  const ref = rest.length && resolve(r, rest[0]) ? rest.shift()! : 'HEAD'
  if (rest.length) {                                   // unstage paths
    for (const p of rest.flatMap((s) => matchPaths([r.index, headFiles(r)], s))) {
      const h = headFiles(r)
      if (p in h) r.index[p] = h[p]
      else delete r.index[p]
    }
    return
  }
  const id = need(r, ref)
  if (has(args, '--hard')) hardReset(r, filesAt(r, id))
  else if (!has(args, '--soft')) r.index = { ...filesAt(r, id) }
  r.pending = null
  moveHead(r, id, `reset: moving to ${ref}`)
  if (has(args, '--hard')) out.push(`HEAD is now at ${short(id)} ${subject(r.commits[id])}`)
}

// ---------- tags and remote ----------
function tag(c: Ctx, args: string[]) {
  const { r, out } = c
  const mAt = args.indexOf('-m')
  const names = plain(args.filter((_, i) => mAt < 0 || i !== mAt + 1))
  if (has(args, '-d')) {
    for (const n of names) {
      const id = r.tags[n] ?? fail(`error: tag '${n}' not found.`)
      delete r.tags[n]
      out.push(`Deleted tag '${n}' (was ${short(id)})`)
    }
    return
  }
  if (!names.length) return void out.push(...Object.keys(r.tags).sort())
  if (r.tags[names[0]]) fail(`fatal: tag '${names[0]}' already exists`)
  r.tags[names[0]] = need(r, names[1] ?? 'HEAD')
}

function push(c: Ctx, args: string[]) {
  const { r, out } = c
  const lease = has(args, '--force-with-lease')
  const force = has(args, '-f', '--force')
  const rest = plain(args)
  if (rest.length && rest[0] !== 'origin') fail(`fatal: '${rest[0]}' does not appear to be a git repository`)
  let names = rest.slice(1)
  const target = names.length ? names.map((n) => (n === 'HEAD' ? r.head.branch : n)) : [r.head.branch]
  if (r.protection && target.includes('main') && !has(args, '--tags') && r.branches.main !== r.origin.branches.main)
    fail('remote: error: GH006: Protected branch update failed for refs/heads/main.\nremote: error: Changes must be made through a pull request.')
  if (has(args, '--delete', '-d')) {
    if (r.protection && names.includes('main')) fail('remote: error: GH006: Protected branch update failed: main cannot be deleted.')
    for (const n of names) {
      const kind = r.origin.branches[n] ? 'branches' : r.origin.tags[n] ? 'tags' : fail(`error: unable to delete '${n}': remote ref does not exist`)
      const before = r.origin[kind as 'branches'][n]
      delete r.origin[kind as 'branches'][n]
      if (kind === 'branches') delete r.tracking[n]
      c.events.push({ type: 'push', ref: `refs/${kind === 'tags' ? 'tags' : 'heads'}/${n}`, before, after: null, forced: false })
      out.push(` - [deleted]         ${n}`)
    }
    return
  }
  if (has(args, '--tags')) names = [...names, ...Object.keys(r.tags).filter((t) => r.origin.tags[t] !== r.tags[t])]
  else if (!names.length) {
    const b = r.head.branch ?? fail('fatal: You are not currently on a branch.')
    if (!r.upstream[b] && !rest.length) fail(`fatal: The current branch ${b} has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream origin ${b}`)
    names = [b]
  }
  let sent = 0
  for (let n of names) {
    if (n === 'HEAD') n = r.head.branch ?? n
    if (r.tags[n] && !r.branches[n]) {
      if (r.origin.tags[n] === r.tags[n]) continue
      if (r.origin.tags[n] && !force) fail(` ! [rejected]        ${n} -> ${n} (already exists)`)
      c.events.push({ type: 'push', ref: `refs/tags/${n}`, before: r.origin.tags[n] ?? null, after: r.tags[n], forced: force })
      r.origin.tags[n] = r.tags[n]
      out.push(` * [new tag]         ${n} -> ${n}`); sent++
      continue
    }
    const id = r.branches[n] ?? fail(`error: src refspec ${n} does not match any`)
    const there = r.origin.branches[n] ?? null
    if (has(args, '-u', '--set-upstream')) { r.upstream[n] = true; out.push(`branch '${n}' set up to track 'origin/${n}'.`) }
    if (there === id) { r.tracking[n] = id; continue }
    const rewrite = !!there && !isAncestor(r, there, id)
    if (rewrite && lease && r.tracking[n] !== there) fail(` ! [rejected]        ${n} -> ${n} (stale info)\nerror: failed to push some refs to 'origin'`)
    if (rewrite && !force && !lease) fail(` ! [rejected]        ${n} -> ${n} (${r.tracking[n] === there ? 'non-fast-forward' : 'fetch first'})\nerror: failed to push some refs to 'origin'\nhint: Updates were rejected because the remote has work that you do not have.`)
    r.origin.branches[n] = id
    r.tracking[n] = id
    c.events.push({ type: 'push', ref: `refs/heads/${n}`, before: there, after: id, forced: rewrite })
    out.push(there ? `   ${short(there)}${rewrite ? '...' : '..'}${short(id)}  ${n} -> ${n}${rewrite ? ' (forced update)' : ''}` : ` * [new branch]      ${n} -> ${n}`)
    sent++
  }
  if (!sent) out.push('Everything up-to-date')
}

function fetch(c: Ctx, args: string[]) {
  const { r, out } = c
  for (const [n, id] of Object.entries(r.origin.branches)) if (r.tracking[n] !== id) { out.push(`   ${n} -> origin/${n}`); r.tracking[n] = id }
  for (const [n, id] of Object.entries(r.origin.tags)) r.tags[n] ??= id
  if (has(args, '--prune', '-p')) for (const n of Object.keys(r.tracking)) if (!r.origin.branches[n]) delete r.tracking[n]
}

function pull(c: Ctx, args: string[]) {
  const { r } = c
  noPending(r)
  const b = plain(args)[1] ?? r.head.branch ?? fail('fatal: You are not currently on a branch.')
  if (!plain(args)[1] && !r.upstream[b]) fail('There is no tracking information for the current branch.')
  fetch(c, [])
  if (!r.tracking[b]) fail(`fatal: couldn't find remote ref ${b}`)
  const theirs = r.tracking[b], ours = headId(r)!
  const diverged = !isAncestor(r, theirs, ours) && !isAncestor(r, ours, theirs)
  if (has(args, '--rebase', '-r')) return rebase(c, [`origin/${b}`])
  if (diverged && !has(args, '--no-rebase', '--ff-only')) fail('fatal: Need to specify how to reconcile divergent branches.\nhint: use git pull --rebase or git pull --no-rebase')
  merge(c, [`origin/${b}`, ...(has(args, '--ff-only') ? ['--ff-only'] : [])])
}

// ---------- dispatch ----------
function git(c: Ctx, args: string[]) {
  const [cmd, ...a] = args
  const { r, out } = c
  if (!headId(r) && !['status', 'add', 'commit'].includes(cmd)) fail('fatal: this repository has no commits yet')
  switch (cmd) {
    case 'status': return status(c)
    case 'log': return log(c, a)
    case 'show': { const k = r.commits[need(r, plain(a)[0] ?? 'HEAD')]; log(c, ['-n', '1', k.id]); return patch(out, filesAt(r, k.parents[0] ?? null), k.files, changedPaths(filesAt(r, k.parents[0] ?? null), k.files)) }
    case 'diff': {
      const [x, y] = plain(a).filter((s) => resolve(r, s))
      if (y) return patch(out, filesAt(r, need(r, x)), filesAt(r, need(r, y)), changedPaths(filesAt(r, need(r, x)), filesAt(r, need(r, y))))
      const staged = has(a, '--staged', '--cached')
      const from = x ? filesAt(r, need(r, x)) : staged ? headFiles(r) : r.index
      const to = staged ? r.index : r.work
      return patch(out, from, to, changedPaths(from, to).filter((p) => p in from || p in r.index))
    }
    case 'reflog': return void out.push(...r.reflog.slice(0, 30).map((e, i) => `${short(e.id)} HEAD@{${i}}: ${e.what}`))
    case 'add': return add(c, a)
    case 'commit': return commit(c, a)
    case 'restore': return restore(c, a)
    case 'rm': {
      for (const p of plain(a)) {
        if (!(p in r.index)) fail(`fatal: pathspec '${p}' did not match any files`)
        delete r.index[p]
        if (!has(a, '--cached')) delete r.work[p]
        out.push(`rm '${p}'`)
      }
      return
    }
    case 'branch': return branch(c, a)
    case 'switch': return switchCmd(c, a, false)
    case 'checkout': return switchCmd(c, a, true)
    case 'merge': return merge(c, a)
    case 'rebase': return rebase(c, a)
    case 'revert': return pick(c, a, 'revert')
    case 'cherry-pick': return pick(c, a, 'cherry-pick')
    case 'reset': return reset(c, a)
    case 'tag': return tag(c, a)
    case 'push': return push(c, a)
    case 'fetch': return fetch(c, a)
    case 'pull': return pull(c, a)
    default: fail(`git: '${cmd ?? ''}' is not a command simulated here.`)
  }
}

function shell(c: Ctx, cmd: SimpleCmd) {
  const [name, ...args] = cmd.words.map((w) => w.v)
  const redirect = cmd.redirs.find((x) => x.op === '>' || x.op === '>>')
  const before = c.out.length
  if (name === 'git') git(c, args)
  else if (name === 'gh') c.out.push(gh(c.r, args))
  else if (name === 'environment') { (c.r.environments ??= {})[args[0] ?? fail('usage: environment NAME --reviewers')] = args.includes('--reviewers'); c.out.push(`environment ${args[0]} saved`) }
  else if (name === 'approve') { try { c.out.push(approve(c.r, Number(args[0]))) } catch (e) { fail((e as Error).message) } }
  else if (name === 'protect') c.out.push(protect(c.r, args))
  else if (name === 'echo') c.out.push(args.join(' '))
  else if (name === 'cat') for (const p of args) c.out.push((c.r.work[p] ?? fail(`cat: ${p}: No such file or directory`)).replace(/\n$/, ''))
  else if (name === 'ls') c.out.push(...Object.keys(c.r.work).sort())
  else if (name === 'rm') for (const p of plain(args)) { if (!(p in c.r.work)) fail(`rm: cannot remove '${p}': No such file or directory`); delete c.r.work[p] }
  else fail(`${name}: command not found (this terminal knows git, echo, cat, ls and rm)`)
  if (redirect?.target) {
    const text = c.out.splice(before).join('\n') + '\n'
    const p = redirect.target.v
    c.r.work[p] = redirect.op === '>>' ? (c.r.work[p] ?? '') + text : text
  }
}

/** Run one typed line. The input repo is never changed; a failed command leaves no half-done state. */
export function run(repo: Repo, line: string): Result {
  let c: Ctx = { r: repo, out: [], events: [], code: 0 }
  try {
    for (const item of parse(line, {})) {
      if ((item.before === '&&' && c.code !== 0) || (item.before === '||' && c.code === 0)) continue
      const next: Ctx = { r: structuredClone(c.r), out: [], events: [], code: 0 }
      try {
        for (const cmd of item.p.cmds) shell(next, cmd)
        react(c.r, next.r, next.events)
        c = { r: next.r, out: [...c.out, ...next.out], events: [...c.events, ...next.events], code: next.code }
      } catch (e) {
        if (!(e instanceof GitError)) throw e
        c = { ...c, out: [...c.out, e.message], code: 1 }
      }
    }
  } catch (e) {
    c = { ...c, out: [...c.out, `bash: ${(e as Error).message}`], code: 2 }
  }
  return { repo: c.r, out: c.out.join('\n'), code: c.code, events: c.events }
}

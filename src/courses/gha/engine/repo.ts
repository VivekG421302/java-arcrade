// The pretend repository. Plain JSON data, so it can be cloned and saved.
import { merge3 } from './diff3'

export type Files = Record<string, string>
export interface Commit { id: string; parents: string[]; message: string; author: string; time: number; files: Files }
export interface Pending {
  kind: 'merge' | 'revert' | 'cherry-pick' | 'rebase'
  conflicts: string[]
  message: string
  theirs: string                       // the commit being brought in
  queue: string[]                      // rebase: commits still to replay
  branch: string | null                // rebase: branch being moved
  origHead: string
  squash?: boolean
}
export interface Repo {
  commits: Record<string, Commit>
  branches: Record<string, string>
  tags: Record<string, string>
  tracking: Record<string, string>     // origin/* as last seen
  origin: { branches: Record<string, string>; tags: Record<string, string> }
  upstream: Record<string, boolean>
  head: { branch: string | null; commit: string | null }   // commit is used only when detached
  index: Files
  work: Files
  pending: Pending | null
  prs?: import('./pr').PR[]
  runs?: import('./actions').Run[]
  caches?: import('./actions').Cache[]
  secrets?: Record<string, string>
  releases?: string[]
  environments?: Record<string, boolean>
  deployments?: { env: string; content: string }[]
  protection?: import('./pr').Protection
  reflog: { id: string; what: string }[]
  clock: number
  author: string
}

export class GitError extends Error {}
export const fail = (msg: string): never => { throw new GitError(msg) }

export const emptyRepo = (): Repo => ({
  commits: {}, branches: {}, tags: {}, tracking: {}, origin: { branches: {}, tags: {} }, upstream: {},
  head: { branch: 'main', commit: null }, index: {}, work: {}, pending: null, reflog: [], clock: 0, author: 'Keeper',
})

export const short = (id: string) => id.slice(0, 7)
export const subject = (c: Commit) => c.message.split('\n')[0]

function hash(s: string): string {
  let a = 0x811c9dc5, b = 0x1000193
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 16777619)
    b = Math.imul(b ^ s.charCodeAt(i), 2246822519)
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0')
}

export const headId = (r: Repo): string | null => (r.head.branch ? r.branches[r.head.branch] ?? null : r.head.commit)
export const filesAt = (r: Repo, id: string | null): Files => (id ? r.commits[id].files : {})
export const headFiles = (r: Repo): Files => filesAt(r, headId(r))

export function makeCommit(r: Repo, parents: string[], message: string, files: Files, author = r.author): string {
  r.clock++
  const id = hash(JSON.stringify([parents, message, files, author, r.clock]))
  r.commits[id] = { id, parents, message, author, time: r.clock, files: { ...files } }
  return id
}

/** Move HEAD (and the current branch) to a commit and note it in the reflog. */
export function moveHead(r: Repo, id: string, what: string) {
  if (r.head.branch) r.branches[r.head.branch] = id
  else r.head.commit = id
  r.reflog.unshift({ id, what })
}

export function ancestors(r: Repo, id: string | null): Set<string> {
  const seen = new Set<string>()
  const todo = id ? [id] : []
  while (todo.length) {
    const c = todo.pop()!
    if (seen.has(c)) continue
    seen.add(c)
    todo.push(...r.commits[c].parents)
  }
  return seen
}
export const isAncestor = (r: Repo, a: string, b: string) => ancestors(r, b).has(a)
/** Newest first. A child is always newer than its parents. */
export const byTime = (r: Repo, ids: Iterable<string>): Commit[] => [...ids].map((i) => r.commits[i]).sort((a, b) => b.time - a.time)

export function mergeBase(r: Repo, a: string, b: string): string | null {
  const left = ancestors(r, a)
  return byTime(r, ancestors(r, b)).find((c) => left.has(c.id))?.id ?? null
}

export function resolve(r: Repo, ref: string): string | null {
  const m = /^(.*?)((?:[~^]\d*)*)$/.exec(ref)!
  const name = m[1]
  let id: string | null =
    name === 'HEAD' ? headId(r)
    : r.branches[name] ?? r.tags[name] ?? (name.startsWith('origin/') ? r.tracking[name.slice(7)] : undefined) ?? null
  if (!id && /^[0-9a-f]{4,16}$/.test(name)) {
    const hit = Object.keys(r.commits).filter((k) => k.startsWith(name))
    if (hit.length === 1) id = hit[0]
  }
  for (const step of m[2].match(/[~^]\d*/g) ?? []) {
    if (!id) break
    const n = step.length > 1 ? Number(step.slice(1)) : 1
    if (step[0] === '^') id = n === 0 ? id : r.commits[id].parents[n - 1] ?? null
    else for (let i = 0; i < n && id; i++) id = r.commits[id].parents[0] ?? null
  }
  return id
}
export const need = (r: Repo, ref: string): string =>
  resolve(r, ref) ?? fail(`fatal: ambiguous argument '${ref}': unknown revision or path not in the working tree.`)

export const changedPaths = (a: Files, b: Files): string[] =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((p) => a[p] !== b[p]).sort()

export function mergeFiles(base: Files, ours: Files, theirs: Files, ourName: string, theirName: string) {
  const files: Files = {}
  const conflicts: string[] = []
  const notes: string[] = []
  for (const p of new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])) {
    const o = base[p], a = ours[p], b = theirs[p]
    let v: string | undefined
    if (a === b) v = a
    else if (a === o) v = b
    else if (b === o) v = a
    else if (a === undefined || b === undefined) {
      v = a ?? b
      conflicts.push(p)
      notes.push(`CONFLICT (modify/delete): ${p} deleted in ${a === undefined ? ourName : theirName} and modified in ${a === undefined ? theirName : ourName}.`)
    } else {
      const m = merge3(o ?? '', a, b, ourName, theirName)
      v = m.text
      notes.push(`Auto-merging ${p}`)
      if (m.conflict) {
        conflicts.push(p)
        notes.push(`CONFLICT (${o === undefined ? 'add/add' : 'content'}): Merge conflict in ${p}`)
      }
    }
    if (v !== undefined) files[p] = v
  }
  return { files, conflicts: conflicts.sort(), notes }
}

/** Uncommitted tracked changes (staged or not). */
export function dirtyPaths(r: Repo): string[] {
  const head = headFiles(r)
  const staged = changedPaths(head, r.index)
  const unstaged = Object.keys(r.index).filter((p) => r.work[p] !== r.index[p])
  return [...new Set([...staged, ...unstaged])].sort()
}

/** Replace index and working tree with `target`, keeping local changes to files the move does not touch. */
export function switchFiles(r: Repo, target: Files, verb: string) {
  const from = headFiles(r)
  const moved = changedPaths(from, target)
  const blocked = moved.filter((p) => (r.index[p] !== from[p] || r.work[p] !== r.index[p]) && r.work[p] !== target[p])
  if (blocked.length)
    fail(`error: Your local changes to the following files would be overwritten by ${verb}:\n\t${blocked.join('\n\t')}\nPlease commit your changes or stash them before you ${verb === 'merge' ? 'merge' : 'switch branches'}.\nAborting`)
  for (const p of moved) {
    if (p in target) { r.index[p] = target[p]; r.work[p] = target[p] }
    else { delete r.index[p]; delete r.work[p] }
  }
}

/** Throw away tracked changes and match `target` exactly; untracked files stay. */
export function hardReset(r: Repo, target: Files) {
  for (const p of new Set([...Object.keys(r.index), ...Object.keys(headFiles(r))])) if (!(p in target)) delete r.work[p]
  Object.assign(r.work, target)
  r.index = { ...target }
}

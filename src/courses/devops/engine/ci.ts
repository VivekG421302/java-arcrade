// Stage 7 model: a git history for the shop project, a GitHub-Actions-style pipeline that runs on every push, repository secrets, and an image
// registry. The pipeline really parses the workflow YAML and runs its jobs in order; what the tests, the scanner, the build and the smoke test
// find depends on the files in the pushed commit (see `bugsOf`).
import { LOCAL_PROJECT, type World } from './world'
import { hex } from './docker'

export const REPO = 'learner/shop-app'
export const REGISTRY = 'registry.example.com'
export const WORKFLOW_DIR = '.github/workflows'

export interface Commit { sha: string; msg: string; at: number; tree: Record<string, string> }
export interface Step { name: string; ok: boolean; skipped?: boolean; log: string[] }
export interface Job { name: string; conclusion: 'success' | 'failure' | 'skipped'; steps: Step[]; outputs: Record<string, string>; secs: number }
export interface Run { id: number; workflow: string; sha: string; msg: string; branch: string; conclusion: 'success' | 'failure'; jobs: Job[]; at: number; secs: number }
export interface RegImage { tag: string; sha: string; bugs: string[]; at: number }
export interface CiState {
  commits: Commit[]; pushed: number            // commits[0..pushed] are on origin
  staged: Record<string, string | null>        // path -> content staged for the next commit (null = deleted)
  runs: Run[]; secrets: Record<string, string>; registry: Record<string, RegImage>; seq: number
}

export const emptyCi = (): CiState => ({ commits: [], pushed: -1, staged: {}, runs: [], secrets: {}, registry: {}, seq: 1 })
export function ci(w: World): CiState { if (!w.x.ci) w.x.ci = emptyCi(); return w.x.ci }

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(16).padStart(8, '0') }
export const shortSha = (sha: string) => sha.slice(0, 7)

/** The tracked project files on the laptop (everything under the project folder except build output and .git). */
export function workTree(w: World): Record<string, string> {
  const out: Record<string, string> = {}
  const pre = `${LOCAL_PROJECT}/`
  for (const [p, e] of Object.entries(w.fs.local)) {
    if (!p.startsWith(pre) || e.type !== 'file') continue
    const rel = p.slice(pre.length)
    if (rel.startsWith('target/') || rel.startsWith('.git/')) continue
    out[rel] = e.content ?? ''
  }
  return out
}

export const head = (s: CiState): Commit | undefined => s.commits[s.commits.length - 1]

export function makeCommit(w: World, msg: string, tree: Record<string, string>): Commit {
  const s = ci(w)
  const body = Object.entries(tree).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}\n${v}`).join('\u0000')
  const sha = (hash(msg + body + s.seq) + hash(body + msg) + hash(String(w.clock) + body.length) + hash(msg) + hash(body)).slice(0, 40)   // like git: the message and the history matter, not just the files
  s.seq++
  return { sha, msg, at: w.clock, tree }
}

// ---------- what the pushed code does ----------

/** Facts about the code in a commit that the pipeline and production later run into. */
export function bugsOf(tree: Record<string, string>): string[] {
  const bugs: string[] = []
  for (const [p, c] of Object.entries(tree)) {
    if (/HealthController\.java$/.test(p) && /status\(\s*503|503/.test(c)) bugs.push('health503')
    if (/PromoController\.java$/.test(p) && /String code = null/.test(c)) bugs.push('npe')
  }
  return bugs
}
export const failingTests = (tree: Record<string, string>) => Object.entries(tree).filter(([p, c]) => /^src\/test\//.test(p) && /assertTrue\(\s*false\s*\)|\bfail\(/.test(c)).map(([p]) => p)
export const vulnerableDeps = (tree: Record<string, string>) => (tree['pom.xml'] ?? '').match(/log4j-core[^<]*<\/artifactId>\s*<version>2\.1[0-4][^<]*/) ? ['log4j-core 2.14.1 (CVE-2021-44228, CRITICAL)'] : []

export const imageRef = (tag: string) => `${REGISTRY}/shop:${tag}`
export function newId(w: World): string { return hex(ci(w).seq++).slice(0, 12) }

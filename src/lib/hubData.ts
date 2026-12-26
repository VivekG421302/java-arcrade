/** What the start page reads: progress per content course, and where the learner was last. Never writes progress. */
import { CONTENT_COURSES, MODULES, courseHome, type Count } from '../courses/registry'
import { COURSES, COURSE_IDS, COURSE_META, type CourseId } from './content'
import type { Row } from '../hooks/useProgress'

const load = <T,>(k: string, d: T): T => {
  try { return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? d } catch { return d }
}

/** `synced` holds the signed-in learner's completed Supabase phase_ids, which may not be in this browser yet. */
export function courseProgress(id: CourseId, uid: string, synced: number[] = []): Count {
  const { off, sfx } = COURSE_META[id]
  const { phases } = COURSES[id]
  const rows = load<Record<string, Row>>(`rows:${uid}${sfx}`, {})
  const read = load<Record<string, boolean>>(`read:${uid}`, {})
  // progress is stored under a module's stable key, not its position (see useProgress)
  const done = phases.filter((p) => { const k = p.key ?? p.id; return rows[k]?.status === 'completed' || synced.includes(off + k) }).length
  const started = done > 0 || Object.keys(rows).length > 0 || phases.some((p) => p.sections.some((s) => read[s.id]))
  return { done, total: phases.length, started }
}

const LAST = 'hub:last'
export type Last = { course?: CourseId; path: string }

const PART_NAMES: Record<string, string> = { '/questions': 'Question Bank', '/anti-patterns': 'Code Review', '/scenarios': 'Production Scenarios', '/projects': 'Projects' }

/** Called on every navigation. Pages that are not course pages (the start page, unknown URLs) are not remembered. */
export function rememberVisit(pathname: string, search: string, hash: string, active: CourseId) {
  let v: Last | null = null
  const home = pathname.match(/^\/course\/([^/]+)$/)?.[1] as CourseId | undefined
  const phase = pathname.match(/^\/phase\/(\d+)(\/test)?$/)
  if (home) { if (COURSE_IDS.includes(home)) v = { course: home, path: pathname } }
  // a test is resumed at its module page, so "Continue" never starts an attempt
  else if (phase) v = { course: active, path: `/phase/${phase[1]}${phase[2] ? '' : hash}` }
  else if (pathname in PART_NAMES) v = { course: active, path: pathname + search }
  else if (pathname === '/lab') v = { course: 'mulesoft', path: pathname }
  else if (MODULES.some((m) => pathname === m.path || pathname.startsWith(`${m.path}/`))) v = { path: pathname }
  if (v) try { localStorage.setItem(LAST, JSON.stringify(v)) } catch { /* storage blocked */ }
}

export type Resume = Last & { label: string }

function describe(v: Last): string | null {
  const m = MODULES.find((x) => v.path === x.path || v.path.startsWith(`${x.path}/`))
  if (m) { const n = v.path.match(/\/stage\/(\d+)$/)?.[1]; return n ? `${m.name}, stage ${n}` : m.name }
  if (!v.course || !COURSE_IDS.includes(v.course)) return null
  const { name, unit } = COURSE_META[v.course]
  if (v.path === courseHome(v.course)) return name
  if (v.path === '/lab') return CONTENT_COURSES[v.course].tool?.label ?? name
  const n = v.path.match(/^\/phase\/(\d+)/)?.[1]
  if (n) { const p = COURSES[v.course].phases.find((x) => x.id === Number(n)); return p ? `${name}, ${unit} ${p.id}: ${p.title}` : null }
  const part = PART_NAMES[v.path.split('?')[0]]
  return part ? `${name}, ${part}` : null
}

/** The "Continue" target, or null for someone new. */
export function resumeTarget(uid: string, active: CourseId): Resume | null {
  const v = load<Last | null>(LAST, null)
  if (v && typeof v.path === 'string') { const label = describe(v); if (label) return { ...v, label } }
  // learners from before this page existed have progress but no last visit: offer their active course
  const id = [active, ...COURSE_IDS].find((c) => courseProgress(c, uid).started)
  return id ? { course: id, path: courseHome(id), label: COURSE_META[id].name } : null
}

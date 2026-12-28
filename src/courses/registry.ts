/**
 * The one list of everything a learner can open. The start page (pages/Hub.tsx), the course switcher,
 * Alt+O and COURSE_META all read it. How to add a course: docs/adding-a-course.md
 */
import { Cog, Coffee, Database, FileCode, FlaskConical, GitBranch, Plug, Server, type LucideIcon } from 'lucide-react'
import type { CourseId, CourseMeta } from '../lib/content'
import { STAGE_CATALOG } from './devops/data/catalog'

export type CourseStatus = 'live' | 'in-progress'
export type Count = { done: number; total: number; started: boolean }

type Listing = {
  blurb: string                 // one line on the start page
  icon: LucideIcon
  status: CourseStatus
  tool?: { label: string; path: string; icon: LucideIcon }   // a hands-on screen with its own route
}

/** A course built from content/*.md. `meta` is what the course pages, IDE and saved progress use. */
export type ContentEntry = Listing & { meta: Omit<CourseMeta, 'id'> }

/** A course with its own code and route, outside the markdown pipeline. It has no CourseId. */
export type ModuleEntry = Listing & {
  id: string
  name: string
  path: string                  // its route; also how the switcher knows you are inside it
  unit: string                  // what progress counts, plural
  summary: string               // second line in the course switcher
  progress: () => Count         // read-only look at the module's own saved data
}

export const courseHome = (id: CourseId) => `/course/${id}`

// Record<CourseId, …> makes the type check fail if a CourseId has no entry. Key order is the order on screen.
export const CONTENT_COURSES: Record<CourseId, ContentEntry> = {
  java: {
    blurb: 'Core Java to Spring, databases and production.', icon: Coffee, status: 'live',
    meta: { name: 'Java', title: 'Java Developer Mastery Roadmap', tagline: 'Twelve modules, from the story of Java and plain-English backend ideas to Spring, databases and production.', unit: 'Module', lang: 'java', ide: true, off: 200, sfx: ':mod', file: 'Main.java', build: 'javac Main.java && java Main' },
  },
  rust: {
    blurb: 'Ownership, async, web services and production Rust.', icon: Cog, status: 'live',
    meta: { name: 'Rust', title: 'Rust Systems & Backend Mastery Roadmap', tagline: 'Seven modules from the memory model and ownership to async runtimes, web services, databases and production Rust.', unit: 'Module', lang: 'rust', ide: true, off: 300, sfx: ':rustmod', file: 'main.rs', build: 'rustc main.rs && ./main' },
  },
  postgres: {
    blurb: 'PostgreSQL and pgAdmin 4, from processes to data modelling.', icon: Database, status: 'live',
    meta: { name: 'PostgreSQL', title: 'PostgreSQL & pgAdmin 4 Zero-to-Production Roadmap', tagline: 'Modules from the process architecture and pgAdmin 4 to data modelling, constraints and partitioning, each chapter told as a pain, a fix and what the fix cost.', unit: 'Module', lang: 'sql', ide: true, off: 400, sfx: ':pgmod', file: 'query.sql', build: 'psql -f query.sql' },
  },
  mulesoft: {
    blurb: 'API-led connectivity, Mule 4 flows and DataWeave.', icon: Plug, status: 'live',
    tool: { label: 'Mule Lab', path: '/lab', icon: FlaskConical },
    meta: { name: 'MuleSoft', title: 'MuleSoft Anypoint Platform & Mule 4 Mastery Roadmap', tagline: 'Eleven modules from API-led connectivity and the Anypoint Platform to Mule 4 flows, DataWeave, connectors, error handling, security, testing and production operations.', unit: 'Module', lang: 'dataweave', ide: true, off: 500, sfx: ':mulemod', file: 'transform.dwl', build: 'DataWeave 2.0 (runs in your browser)' },
  },
  python: {
    blurb: 'First line of code to automation, data and web APIs.', icon: FileCode, status: 'live',
    meta: { name: 'Python', title: 'Python Mastery Roadmap', tagline: 'From your first line to automating everyday work, data, web APIs and how Python runs, in plain words.', unit: 'Module', lang: 'python', ide: true, off: 600, sfx: ':pymod', file: 'main.py', build: 'python main.py' },
  },
  gha: {
    blurb: 'Git commits and branches first, then GitHub Actions.', icon: GitBranch, status: 'in-progress',
    meta: { name: 'GitHub Actions', title: 'Timeline Keeper: Git Branching and GitHub Actions', tagline: 'Guard the one true timeline: thirteen modules, from commits and branches to workflows, security, environments and releases.', unit: 'Module', lang: 'java', ide: true, off: 700, sfx: ':ghamod', file: '', build: '' },
  },
}

const liveStages = STAGE_CATALOG.filter((s) => s.live).length

/** DevOps writes one record per stage once the learner touches it (devops/engine/tracker.ts). */
function devopsProgress(): Count {
  let done = 0, started = false
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith('devops:v1:progress:')) continue
      started = true
      try { if (JSON.parse(localStorage.getItem(k) ?? '{}').stageComplete) done++ } catch { /* damaged record: not complete */ }
    }
  } catch { /* storage blocked */ }
  return { done: Math.min(done, liveStages), total: liveStages, started }
}

export const MODULES: ModuleEntry[] = [
  {
    id: 'devops', name: 'DevOps', path: '/devops', icon: Server, status: 'live',
    blurb: 'Deploy a Spring Boot app: Linux server, Docker, cloud, CI/CD, Kubernetes.',
    unit: 'stages', summary: `Deploy Spring Boot · ${liveStages} stages`, progress: devopsProgress,
  },
]

import data from '../content.json'
import { CONTENT_COURSES } from '../courses/registry'

export type Section = { id: string; title: string; md: string }
export type Phase = { id: number; key?: number; title: string; sections: Section[] }   // id = position in the course; key = number saved progress is stored under (differs for reordered modules)
export type TestCase = { input: string; output: string }
export type LcQuestion = {
  n: number; title: string; lc: number; difficulty: string; target: string; category: string
  statement: string; tests: TestCase[]; approach: string; code: string; defs?: string; starter: string
  expect?: string[][]; loose?: boolean   // values the starter's printed test calls should produce (see lib/solved.ts)
}
export type AntiPattern = { n: number; title: string; lang: string; bad: string; good: string; why: string }
export type AntiRow = { n: number; domain: string; pattern: string; severity: string; cause: string; fix: string }
export type Scenario = { n: number; title: string; question: string; answer: string }
export type ScenarioRow = { n: number; symptom: string; cause: string; fix: string }
export type Project = { n: number; title: string; level: string; stack: string[]; what: string; flow: string; solves: string }

export type CourseId = 'java' | 'rust' | 'postgres' | 'mulesoft' | 'python' | 'gha'
export type CourseData = {
  phases: Phase[]
  questions: LcQuestion[]
  antiPatterns: AntiPattern[]
  antiMatrix: AntiRow[]
  scenarios: Scenario[]
  scenarioMatrix: ScenarioRow[]
  projects: Project[]
}
export type CourseMeta = {
  id: CourseId
  name: string
  title: string
  tagline: string
  unit: 'Module' | 'Phase'     // what one gated step of the roadmap is called in the UI
  lang: 'java' | 'rust' | 'sql' | 'dataweave' | 'python' // syntax highlighting + runner language
  ide: boolean                 // has a runnable in-app IDE (Java and Rust run on Judge0; SQL and Python run in the browser)
  off: number                  // Supabase phase_id offset, so every course shares one table (Java 201+, Rust 301+, PostgreSQL 401+, MuleSoft 501+, Python 601+)
  sfx: string                  // localStorage suffix for this course's progress
  file: string                 // file name shown in the IDE
  build: string                // what the terminal says it ran
}

export const COURSES = data as unknown as Record<CourseId, CourseData>
// Names, titles and per-course settings live in the course registry (src/courses/registry.ts).
export const COURSE_IDS = Object.keys(CONTENT_COURSES) as CourseId[]
export const COURSE_META = Object.fromEntries(COURSE_IDS.map((id) => [id, { id, ...CONTENT_COURSES[id].meta }])) as Record<CourseId, CourseMeta>
export const PASS_THRESHOLD = 0.8
export const leetUrl = (title: string) => `https://leetcode.com/problemset/?search=${encodeURIComponent(title.replace(/\s*\(.*\)/, ''))}`

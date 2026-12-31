import { Suspense, lazy, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import ErrorBoundary from './components/ErrorBoundary'
import Layout from './components/Layout'
import Workspace from './components/Workspace'
import MuleLabEntry from './courses/mulesoft/Entry'   // static for the same reason as DevOps: it owns the Suspense + error boundary of its lazy chunk
import DevOpsEntry from './courses/devops/Entry'   // static on purpose: it owns the Suspense + error boundary for its own lazy chunk
import { useCourse } from './hooks/useCourse'
import { rememberVisit } from './lib/hubData'

const Hub = lazy(() => import('./pages/Hub'))
const Info = lazy(() => import('./pages/Info'))
const CourseHome = lazy(() => import('./pages/CourseHome'))
const PhaseView = lazy(() => import('./pages/PhaseView'))
const TestView = lazy(() => import('./pages/TestView'))
const QuestionBank = lazy(() => import('./pages/QuestionBank'))
const AntiPatterns = lazy(() => import('./pages/AntiPatterns'))
const Scenarios = lazy(() => import('./pages/Scenarios'))
const Projects = lazy(() => import('./pages/Projects'))

export default function App() {
  const { course } = useCourse()
  const { pathname, search, hash } = useLocation()
  useEffect(() => { rememberVisit(pathname, search, hash, course) }, [pathname, search, hash, course])   // for "Continue where you left off"
  return (
    <Workspace>
      <Routes key={course}>
        {/* the DevOps module is a sibling of the course layout: it has no CourseId, so Java/Rust/PostgreSQL data and progress are untouched */}
        <Route path="devops/*" element={<DevOpsEntry />} />
        {/* the Mule Lab is a full-screen workspace for the MuleSoft course (no CourseId, so progress data is untouched) */}
        <Route path="lab" element={<MuleLabEntry />} />
        {/* the start page has its own header, so it needs its own Suspense (Layout's does not reach it) */}
        <Route index element={<ErrorBoundary><Suspense fallback={<p className="p-8 text-slate-500" role="status">Loading…</p>}><Hub /></Suspense></ErrorBoundary>} />
        {(['about', 'faq', 'roadmap'] as const).map((p) => <Route key={p} path={p} element={<ErrorBoundary><Suspense fallback={<p className="p-8 text-slate-500" role="status">Loading…</p>}><Info page={p} /></Suspense></ErrorBoundary>} />)}
        <Route element={<Layout />}>
          <Route path="course/:id" element={<CourseHome />} />
          <Route path="phase/:id" element={<PhaseView />} />
          <Route path="phase/:id/test" element={<TestView />} />
          <Route path="questions" element={<QuestionBank />} />
          <Route path="anti-patterns" element={<AntiPatterns />} />
          <Route path="scenarios" element={<Scenarios />} />
          <Route path="projects" element={<Projects />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Workspace>
  )
}

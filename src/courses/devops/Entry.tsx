import { Suspense, lazy } from 'react'
import ErrorBoundary from '../../components/ErrorBoundary'

// The DevOps routes live in their own lazy chunk. This wrapper is imported statically by App.tsx and owns BOTH the Suspense boundary and an
// error boundary: App's only other <Suspense> sits inside <Layout>, which this module deliberately lives outside of. Without a boundary here,
// the first client-side navigation to /devops suspends with nothing to show and the page stays blank until a reload.
const DevOpsRoutes = lazy(() => import('./routes'))

export default function DevOpsEntry() {
  return (
    <ErrorBoundary clear={{ label: 'Reset DevOps data and reload', prefix: 'devops:v1:' }}>
      <Suspense fallback={<p className="grid h-full place-items-center p-8 text-slate-500" role="status">Loading the DevOps module…</p>}>
        <DevOpsRoutes />
      </Suspense>
    </ErrorBoundary>
  )
}

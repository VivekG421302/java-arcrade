import { Suspense, lazy } from 'react'
import ErrorBoundary from '../../components/ErrorBoundary'

// The Mule Lab is its own lazy chunk (the simulator and the editor are large). Like the DevOps entry, this wrapper owns the Suspense and error boundaries.
const LabPage = lazy(() => import('./lab/LabPage'))
export default function MuleLabEntry() {
  return (
    <ErrorBoundary clear={{ label: 'Reset Mule Lab data and reload', prefix: 'mulelab:' }}>
      <Suspense fallback={<p className="grid h-full place-items-center p-8 text-slate-500" role="status">Loading the Mule Lab…</p>}>
        <LabPage />
      </Suspense>
    </ErrorBoundary>
  )
}

import { Component, Suspense, lazy, type ReactNode } from 'react'

// The Mule Lab is its own lazy chunk (the simulator and the editor are large). Like the DevOps entry, this wrapper owns the Suspense and error boundaries.
const LabPage = lazy(() => import('./lab/LabPage'))
const RELOAD_FLAG = 'mulelab:chunk-reloaded'
const isChunkError = (e: Error) => /dynamically imported module|Loading chunk|ChunkLoadError|Importing a module script failed/i.test(`${e.name} ${e.message}`)

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { if (isChunkError(error) && !sessionStorage.getItem(RELOAD_FLAG)) { sessionStorage.setItem(RELOAD_FLAG, '1'); window.location.reload() } }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const reset = () => { for (const k of Object.keys(localStorage)) if (k.startsWith('mulelab:')) localStorage.removeItem(k); window.location.reload() }
    const btn = 'inline-flex min-h-[44px] items-center rounded-lg px-4 font-medium'
    return (
      <main className="mx-auto max-w-xl px-5 py-12" role="alert">
        <h1 className="text-2xl font-bold">The Mule Lab hit a problem</h1>
        <p className="mt-2 text-slate-600 dark:text-slate-400">{isChunkError(error) ? 'A newer version of the site was published while this page was open. Reloading fetches it.' : 'Something went wrong. Your lab files are saved in this browser; resetting the lab data clears them.'}</p>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-100 p-3 text-xs text-slate-700 dark:bg-white/5 dark:text-slate-300">{error.message}</pre>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={() => window.location.reload()} className={`${btn} bg-sky-600 text-white hover:bg-sky-500`}>Reload the page</button>
          <button type="button" onClick={reset} className={`${btn} bg-slate-200 text-slate-900 hover:bg-slate-300 dark:bg-white/10 dark:text-slate-100`}>Reset Mule Lab data and reload</button>
          <a href="/course/mulesoft" className={`${btn} text-slate-700 underline dark:text-slate-300`}>Back to the course</a>
        </div>
      </main>
    )
  }
}

export default function MuleLabEntry() {
  return (
    <Boundary>
      <Suspense fallback={<p className="grid h-full place-items-center p-8 text-slate-500" role="status">Loading the Mule Lab…</p>}>
        <LabPage />
      </Suspense>
    </Boundary>
  )
}

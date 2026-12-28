import { Component, type ErrorInfo, type ReactNode } from 'react'

// Without a boundary, one failed page removes the whole React tree and leaves a blank (black) screen until a reload.
// Every lazy() component must sit inside one of these.

const isLoadError = (e: Error) => /dynamically imported module|Loading chunk|ChunkLoadError|Importing a module script failed|preload CSS|MIME type/i.test(`${e.name} ${e.message}`)

const RELOADED_AT = 'app:reloaded-at'
/** A new deploy or a dropped connection can lose a code file: reload by itself, but never twice within 30 s (no reload loops). */
function reloadOnce() {
  try {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(RELOADED_AT) ?? 0) < 30_000) return
    sessionStorage.setItem(RELOADED_AT, String(Date.now()))
    window.location.reload()
  } catch { /* storage blocked: the message below has a Reload button */ }
}

type Props = {
  children: ReactNode
  /** changing it (moving to another page) clears the error */
  resetKey?: string
  /** clears saved data that could be the cause, for the labs */
  clear?: { label: string; prefix: string }
  /** shown as a close button, for side panels */
  onClose?: () => void
}

export default class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
    if (isLoadError(error)) reloadOnce()
  }
  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }
  render() {
    const { error } = this.state
    const { children, clear, onClose } = this.props
    if (!error) return children
    const btn = 'inline-flex min-h-[44px] items-center rounded-lg px-4 font-medium'
    const clearData = () => {
      for (const k of Object.keys(localStorage)) if (k.startsWith(clear!.prefix)) localStorage.removeItem(k)
      window.location.reload()
    }
    return (
      <div role="alert" className="mx-auto max-h-full w-full max-w-xl overflow-auto px-5 py-10 text-slate-900 dark:text-slate-200">
        <h2 className="text-2xl font-bold">{isLoadError(error) ? 'This part did not load' : 'Something went wrong here'}</h2>
        <p className="mt-2 text-slate-600 dark:text-slate-400">{isLoadError(error) ? 'The connection dropped, or a newer version of the site was published. Reload to fetch it.' : 'Your progress is saved in this browser. Reload, or go back to the start page.'}</p>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-100 p-3 text-xs text-slate-700 dark:bg-white/5 dark:text-slate-300">{error.message}</pre>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={() => window.location.reload()} className={`${btn} bg-sky-600 text-white hover:bg-sky-500`}>Reload the page</button>
          {clear && <button type="button" onClick={clearData} className={`${btn} bg-slate-200 text-slate-900 dark:bg-white/10 dark:text-slate-100`}>{clear.label}</button>}
          {onClose && <button type="button" onClick={onClose} className={`${btn} bg-slate-200 text-slate-900 dark:bg-white/10 dark:text-slate-100`}>Close</button>}
          <a href="/" className={`${btn} underline`}>Start page</a>
        </div>
      </div>
    )
  }
}

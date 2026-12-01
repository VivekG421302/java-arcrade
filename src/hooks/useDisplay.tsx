import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { DEFAULT_DISPLAY, ambientGradient, applyDisplay, loadDisplay, saveDisplay, type Display } from '../lib/display'

interface Ctx { d: Display; set: (patch: Partial<Display>) => void; reset: () => void }
const C = createContext<Ctx>({ d: DEFAULT_DISPLAY, set: () => undefined, reset: () => undefined })
export const useDisplay = () => useContext(C)

/** A fixed, click-through layer that tints the whole page with warm, graded light while reading mode is on. */
function ReadingLight({ d }: { d: Display }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!d.reading || !d.auto) return
    const t = window.setInterval(() => setNow(new Date()), 60_000)   // the light drifts with the clock
    return () => window.clearInterval(t)
  }, [d.reading, d.auto])
  if (!d.reading) return null
  return <div aria-hidden="true" className="reading-light" style={{ backgroundImage: ambientGradient(d, now) }} />
}

export function DisplayProvider({ children }: { children: ReactNode }) {
  const [d, setD] = useState<Display>(loadDisplay)
  useEffect(() => { applyDisplay(d); saveDisplay(d) }, [d])
  const set = useCallback((patch: Partial<Display>) => setD((x) => ({ ...x, ...patch })), [])
  const reset = useCallback(() => setD(DEFAULT_DISPLAY), [])
  const value = useMemo(() => ({ d, set, reset }), [d, set, reset])
  return (
    <C.Provider value={value}>
      {children}
      <ReadingLight d={d} />
    </C.Provider>
  )
}

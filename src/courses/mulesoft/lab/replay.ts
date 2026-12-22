import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { dwellMs, ownMs } from '../engine/replay-timing'
import type { Step } from '../engine/runtime'

const KEY = 'mulelab:anim'
/** Step arrays that have had their first showing. Only written from effects. */
const played = new WeakSet<Step[]>()

export function useReducedMotion() {
  const [r, setR] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => { const m = window.matchMedia('(prefers-reduced-motion: reduce)'), f = () => setR(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  return r
}

/** Plays the steps of the last run one by one. `idx` null means "not replaying: show the whole run". */
export function useReplay(steps: Step[] | null) {
  const reduced = useReducedMotion()
  const [auto, setAutoState] = useState(() => { try { return localStorage.getItem(KEY) !== 'off' } catch { return true } })
  const [speed, setSpeedState] = useState(1)
  // `run` changes every time a dwell starts over, so the progress bar restarts with the timer
  const [st, setSt] = useState<{ idx: number | null; playing: boolean; run: number }>({ idx: null, playing: false, run: 0 })
  const handled = useRef<Step[] | null>(null)
  const n = steps?.length ?? 0
  const idx = st.idx !== null && st.idx < n ? st.idx : null

  // before paint, so a new run never flashes its final state first
  useLayoutEffect(() => {
    if (handled.current === steps) return
    handled.current = steps
    const first = !!steps?.length && !played.has(steps)
    if (steps) played.add(steps)
    const go = first && auto && !reduced
    setSt((p) => ({ idx: go ? 0 : null, playing: go, run: p.run + 1 }))
  }, [steps, auto, reduced])

  const own = steps && idx !== null ? ownMs(steps, idx) : 0
  const dwell = dwellMs(own, speed)
  useEffect(() => {
    if (!st.playing || idx === null) return
    const t = window.setTimeout(() => setSt((p) => (idx + 1 < n ? { ...p, idx: idx + 1, run: p.run + 1 } : { idx: null, playing: false, run: p.run })), dwell)
    return () => window.clearTimeout(t)
  }, [st.playing, st.run, idx, n, dwell])

  return {
    idx, own, dwell, speed, auto, reduced, run: st.run,
    playing: st.playing && idx !== null,
    paused: !st.playing && idx !== null,
    toggle: () => setSt((p) => (p.playing ? { ...p, playing: false } : p.idx !== null ? { ...p, playing: true, run: p.run + 1 } : { idx: 0, playing: true, run: p.run + 1 })),
    skip: () => setSt((p) => ({ idx: null, playing: false, run: p.run })),
    setSpeed: (v: number) => { setSpeedState(v); setSt((p) => ({ ...p, run: p.run + 1 })) },
    setAuto: (v: boolean) => { setAutoState(v); try { localStorage.setItem(KEY, v ? 'on' : 'off') } catch { /* ignore */ } },
  }
}

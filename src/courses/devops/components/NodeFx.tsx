import type { LucideIcon } from 'lucide-react'
import { AppWindow, Boxes, Cloud, Cog, Container, Database, DoorOpen, Globe, Laptop, Network, Package, Server, ShipWheel, Split, Workflow, Zap } from 'lucide-react'

/** What a machine does when something happens to it. `wake`: a connection reached it, its badge did not change. */
export type Motion = 'start' | 'fail' | 'stop' | 'wake'
export type Family = 'laptop' | 'server' | 'database' | 'box' | 'app' | 'gear' | 'globe' | 'cloud' | 'pipeline' | 'router' | 'spark'

const FAMILY = new Map<LucideIcon, Family>([
  [Laptop, 'laptop'], [Server, 'server'], [Database, 'database'], [Container, 'box'], [Boxes, 'box'], [Package, 'box'],
  [AppWindow, 'app'], [Cog, 'gear'], [ShipWheel, 'gear'], [Globe, 'globe'], [Cloud, 'cloud'], [Workflow, 'pipeline'],
  [Network, 'router'], [Split, 'router'], [DoorOpen, 'router'], [Zap, 'spark'],
])
export const familyOf = (icon: LucideIcon): Family => FAMILY.get(icon) ?? 'app'

const at = (s: number) => ({ animationDelay: `${s}s` })

/** The extra drawing over a 56px tile centred on (x, y). The icon's own movement is in index.css (.dvc-m-*). */
export default function NodeFx({ family, motion, x, y }: { family: Family; motion: Motion; x: number; y: number }) {
  const lively = motion === 'start' || motion === 'wake'
  return (
    <g aria-hidden className="dvc-fx" transform={`translate(${x} ${y})`} fill="none" strokeLinecap="round">
      {lively && family === 'laptop' && <line x1="-17" x2="17" y1="-14" y2="-14" strokeWidth="2.5" className="dvc-scan stroke-emerald-300" />}
      {lively && family === 'server' && [0, 1, 2].map((i) => <circle key={i} cx={-9 + i * 9} cy="21" r="2.6" className="dvc-led fill-emerald-400" style={at(i * 0.18)} />)}
      {lively && family === 'database' && [0, 1, 2].map((i) => <ellipse key={i} cx="0" cy={13 - i * 10} rx="18" ry="5" strokeWidth="2" className="dvc-led stroke-emerald-300" style={at(i * 0.25)} />)}
      {lively && family === 'app' && <circle r="22" pathLength={1} strokeWidth="2.5" className="dvc-spinner stroke-emerald-400" />}
      {lively && family === 'globe' && [0, 1].map((i) => <circle key={i} r="14" strokeWidth="1.5" className="dvc-ping stroke-emerald-400" style={at(i * 0.4)} />)}
      {lively && family === 'pipeline' && [0, 1, 2].map((i) => <circle key={i} cx="-22" cy="21" r="2.6" className="dvc-run fill-emerald-400" style={at(i * 0.28)} />)}
      {lively && family === 'router' && [-1, 0, 1].map((i) => <circle key={i} cx="-20" cy="0" r="2.8" className="dvc-fan fill-emerald-300" style={{ ['--fan' as string]: `${i * 17}px`, ...at((i + 1) * 0.15) }} />)}
      {lively && family === 'cloud' && [-10, 2, 13].map((dx, i) => <line key={dx} x1={dx} x2={dx} y1="21" y2="14" strokeWidth="2" className="dvc-rise stroke-emerald-400" style={at(i * 0.2)} />)}
      {lively && family === 'box' && [-1, 1].map((s) => <line key={s} x1={s * 14} x2={s * 23} y1="23" y2="23" strokeWidth="2.5" className="dvc-dust stroke-slate-400" style={{ ['--dust' as string]: `${s * 6}px` }} />)}
      {lively && family === 'spark' && <circle r="24" className="dvc-flash fill-amber-300" />}
      {motion === 'fail' && [-11, 2, 13].map((dx, i) => <circle key={dx} cx={dx} cy="-22" r={5 - i * 0.6} className="dvc-smoke fill-slate-400" style={at(0.25 + i * 0.3)} />)}
      {motion === 'fail' && family === 'database' && <path d="M2 -25L-6 -8L5 1L-4 24" pathLength={1} strokeWidth="2.5" className="dvc-crack stroke-rose-500" />}
      {motion === 'fail' && family !== 'database' && <path d="M-25 -6l7 4-6 3 8 5M25 6l-7-4 6-3-8-5" strokeWidth="2" strokeLinejoin="round" className="dvc-zap stroke-amber-400" />}
      {motion === 'stop' && ['z', 'z', 'Z'].map((z, i) => <text key={i} x={10 + i * 7} y={-18 - i * 8} fontSize={9 + i * 2} stroke="none" className="dvc-zzz fill-slate-400 font-bold" style={at(0.4 + i * 0.3)}>{z}</text>)}
    </g>
  )
}

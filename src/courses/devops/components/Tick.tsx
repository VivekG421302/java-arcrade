import { useRef, type ReactNode } from 'react'
import { CheckCircle2 } from 'lucide-react'

/** A checklist mark that pops only when the item gets done while on screen, not when an already finished list is opened. */
export default function Tick({ done, todo, size = 16, className = '' }: { done: boolean; todo: ReactNode; size?: number; className?: string }) {
  const wasDone = useRef(done)
  if (!done) { wasDone.current = false; return <>{todo}</> }
  return <CheckCircle2 size={size} aria-hidden className={`${className} shrink-0 text-emerald-500 ${wasDone.current ? '' : 'dvx-tick'}`} />
}

import { useEffect, useRef, useState } from 'react'
import type { Session } from './session'

export default function Terminal({ s, bump }: { s: Session; bump: () => void }) {
  const [line, setLine] = useState(''), [hist, setHist] = useState(-1)
  const end = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [s.term.length])
  const submit = () => {
    const text = line
    s.term.push({ t: 'in', s: `${s.shell.prompt()} ${text}` })
    const r = s.shell.run(text)
    if (r.clear) s.term.length = 0
    else if (r.out) s.term.push({ t: 'out', s: r.out })
    if (s.term.length > 400) s.term.splice(0, s.term.length - 400)
    setLine(''); setHist(-1); bump()
  }
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const h = s.shell.history
    if (e.key === 'Enter') { e.preventDefault(); submit() }
    else if (e.key === 'ArrowUp' && h.length) { e.preventDefault(); const i = hist < 0 ? h.length - 1 : Math.max(0, hist - 1); setHist(i); setLine(h[i]) }
    else if (e.key === 'ArrowDown' && hist >= 0) { e.preventDefault(); const i = hist + 1; if (i >= h.length) { setHist(-1); setLine('') } else { setHist(i); setLine(h[i]) } }
  }
  return (
    <div className="flex h-full min-h-0 flex-col rounded-lg border border-slate-800 bg-[#0b0d11] font-mono text-[12.5px] text-slate-200" onClick={() => input.current?.focus()}>
      <div role="log" aria-label="Terminal output" aria-live="polite" className="min-h-0 flex-1 overflow-auto p-2.5">
        {s.term.map((l, i) => <pre key={i} className={`m-0 whitespace-pre-wrap break-words ${l.t === 'in' ? 'text-emerald-400' : 'text-slate-300'}`}>{l.s}</pre>)}
        <div ref={end} />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 border-t border-white/10 px-2.5 py-1.5">
        <span className="max-w-full shrink-0 break-all text-emerald-400">{s.shell.prompt()}</span>
        <input ref={input} value={line} onChange={(e) => setLine(e.target.value)} onKeyDown={onKey} aria-label="Terminal command" autoCapitalize="off" autoCorrect="off" spellCheck={false}
          className="min-h-[44px] min-w-[8rem] flex-1 bg-transparent text-slate-100 outline-none placeholder:text-slate-600" placeholder="help" />
      </div>
    </div>
  )
}

import Prism from 'prismjs'
import 'prismjs/components/prism-markup'
import 'prismjs/components/prism-yaml'
import { useEffect, useMemo, useRef } from 'react'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A small code editor: a transparent textarea over a Prism-highlighted layer, with a line-number gutter that marks problem lines. */
export default function Editor({ value, onChange, lang, errorLines, gotoLine, readOnly }: {
  value: string; onChange: (v: string) => void; lang: 'xml' | 'yaml' | 'text'; errorLines: Set<number>; gotoLine?: { line: number; n: number } | null; readOnly?: boolean
}) {
  const ta = useRef<HTMLTextAreaElement>(null), pre = useRef<HTMLPreElement>(null), gut = useRef<HTMLDivElement>(null)
  const html = useMemo(() => {
    const g = lang === 'xml' ? Prism.languages.markup : lang === 'yaml' ? Prism.languages.yaml : null
    return (g ? Prism.highlight(value, g, lang === 'xml' ? 'markup' : 'yaml') : esc(value)) + '\n'
  }, [value, lang])
  const lines = useMemo(() => value.split('\n').length, [value])
  const sync = () => { const t = ta.current; if (!t) return; if (pre.current) { pre.current.scrollTop = t.scrollTop; pre.current.scrollLeft = t.scrollLeft } if (gut.current) gut.current.scrollTop = t.scrollTop }
  useEffect(() => { if (gotoLine && ta.current) { ta.current.scrollTop = Math.max(0, (gotoLine.line - 4) * 20); sync(); ta.current.focus() } }, [gotoLine])   // eslint-disable-line react-hooks/exhaustive-deps
  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab') return
    e.preventDefault()
    const t = e.currentTarget, s = t.selectionStart, en = t.selectionEnd
    onChange(value.slice(0, s) + '  ' + value.slice(en))
    requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = s + 2 })
  }
  const font = 'font-mono text-[12.5px] leading-5'
  return (
    <div className="ide-code flex h-full min-h-0 overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-white/10 dark:bg-[#0b0d11]">
      <div ref={gut} aria-hidden className={`w-11 shrink-0 select-none overflow-hidden bg-slate-50 py-2 pr-2 text-right text-slate-400 dark:bg-white/[0.03] dark:text-slate-600 ${font}`}>
        {Array.from({ length: lines }, (_, i) => <div key={i} className={errorLines.has(i + 1) ? 'font-bold text-red-500' : ''}>{errorLines.has(i + 1) ? '●' : ''}{i + 1}</div>)}
      </div>
      <div className="relative min-w-0 flex-1">
        <pre ref={pre} aria-hidden className={`pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre p-2 text-slate-800 dark:text-slate-200 ${font}`} dangerouslySetInnerHTML={{ __html: html }} />
        <textarea ref={ta} value={value} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} onScroll={sync} onKeyDown={onKey} spellCheck={false} wrap="off" aria-label="Code editor"
          className={`absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-2 text-transparent caret-slate-900 outline-none selection:bg-sky-500/30 dark:caret-white ${font}`} />
      </div>
    </div>
  )
}

import { useState } from 'react'
import { Lightbulb } from 'lucide-react'
import type { ImagineAnalogyBlock } from '../types'
import { CastCards } from './Cards'

/**
 * The "Imagine..." card is always the first thing on a stage (spec 4.4.1). The story plays one scene at a time, and the
 * technical sections stay locked until the last scene's button is pressed.
 */
export default function ImagineCard({ card, read, onRead }: { card: ImagineAnalogyBlock; read: boolean; onRead: () => void }) {
  const scenes = card.analogy.split('\n\n')
  const [at, setAt] = useState(0)
  const [whole, setWhole] = useState(false)
  const i = Math.min(at, scenes.length - 1)
  const last = whole || i === scenes.length - 1
  const nav = 'min-h-[44px] rounded-lg px-4 font-medium disabled:opacity-40'
  return (
    <section aria-labelledby="imagine-h" className="rounded-xl border-l-4 border-amber-400 bg-amber-50 p-5 dark:border-amber-300/70 dark:bg-amber-300/[0.06] md:p-6">
      <h2 id="imagine-h" className="flex items-center gap-2 text-xl font-bold"><Lightbulb size={20} aria-hidden className="text-amber-600 dark:text-amber-300" />Imagine… {card.headline}</h2>
      {!whole && (
        <div className="mt-3 flex gap-1.5" aria-hidden>
          {scenes.map((_, n) => <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= i ? 'bg-amber-500' : 'bg-amber-200 dark:bg-white/10'}`} />)}
        </div>
      )}
      <div aria-live="polite" className="mt-4 min-h-[9rem] max-w-[60ch] space-y-3 font-serif text-[19px] leading-relaxed">
        {whole ? scenes.map((p, n) => <p key={n}>{p}</p>) : <><p className="font-sans text-sm font-medium text-amber-700 dark:text-amber-300">Scene {i + 1} of {scenes.length}</p><p>{scenes[i]}</p></>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!whole && <button type="button" disabled={i === 0} onClick={() => setAt(i - 1)} className={`${nav} ring-1 ring-amber-300 dark:ring-white/15`}>Back</button>}
        {!last && <button type="button" onClick={() => setAt(i + 1)} className={`${nav} bg-amber-500 text-slate-900 hover:bg-amber-400`}>Next scene</button>}
        <button type="button" onClick={() => setWhole(!whole)} className="ml-auto min-h-[44px] text-sm font-medium underline">{whole ? 'Play as scenes' : 'Read it all at once'}</button>
      </div>
      {last && <CastCards table={card.mappingTable} />}
      {last && (read
        ? <p className="mt-4 text-sm font-medium text-emerald-700 dark:text-emerald-300">You have pictured the shop. The real steps are open below.</p>
        : <button type="button" onClick={onRead} className="mt-4 min-h-[44px] rounded-lg bg-sky-600 px-4 font-medium text-white hover:bg-sky-500">I can picture it: show me the real steps</button>)}
    </section>
  )
}

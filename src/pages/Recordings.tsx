// The start page demos: recordings of the real app being used (scripts/record-demos.py).
import { useEffect, useRef, useState } from 'react'
import { still } from './landingFx'

const SAYS: Record<string, string> = {
  java: 'Write Java, then work through the problems',
  rust: 'Write Rust, then work through the problems',
  python: 'Write Python, press Run, read the output',
  postgres: 'Write SQL and see the result table',
  gha: 'Branch, commit and merge on a live tree',
  mulesoft: 'Deploy a Mule flow and trace a request',
  devops: 'Build in a terminal, then open FileZilla',
}
export const RECORDED = SAYS

export function Recordings({ items, at, playing, onNext }: { items: { key: string; name: string }[]; at: number; playing: boolean; onNext: () => void }) {
  const [phone] = useState(() => window.matchMedia('(max-width: 639px)').matches)
  const fileOf = (key: string) => `/landing/demo-${key}${phone ? '-phone' : ''}`
  const { key, name } = items[at]
  const next = fileOf(items[(at + 1) % items.length].key)
  // the outgoing clip stays underneath, holding its last frame, while the new one fades in over it
  const [takes, setTakes] = useState([{ file: fileOf(key), name, id: 0 }])
  const top = takes[takes.length - 1]
  if (top.file !== fileOf(key)) setTakes([top, { file: fileOf(key), name, id: top.id + 1 }])
  return (
    <div className="absolute inset-0 flex flex-col bg-[#07080b]">
      <div className="relative min-h-0 flex-1">
        {takes.map((t) => <Take key={t.id} file={t.file} title={t.name} playing={playing && t.id === top.id} onDone={t.id === top.id ? onNext : undefined} />)}
      </div>
      <p key={key} className="shrink-0 px-3 py-2 text-center text-sm font-semibold text-white motion-safe:animate-[fadeIn_.7s] sm:text-base">{SAYS[key]}</p>
      {/* fetched ahead, so the next course can fade in at once */}
      <video key={next} muted preload="auto" className="hidden" aria-hidden>
        <source src={`${next}.mp4`} type="video/mp4" />
        <source src={`${next}.webm`} type="video/webm" />
      </video>
    </div>
  )
}

function Take({ file, title, playing, onDone }: { file: string; title: string; playing: boolean; onDone?: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(still)
  useEffect(() => {
    const v = video.current
    if (!v || still()) return
    if (playing) void v.play().catch(() => setReady(true))   // a blocked autoplay just leaves the first frame
    else v.pause()
  }, [playing])
  return (
    <video ref={video} muted playsInline preload="auto" poster={`${file}.webp`} aria-label={`Recording of the ${title} course in use`}
      onLoadedData={() => setReady(true)} onEnded={onDone}
      className={`absolute inset-0 h-full w-full bg-[#07080b] object-contain transition-opacity duration-700 ease-in-out motion-reduce:transition-none ${ready ? 'opacity-100' : 'opacity-0'}`}>
      <source src={`${file}.mp4`} type="video/mp4" />
      <source src={`${file}.webm`} type="video/webm" />
    </video>
  )
}

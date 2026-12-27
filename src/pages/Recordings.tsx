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
  const { key, name } = items[at]
  const [phone] = useState(() => window.matchMedia('(max-width: 639px)').matches)
  const file = `/landing/demo-${key}${phone ? '-phone' : ''}`
  return (
    <div className="absolute inset-0 flex flex-col bg-[#07080b]">
      <Take key={file} file={file} title={name} playing={playing} onDone={onNext} />
      <p className="shrink-0 px-3 py-2 text-center text-sm font-semibold text-white sm:text-base">{SAYS[key]}</p>
    </div>
  )
}

function Take({ file, title, playing, onDone }: { file: string; title: string; playing: boolean; onDone: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const v = video.current
    if (!v || still()) return
    if (playing) void v.play().catch(() => undefined)   // a blocked autoplay just leaves the first frame
    else v.pause()
  }, [playing])
  return (
    <video ref={video} muted playsInline preload="auto" poster={`${file}.webp`} aria-label={`Recording of the ${title} course in use`}
      onTimeUpdate={(e) => setLeaving(e.currentTarget.duration - e.currentTarget.currentTime < 0.5)} onEnded={onDone}
      className={`min-h-0 w-full flex-1 object-contain transition-opacity duration-500 ${leaving ? 'opacity-0' : 'opacity-100'}`}>
      <source src={`${file}.mp4`} type="video/mp4" />
      <source src={`${file}.webm`} type="video/webm" />
    </video>
  )
}

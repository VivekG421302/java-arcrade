import { useEffect, useRef, useState } from 'react'
import { Boxes, Check, Cloud, Cog, Container, Database, DoorOpen, Ellipsis, Globe, Laptop, Network, Package, Server, ShipWheel, Split, Workflow, X, Zap, AppWindow, type LucideIcon } from 'lucide-react'
import { BADGE_META, ciEdgeState, k8sEdgeState, cloudEdgeState, deriveBadges, dockerEdgeState, upstreamBroken } from '../engine/badges'
import NodeFx, { familyOf, type Motion } from './NodeFx'
import { usePersisted } from '../../../hooks/usePersisted'
import { listensOn } from '../engine/nginx'
import { appProc, pgAccepting, ufwBlocks, type World } from '../engine/world'
import type { HealthBadge, TopologyNode } from '../types'

const TILE = 56, HALF = TILE / 2

/** Which picture stands for a node. The name decides where one id means different machines in different stages. */
function iconFor({ id, name, kind }: TopologyNode): LucideIcon {
  if (id === 'customer') return Globe
  if (kind === 'laptop') return Laptop
  if (kind === 'database') return Database
  if (kind === 'cache') return Zap
  if (kind === 'registry') return Package
  if (/pods/i.test(name)) return Boxes
  if (/cluster/i.test(name)) return ShipWheel
  if (/cloud/i.test(name)) return Cloud
  if (/pipeline/i.test(name)) return Workflow
  if (/systemd/i.test(name)) return Cog
  if (/ingress/i.test(name)) return DoorOpen
  if (/load balancer/i.test(name)) return Split
  if (kind === 'proxy') return Network
  if (/container|compose/i.test(name)) return Container
  if (id === 'vps' || /instances|host|vps/i.test(name)) return Server
  return AppWindow
}

/** Splits a long name into two balanced lines, so columns can stay narrow. */
function wrap(t: string, max: number): string[] {
  if (t.length <= max) return [t]
  const cuts = [...t].flatMap((c, i) => (c === ' ' ? [i] : []))
  if (!cuts.length) return [t]
  const i = cuts.reduce((a, b) => (Math.abs(b - t.length / 2) < Math.abs(a - t.length / 2) ? b : a))
  return [t.slice(0, i), t.slice(i + 1)]
}

/** "Spring Boot :8080" reads as a title with a small detail under it; the same for "(...)", "+ volume" and addresses. */
function caption(name: string): { title: string[]; detail: string } {
  const m = /^(.+?)\s+(\(.*\)|:\d+|\+ .*|\d+\.\d+\.\d+\.\d+)$/.exec(name)
  return { title: wrap(m ? m[1] : name, 16), detail: m ? m[2].replace(/^\((.*)\)$/, '$1') : '' }
}
const captionW = (n: TopologyNode) => { const c = caption(n.name); return Math.max(TILE, ...c.title.map((l) => l.length * 7), c.detail.length * 5.6) }
const captionH = (n: TopologyNode) => { const c = caption(n.name); return c.title.length * 14 + (c.detail ? 13 : 0) + 4 }

/** Node x/y in the stage data only say which column and row a node is in; the spacing comes from the text. */
function layout(nodes: TopologyNode[]) {
  const group = (v: number[]) => [...new Set(v)].sort((a, b) => a - b).reduce<number[][]>((g, n) => {
    if (g.length && n - g[g.length - 1][0] < 12) g[g.length - 1].push(n)
    else g.push([n])
    return g
  }, [])
  const cols = group(nodes.map((n) => n.x)), rows = group(nodes.map((n) => n.y))
  const col = (n: TopologyNode) => cols.findIndex((c) => c.includes(n.x))
  const row = (n: TopologyNode) => rows.findIndex((r) => r.includes(n.y))
  const bw = Math.ceil(Math.max(...nodes.map(captionW))) + 8
  const gaps = cols.slice(1).map(() => 12)
  for (const n of nodes) for (const e of n.edges) {
    const t = nodes.find((x) => x.id === e.to)!
    const a = Math.min(col(n), col(t)), b = Math.max(col(n), col(t))
    // the line label sits between the two icons, not between the two captions
    if (b - a === 1 && row(n) === row(t)) gaps[a] = Math.max(gaps[a], Math.ceil(Math.max(...wrap(e.label ?? '', 12).map((l) => l.length)) * 5.8) + TILE + 16 - bw)
  }
  const xs = gaps.reduce((v, g) => [...v, v[v.length - 1] + bw + g], [bw / 2 + 4])
  const step = rows.length > 2 ? 122 : 132
  const top = HALF + 12
  return {
    W: xs[xs.length - 1] + bw / 2 + 4,
    fit: rows.length > 2 ? 340 : 256,   // tallest the drawing gets, in pixels
    H: top + (rows.length - 1) * step + HALF + 66,
    at: (n: TopologyNode): [number, number] => [xs[col(n)], top + row(n) * step],
  }
}

/** Where a line leaving `n` towards (ux, uy) clears the icon, and the caption under it when it heads downwards. */
function clear(n: TopologyNode, ux: number, uy: number) {
  const flat = Math.abs(uy) < 0.2
  const halfW = flat ? HALF + 4 : Math.max(HALF, captionW(n) / 2) + 2
  const halfH = uy > 0 && !flat ? HALF + captionH(n) + 6 : HALF + 4
  return Math.min(Math.abs(ux) > 1e-6 ? halfW / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-6 ? halfH / Math.abs(uy) : Infinity)
}

type Edge = 'live' | 'broken' | 'idle'
const edgeClass: Record<Edge, string> = {
  live: 'stroke-emerald-500',
  broken: 'stroke-rose-500 [stroke-dasharray:6_5]',
  idle: 'stroke-slate-300 dark:stroke-slate-600 [stroke-dasharray:3_6]',
}
type Tone = 'ok' | 'warn' | 'bad'
const tile: Record<Tone, string> = {
  ok: 'fill-emerald-50 stroke-emerald-500 dark:fill-emerald-500/10',
  warn: 'fill-slate-50 stroke-amber-500 dark:fill-amber-500/10',
  bad: 'fill-rose-50 stroke-rose-500 dark:fill-rose-500/15',
}
const iconTone: Record<Tone, string> = { ok: 'text-emerald-600 dark:text-emerald-300', warn: 'text-amber-600 dark:text-amber-300', bad: 'text-rose-600 dark:text-rose-300' }
const mark: Record<Tone, { Icon: LucideIcon; dot: string }> = { ok: { Icon: Check, dot: 'fill-emerald-500' }, warn: { Icon: Ellipsis, dot: 'fill-amber-500' }, bad: { Icon: X, dot: 'fill-rose-500' } }
const ripple: Record<Tone, string> = { ok: 'stroke-emerald-500', warn: 'stroke-amber-500', bad: 'stroke-rose-500' }
const badgeText: Record<Tone, string> = { ok: 'fill-emerald-700 dark:fill-emerald-300', warn: 'fill-amber-700 dark:fill-amber-300', bad: 'fill-rose-700 dark:fill-rose-300' }

function edgeState(w: World, from: string, to: string): Edge {
  const dock = k8sEdgeState(w, from, to) ?? dockerEdgeState(w, from, to) ?? cloudEdgeState(w, from, to) ?? ciEdgeState(w, from, to)   // Stage 4 and later: the lines follow the containers
  if (dock) return dock
  const app = !!appProc(w)
  switch (`${from}>${to}`) {
    case 'customer>app': return ufwBlocks(w, 8080) ? 'broken' : app ? 'live' : w.x.app.everStarted ? 'broken' : 'idle'
    case 'customer>nginx': return !(listensOn(w, 80) || listensOn(w, 443)) ? 'idle' : ufwBlocks(w, 80) && ufwBlocks(w, 443) ? 'broken' : 'live'
    case 'nginx>app': return !w.x.nginx.running ? 'idle' : upstreamBroken(w) ? 'broken' : 'live'
    case 'systemd>app': { const u = w.x.sd.units.springboot; return u?.active === 'active' ? 'live' : u?.active === 'activating' || u?.active === 'failed' ? 'broken' : 'idle' }
    case 'laptop>systemd': case 'laptop>vps': return ufwBlocks(w, 22) && !w.ssh.length ? 'broken' : w.ssh.length > 0 || w.x.sftp.connected ? 'live' : 'idle'
    case 'vps>app': return app ? 'live' : 'idle'
    case 'app>db': return app && pgAccepting(w) ? 'live' : w.x.app.lastExit === 'db-refused' ? 'broken' : 'idle'
    default: return 'idle'
  }
}

/** What the map shows: every badge and every line. */
type Snap = { n: Record<string, HealthBadge>; e: Record<string, Edge> }
type Play = { id: number; n: Record<string, HealthBadge>; e: Record<string, Edge>; intro?: boolean }   // only what changed, with what it was before; intro: the very first look, machines power on

const HOLD = 700, PLAY = 2400   // ms: the old picture is held so the eye can register it, then the change plays

/**
 * Shows the picture the learner saw last. When the map is on screen and the server has moved on, it holds the old picture
 * for a moment, then switches and plays the difference, once. The last seen picture is saved, so a reload does not replay it.
 */
function useReplay(root: React.RefObject<HTMLDivElement | null>, key: string, now: Snap) {
  const [first] = useState(() => { try { return localStorage.getItem(key) === null } catch { return false } })
  const intro = useRef(first)
  const [seen, setSeen] = usePersisted<Snap>(key, now)
  const [onScreen, setOnScreen] = useState(false)
  const [play, setPlay] = useState<Play | null>(null)
  const [recap, setRecap] = useState<Play | null>(null)
  const count = useRef(0)
  const latest = useRef(now)
  latest.current = now
  const nowSig = JSON.stringify(now), seenSig = JSON.stringify(seen)

  useEffect(() => { setSeen((s) => s) }, [setSeen])   // save the starting picture even if the map is never opened
  useEffect(() => {
    if (!root.current) return undefined
    const io = new IntersectionObserver(([e]) => setOnScreen(e.intersectionRatio >= 0.25), { threshold: [0, 0.25] })
    io.observe(root.current)
    return () => io.disconnect()
  }, [root])
  useEffect(() => {
    if (!onScreen) { setPlay(null); setRecap(null); return undefined }
    if (nowSig === seenSig && !intro.current) return undefined
    const t = window.setTimeout(() => {
      const next = latest.current
      const diff = <T extends string>(a: Record<string, T>, b: Record<string, T>) => Object.fromEntries(Object.keys(b).filter((k) => a[k] && a[k] !== b[k]).map((k) => [k, a[k]]))
      const p: Play = { id: ++count.current, n: diff(seen.n, next.n), e: diff(seen.e, next.e), intro: intro.current }
      intro.current = false
      setPlay(p)
      if (Object.keys(p.n).length + Object.keys(p.e).length) setRecap(p)
      setSeen(next)
    }, HOLD)
    return () => window.clearTimeout(t)
  }, [onScreen, nowSig, seenSig])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!play) return undefined
    const t = window.setTimeout(() => setPlay(null), PLAY)
    return () => window.clearTimeout(t)
  }, [play])
  return { shown: seen, play, recap, pending: nowSig !== seenSig, unseen: !onScreen && nowSig !== seenSig ? nowSig : '' }
}

/** The motion for one line that just changed: it draws itself in, snaps apart, or pulls back. */
function WireChange({ from, to, x1, y1, x2, y2 }: { from: Edge; to: Edge; x1: number; y1: number; x2: number; y2: number }) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2
  const old = from === 'live' ? 'stroke-emerald-500' : from === 'broken' ? 'stroke-rose-500' : 'stroke-slate-400'
  if (to === 'live') {
    return (
      <g aria-hidden>
        <line x1={x1} y1={y1} x2={x2} y2={y2} pathLength={1} strokeWidth="3" className="dvc-draw stroke-emerald-500" />
        <line x1={x1} y1={y1} x2={x2} y2={y2} pathLength={1} strokeWidth="7" strokeLinecap="round" className="dvc-spark stroke-emerald-300" />
      </g>
    )
  }
  if (to === 'broken') {
    return (
      <g aria-hidden>
        <line x1={x1} y1={y1} x2={mx} y2={my} pathLength={1} strokeWidth="3" className={`dvc-retract ${old}`} />
        <line x1={x2} y1={y2} x2={mx} y2={my} pathLength={1} strokeWidth="3" className={`dvc-retract ${old}`} />
        <g className="dvc-burst">
          <circle cx={mx} cy={my} r="11" className="fill-rose-500" />
          <path d={`M${mx - 4} ${my - 4}l8 8M${mx + 4} ${my - 4}l-8 8`} strokeWidth="2.5" strokeLinecap="round" className="stroke-white" />
        </g>
      </g>
    )
  }
  return <line aria-hidden x1={x1} y1={y1} x2={x2} y2={y2} pathLength={1} strokeWidth="3" className={`dvc-retract ${old}`} />
}

const WIRE_WORD: Record<Edge, string> = { live: 'connected', broken: 'broken', idle: 'switched off' }

/** The "live visual topology map" (spec 0.3): every badge below is derived from the simulated server state, never hard-coded. */
export default function TopologyMap({ world, nodes, seenKey, onUnseen }: { world: World; nodes: TopologyNode[]; seenKey: string; onUnseen: (change: string) => void }) {
  const badges = deriveBadges(world)
  const badgeOf = (id: string): HealthBadge => (badges as Record<string, HealthBadge>)[id] ?? 'PENDING'
  const root = useRef<HTMLDivElement>(null)
  const { W, H, fit, at } = layout(nodes)
  const { shown, play, recap, pending, unseen } = useReplay(root, seenKey, {
    n: Object.fromEntries(nodes.map((n) => [n.id, badgeOf(n.id)])),
    e: Object.fromEntries(nodes.flatMap((n) => n.edges.map((e) => [`${n.id}>${e.to}`, edgeState(world, n.id, e.to)]))),
  })
  useEffect(() => { onUnseen(unseen) }, [unseen, onUnseen])
  // machines at either end of a line that just came up
  const woken = new Set(Object.keys(play?.e ?? {}).filter((k) => shown.e[k] === 'live').flatMap((k) => k.split('>')))
  const name = (id: string) => nodes.find((n) => n.id === id)?.name ?? id
  const changes = recap ? [
    ...Object.entries(recap.n).map(([id, was]) => ({ key: id, what: name(id), text: `${BADGE_META[was].label} → ${BADGE_META[shown.n[id]].label}`, tone: BADGE_META[shown.n[id]].tone as Tone })),
    ...Object.entries(recap.e).map(([k, was]) => ({ key: k, what: k.split('>').map(name).join(' to '), text: `${WIRE_WORD[was]} → ${WIRE_WORD[shown.e[k]]}`, tone: (shown.e[k] === 'live' ? 'ok' : shown.e[k] === 'broken' ? 'bad' : 'warn') as Tone })),
  ].sort((a, b) => Number(b.tone === 'bad') - Number(a.tone === 'bad')) : []   // breakages first: the row can scroll
  const summary = `Topology health. ${nodes.map((n) => `${n.name} ${BADGE_META[badgeOf(n.id)].label}`).join(', ')}.`
  return (
    <div ref={root} className="dz overflow-x-auto px-2 pt-2">
      {/* one row above the map (the pane is short); it is there before the change plays, so nothing jumps */}
      <div aria-live="polite">
        {(pending || recap) && (
          <div tabIndex={0} role="group" aria-label="Changes since you last looked" className="dvx-step no-scrollbar mb-1 flex h-7 items-center gap-1.5 overflow-x-auto whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
            <b className="shrink-0">{changes.length ? 'Changed:' : 'Something changed…'}</b>
            {changes.map((c) => (
              <span key={c.key} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-200/80 px-2 py-0.5 dark:bg-white/10">
                <span aria-hidden className={`h-2 w-2 rounded-full ${c.tone === 'ok' ? 'bg-emerald-500' : c.tone === 'bad' ? 'bg-rose-500' : 'bg-amber-500'}`} />
                <span><b>{c.what}</b>: {c.text}</span>
              </span>
            ))}
          </div>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="mx-auto block h-auto w-full" style={{ minWidth: W * 0.75, maxWidth: W * 1.3, maxHeight: pending || recap ? fit - 48 : fit }}>
        <title>{summary}</title>
        {nodes.flatMap((n) => n.edges.map((e) => {
          const t = nodes.find((x) => x.id === e.to)!
          const [ax, ay] = at(n), [bx, by] = at(t)
          const len = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / len, uy = (by - ay) / len
          const d1 = clear(n, ux, uy), d2 = clear(t, -ux, -uy)
          const x1 = ax + ux * d1, y1 = ay + uy * d1, x2 = bx - ux * d2, y2 = by - uy * d2
          const lines = wrap(e.label ?? '', 12)
          const key = `${n.id}>${e.to}`
          const st = shown.e[key] ?? edgeState(world, n.id, e.to)
          const was = play?.e[key]
          return (
            <g key={`${n.id}>${e.to}`}>
              <g key={was ? play!.id : 'still'} className={was ? `dvc-wire dvc-to-${st}` : undefined}>
                <g className="dvc-final">
                  <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={st === 'live' ? 2.5 : 2} className={`${edgeClass[st]} ${st === 'broken' ? 'dvx-broken' : ''}`} />
                  {st === 'live' && <line aria-hidden x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="5" strokeLinecap="round" className="dvx-flow stroke-emerald-400" />}
                </g>
                {was && <WireChange from={was} to={st} x1={x1} y1={y1} x2={x2} y2={y2} />}
              </g>
              <text textAnchor={Math.abs(ux) < 0.2 ? 'start' : 'middle'} fontSize="10" strokeWidth="4" paintOrder="stroke" className="fill-slate-500 stroke-white dark:fill-slate-400 dark:stroke-[#181b22]">
                {lines.map((l, i) => <tspan key={i} x={(x1 + x2) / 2 + (Math.abs(ux) < 0.2 ? 9 : 0)} y={(y1 + y2) / 2 + (i - lines.length + 1) * 13 - 6 + (lines.length > 1 ? 13 : 0)}>{l}</tspan>)}
              </text>
            </g>
          )
        }))}
        {nodes.map((n) => {
          const b = shown.n[n.id] ?? badgeOf(n.id), m = BADGE_META[b]
          const moved = !!play?.n[n.id]
          const motion: Motion | null = moved ? (m.tone === 'ok' ? 'start' : m.tone === 'bad' ? 'fail' : 'stop') : play?.intro && m.tone === 'ok' ? 'start' : woken.has(n.id) && m.tone === 'ok' ? 'wake' : null
          const family = familyOf(iconFor(n))
          const [cx, cy] = at(n)
          const { title, detail } = caption(n.name)
          const Icon = iconFor(n), Mark = mark[m.tone].Icon
          const under = cy + HALF + 15
          return (
            <g key={motion ? `${n.id}:${play!.id}` : n.id} className={motion ? `dvc-m-${motion} dvc-f-${family} ${moved ? `dvc-node dvc-node-${m.tone}` : ''}` : undefined}>
              <title>{`${n.name}: ${m.label}`}</title>
              <rect x={cx - HALF} y={cy - HALF} width={TILE} height={TILE} rx="14" strokeWidth="1.5" className={`dvc-tile ${tile[m.tone]}`} />
              {moved && [0, 1].map((i) => <rect key={i} aria-hidden x={cx - HALF} y={cy - HALF} width={TILE} height={TILE} rx="14" fill="none" strokeWidth="3" className={`dvc-ripple ${ripple[m.tone]}`} style={{ animationDelay: `${i * 0.35}s` }} />)}
              <g className="dvc-icon"><Icon x={cx - 15} y={cy - 15} width={30} height={30} strokeWidth={1.6} aria-hidden className={iconTone[m.tone]} /></g>
              {motion && <NodeFx family={family} motion={motion} x={cx} y={cy} />}
              <circle cx={cx + HALF - 3} cy={cy - HALF + 3} r="8.5" strokeWidth="2" className={`stroke-white dark:stroke-[#181b22] ${mark[m.tone].dot}`} />
              <Mark x={cx + HALF - 8.5} y={cy - HALF - 2.5} width={11} height={11} strokeWidth={3.5} aria-hidden className="text-white" />
              <text textAnchor="middle" fontSize="12" fontWeight="600" className="fill-slate-800 dark:fill-slate-100">
                {title.map((l, i) => <tspan key={i} x={cx} y={under + i * 14}>{l}</tspan>)}
              </text>
              {detail && <text x={cx} y={under + title.length * 14 - 1} textAnchor="middle" fontSize="10" className="fill-slate-500 dark:fill-slate-400">{detail}</text>}
              {/* healthy machines stay quiet; a status word appears only when something needs a look */}
              {m.tone !== 'ok' && <text x={cx} y={under + title.length * 14 + (detail ? 12 : 0)} textAnchor="middle" fontSize="10.5" fontWeight="700" className={badgeText[m.tone]}>{m.label}</text>}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

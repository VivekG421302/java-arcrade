import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Boxes, Check, Cloud, Cog, Container, Database, DoorOpen, Ellipsis, Globe, Laptop, Network, Package, Server, ShipWheel, Split, Workflow, X, Zap, AppWindow, type LucideIcon } from 'lucide-react'
import { BADGE_META, ciEdgeState, k8sEdgeState, cloudEdgeState, deriveBadges, dockerEdgeState, upstreamBroken } from '../engine/badges'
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

/** Nodes whose badge changed since the map was last on screen. A change made while the map is hidden is shown when it opens. */
function useChanged(root: React.RefObject<HTMLDivElement | null>, now: Map<string, string>) {
  const seen = useRef(now)
  const [changed, setChanged] = useState<Set<string>>(new Set())
  useLayoutEffect(() => {
    if (!root.current?.getClientRects().length) return
    const c = [...now].filter(([id, b]) => seen.current.has(id) && seen.current.get(id) !== b).map(([id]) => id)
    seen.current = now
    if (c.length) setChanged(new Set(c))
  })
  useEffect(() => {
    if (!changed.size) return
    const t = window.setTimeout(() => setChanged(new Set()), 1500)
    return () => window.clearTimeout(t)
  }, [changed])
  return changed
}

/** The "live visual topology map" (spec 0.3): every badge below is derived from the simulated server state, never hard-coded. */
export default function TopologyMap({ world, nodes }: { world: World; nodes: TopologyNode[] }) {
  const badges = deriveBadges(world)
  const badgeOf = (id: string): HealthBadge => (badges as Record<string, HealthBadge>)[id] ?? 'PENDING'
  const root = useRef<HTMLDivElement>(null)
  const { W, H, fit, at } = layout(nodes)
  const changed = useChanged(root, new Map(nodes.map((n) => [n.id, badgeOf(n.id)])))
  const summary = `Topology health. ${nodes.map((n) => `${n.name} ${BADGE_META[badgeOf(n.id)].label}`).join(', ')}.`
  return (
    <div ref={root} className="dz overflow-x-auto px-2 pt-2">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="mx-auto block h-auto w-full" style={{ minWidth: W * 0.75, maxWidth: W * 1.3, maxHeight: fit }}>
        <title>{summary}</title>
        {nodes.flatMap((n) => n.edges.map((e) => {
          const t = nodes.find((x) => x.id === e.to)!
          const [ax, ay] = at(n), [bx, by] = at(t)
          const len = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / len, uy = (by - ay) / len
          const d1 = clear(n, ux, uy), d2 = clear(t, -ux, -uy)
          const x1 = ax + ux * d1, y1 = ay + uy * d1, x2 = bx - ux * d2, y2 = by - uy * d2
          const lines = wrap(e.label ?? '', 12)
          const st = edgeState(world, n.id, e.to)
          return (
            <g key={`${n.id}>${e.to}`}>
              {/* keyed by state: a line that connects, breaks or drops flashes as it changes */}
              <g key={st} className="dvx-wire">
                <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={st === 'live' ? 2.5 : 2} className={`${edgeClass[st]} ${st === 'broken' ? 'dvx-broken' : ''}`} />
              {st === 'live' && <line aria-hidden x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="5" strokeLinecap="round" className="dvx-flow stroke-emerald-400" />}
              </g>
              <text textAnchor={Math.abs(ux) < 0.2 ? 'start' : 'middle'} fontSize="10" strokeWidth="4" paintOrder="stroke" className="fill-slate-500 stroke-white dark:fill-slate-400 dark:stroke-[#181b22]">
                {lines.map((l, i) => <tspan key={i} x={(x1 + x2) / 2 + (Math.abs(ux) < 0.2 ? 9 : 0)} y={(y1 + y2) / 2 + (i - lines.length + 1) * 13 - 6 + (lines.length > 1 ? 13 : 0)}>{l}</tspan>)}
              </text>
            </g>
          )
        }))}
        {nodes.map((n) => {
          const b = badgeOf(n.id), m = BADGE_META[b]
          const [cx, cy] = at(n)
          const { title, detail } = caption(n.name)
          const Icon = iconFor(n), Mark = mark[m.tone].Icon
          const under = cy + HALF + 15
          return (
            <g key={n.id}>
              <title>{`${n.name}: ${m.label}`}</title>
              <rect x={cx - HALF} y={cy - HALF} width={TILE} height={TILE} rx="14" strokeWidth="1.5" className={`${tile[m.tone]} ${changed.has(n.id) ? `dvx-node dvx-node-${m.tone}` : ''}`} />
              <Icon x={cx - 15} y={cy - 15} width={30} height={30} strokeWidth={1.6} aria-hidden className={iconTone[m.tone]} />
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

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BADGE_META, ciEdgeState, k8sEdgeState, cloudEdgeState, deriveBadges, dockerEdgeState, upstreamBroken } from '../engine/badges'
import { listensOn } from '../engine/nginx'
import { appProc, pgAccepting, ufwBlocks, type World } from '../engine/world'
import type { HealthBadge, TopologyNode } from '../types'

const BW = 140, BH = 70

/** Splits a long name or line label into two balanced lines, so boxes and gaps can stay narrow. */
function wrap(t: string, max: number): string[] {
  if (t.length <= max) return [t]
  const cuts = [...t].flatMap((c, i) => (c === ' ' ? [i] : []))
  if (!cuts.length) return [t]
  const i = cuts.reduce((a, b) => (Math.abs(b - t.length / 2) < Math.abs(a - t.length / 2) ? b : a))
  return [t.slice(0, i), t.slice(i + 1)]
}
const textW = (t: string, per: number) => Math.max(...wrap(t, per === 6.2 ? 12 : 18).map((l) => l.length)) * per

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
  const bw = Math.max(BW, ...nodes.map((n) => Math.ceil(textW(n.name, 7.4)) + 16))
  const gaps = cols.slice(1).map(() => 40)
  for (const n of nodes) for (const e of n.edges) {
    const t = nodes.find((x) => x.id === e.to)!
    const a = Math.min(col(n), col(t)), b = Math.max(col(n), col(t))
    if (b - a === 1) gaps[a] = Math.max(gaps[a], Math.ceil(textW(e.label ?? '', 6.2)) + (row(n) === row(t) ? 22 : 10))
  }
  const xs = gaps.reduce((v, g) => [...v, v[v.length - 1] + bw + g], [bw / 2 + 6])
  const step = rows.length > 2 ? 100 : 150
  return {
    bw,
    W: xs[xs.length - 1] + bw / 2 + 6,
    H: (rows.length - 1) * step + BH + 16,
    at: (n: TopologyNode): [number, number] => [xs[col(n)], BH / 2 + 8 + row(n) * step],
  }
}

type Edge = 'live' | 'broken' | 'idle'
const edgeClass: Record<Edge, string> = {
  live: 'stroke-emerald-500',
  broken: 'stroke-rose-500 [stroke-dasharray:6_5]',
  idle: 'stroke-slate-300 dark:stroke-slate-600 [stroke-dasharray:3_6]',
}
const nodeRing: Record<'ok' | 'warn' | 'bad', string> = { ok: 'stroke-emerald-500', warn: 'stroke-amber-500', bad: 'stroke-rose-500' }
const badgeText: Record<'ok' | 'warn' | 'bad', string> = { ok: 'fill-emerald-700 dark:fill-emerald-300', warn: 'fill-amber-700 dark:fill-amber-300', bad: 'fill-rose-700 dark:fill-rose-300' }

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
  const { W, H, bw, at } = layout(nodes)
  const changed = useChanged(root, new Map(nodes.map((n) => [n.id, badgeOf(n.id)])))
  const summary = `Topology health. ${nodes.map((n) => `${n.name} ${BADGE_META[badgeOf(n.id)].label}`).join(', ')}.`
  return (
    <div ref={root} className="dz overflow-x-auto px-2 pt-2">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="mx-auto block h-auto w-full" style={{ minWidth: W * 0.75, maxWidth: W * 1.3 }}>
        <title>{summary}</title>
        {nodes.flatMap((n) => n.edges.map((e) => {
          const t = nodes.find((x) => x.id === e.to)!
          const [x1, y1] = at(n), [x2, y2] = at(t)
          const lines = wrap(e.label ?? '', 12)
          const st = edgeState(world, n.id, e.to)
          return (
            <g key={`${n.id}>${e.to}`}>
              {/* keyed by state: a line that connects, breaks or drops flashes as it changes */}
              <g key={st} className="dvx-wire">
                <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={st === 'live' ? 2.5 : 2} className={`${edgeClass[st]} ${st === 'broken' ? 'dvx-broken' : ''}`} />
              {st === 'live' && <line aria-hidden x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="5" strokeLinecap="round" className="dvx-flow stroke-emerald-400" />}
              </g>
              <text textAnchor="middle" fontSize="11" strokeWidth="5" paintOrder="stroke" className="fill-slate-600 stroke-white dark:fill-slate-300 dark:stroke-[#181b22]">
                {lines.map((l, i) => <tspan key={i} x={(x1 + x2) / 2} y={(y1 + y2) / 2 + (i - lines.length + 1) * 13 - 6 + (lines.length > 1 ? 13 : 0)}>{l}</tspan>)}
              </text>
            </g>
          )
        }))}
        {nodes.map((n) => {
          const b = badgeOf(n.id), m = BADGE_META[b]
          const [cx, cy] = at(n), x = cx - bw / 2, y = cy - BH / 2
          const name = wrap(n.name, 18)
          return (
            <g key={n.id}>
              <rect x={x} y={y} width={bw} height={BH} rx="10" strokeWidth="2" className={`fill-white dark:fill-[#22252d] ${nodeRing[m.tone]} ${changed.has(n.id) ? `dvx-node dvx-node-${m.tone}` : ''}`} />
              <text textAnchor="middle" fontSize="12.5" fontWeight="600" className="fill-slate-800 dark:fill-slate-100">
                {name.map((l, i) => <tspan key={i} x={cx} y={y + (name.length > 1 ? 19 + i * 16 : 28)}>{l}</tspan>)}
              </text>
              <text x={cx} y={y + 57} textAnchor="middle" fontSize="11.5" fontWeight="600" className={badgeText[m.tone]}>{m.emoji} {m.label}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

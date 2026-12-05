// The Stage 6 cloud model: an AWS-style account with a VPC, subnets, route tables, gateways, security groups, instances, a load balancer, a managed
// database and S3. It is pure data plus the one question that matters for the labs: "can THIS thing reach THAT thing on THIS port?",
// answered the way AWS answers it (a silent security-group drop is a timeout; a closed port on a reachable host is a refusal).
import { hex } from './docker'
import type { World } from './world'

export const REGION = 'ap-south-1'
export const ACCOUNT = '123456789012'

// ---------- CIDR ----------

export interface Cidr { base: number; bits: number }
export function parseCidr(s: string): Cidr | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(s.trim())
  if (!m) return null
  const o = [m[1], m[2], m[3], m[4]].map(Number)
  const bits = Number(m[5])
  if (o.some((x) => x > 255) || bits > 32) return null
  const ip = ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
  return { base: (ip & mask) >>> 0, bits }
}
export const ipToInt = (s: string): number | null => { const c = parseCidr(`${s}/32`); return c ? c.base : null }
export const intToIp = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
export const cidrContainsIp = (c: Cidr, ip: number) => c.bits === 0 || (ip >>> (32 - c.bits)) === (c.base >>> (32 - c.bits))
export const cidrContains = (outer: Cidr, inner: Cidr) => inner.bits >= outer.bits && cidrContainsIp(outer, inner.base)
export const cidrOverlap = (a: Cidr, b: Cidr) => cidrContains(a, b) || cidrContains(b, a)

// ---------- resources ----------

export interface Tag { Key: string; Value: string }
export interface VpcR { id: string; cidr: string; dnsHostnames: boolean; dnsSupport: boolean; tags: Tag[]; igw?: string }
export interface SubnetR { id: string; vpc: string; cidr: string; az: string; mapPublicIp: boolean; tags: Tag[] }
export interface IgwR { id: string; vpc: string | null; tags: Tag[] }
export interface NatR { id: string; subnet: string; eip: string; ip: string; readyAt: number; tags: Tag[] }
export interface RouteR { dest: string; target: string }   // target: local | igw-... | nat-...
export interface RtbR { id: string; vpc: string; routes: RouteR[]; subnets: string[]; main: boolean; tags: Tag[] }
export interface SgRule { proto: 'tcp' | 'udp' | 'icmp' | '-1'; from: number; to: number; cidr?: string; sg?: string }
export interface SgR { id: string; name: string; desc: string; vpc: string; ingress: SgRule[]; egress: SgRule[]; tags: Tag[] }
export interface InstR {
  id: string; subnet: string; vpc: string; sgs: string[]; type: string; image: string; privateIp: string; publicIp?: string; state: 'pending' | 'running' | 'stopped' | 'terminated'
  readyAt: number; launched: number; userData: string; tags: Tag[]; actuator: boolean; leak: boolean
  /** The shop on the instance: its application.properties, the build it runs, and whether a load burst has hit it since it last started. */
  props: string; version: string; loaded: boolean
}
export interface TgR { arn: string; name: string; vpc: string; port: number; protocol: string; healthPath: string; interval: number; healthyThreshold: number; unhealthyThreshold: number; targets: { id: string; since: number }[] }
export interface ListenerR { arn: string; port: number; protocol: string; tg: string }
export interface AlbR { arn: string; name: string; dns: string; subnets: string[]; sgs: string[]; vpc: string; listeners: ListenerR[]; readyAt: number }
export interface DbSubnetGroup { name: string; subnets: string[]; vpc: string }
export interface RdsR { id: string; cls: string; engine: string; multiAz: boolean; encrypted: boolean; sgs: string[]; subnetGroup: string; endpoint: string; ip: string; readyAt: number; maxConnections: number; port: number; user: string }
export interface BucketR { name: string; created: number; policy: string | null; encrypted: boolean; objects: Record<string, number> }

export interface CloudState {
  seq: number; configured: boolean
  vpcs: VpcR[]; subnets: SubnetR[]; igws: IgwR[]; nats: NatR[]; rtbs: RtbR[]; sgs: SgR[]; instances: InstR[]; tgs: TgR[]; albs: AlbR[]
  dbSubnetGroups: DbSubnetGroup[]; rds: RdsR[]; buckets: BucketR[]; eips: { id: string; ip: string }[]
  rr?: number   // round-robin counter for the load balancer
}

export const emptyCloud = (): CloudState => ({ seq: 1, configured: true, vpcs: [], subnets: [], igws: [], nats: [], rtbs: [], sgs: [], instances: [], tgs: [], albs: [], dbSubnetGroups: [], rds: [], buckets: [], eips: [] })

export function cl(w: World): CloudState {
  if (!w.x.cloud) w.x.cloud = emptyCloud()
  return w.x.cloud
}

export const rid = (w: World, prefix: string, len = 17) => `${prefix}-${hex(cl(w).seq++ * 7919).slice(0, len)}`
export const nameOf = (tags: Tag[]) => tags.find((t) => t.Key === 'Name')?.Value ?? ''

export const findVpc = (w: World, id: string) => cl(w).vpcs.find((v) => v.id === id)
export const findSubnet = (w: World, id: string) => cl(w).subnets.find((s) => s.id === id)
export const findSg = (w: World, ref: string) => cl(w).sgs.find((s) => s.id === ref || s.name === ref)
export const findInstance = (w: World, id: string) => cl(w).instances.find((i) => i.id === id)

/** The route table that governs a subnet: its own association, else the VPC's main table. */
export function routeTableOf(w: World, subnet: SubnetR): RtbR | undefined {
  const c = cl(w)
  return c.rtbs.find((r) => r.subnets.includes(subnet.id)) ?? c.rtbs.find((r) => r.vpc === subnet.vpc && r.main)
}

/** Does this subnet have a route to the internet gateway (what makes a subnet "public")? */
export const subnetIsPublic = (w: World, s: SubnetR) => !!routeTableOf(w, s)?.routes.some((r) => r.dest === '0.0.0.0/0' && r.target.startsWith('igw-'))

export function nextPrivateIp(w: World, subnet: SubnetR): string {
  const c = cl(w), cidr = parseCidr(subnet.cidr)!
  const used = new Set([...c.instances.map((i) => i.privateIp), ...c.rds.map((r) => r.ip), ...c.nats.map((n) => n.ip)])
  for (let n = cidr.base + 4; n < cidr.base + 2 ** (32 - cidr.bits) - 1; n++) { const ip = intToIp(n); if (!used.has(ip)) return ip }
  return intToIp(cidr.base + 4)
}

// ---------- statuses that change with time ----------

export const instanceState = (w: World, i: InstR): InstR['state'] => (i.state === 'pending' && w.clock >= i.readyAt ? 'running' : i.state)
export const natState = (w: World, n: NatR) => (w.clock >= n.readyAt ? 'available' : 'pending')
export const rdsState = (w: World, r: RdsR) => (w.clock >= r.readyAt ? 'available' : 'creating')

// ---------- security groups and reachability ----------

const ruleCovers = (r: SgRule, port: number, proto = 'tcp') => (r.proto === '-1' || (r.proto === proto && port >= r.from && port <= r.to))

/** Does the destination's security group allow this source? Sources are an IP (checked against CIDR rules) plus the source's own groups (SG references). */
export function sgAllows(w: World, sgIds: string[], port: number, srcIp: number | null, srcSgs: string[]): boolean {
  for (const id of sgIds) {
    const sg = cl(w).sgs.find((s) => s.id === id)
    if (!sg) continue
    for (const r of sg.ingress) {
      if (!ruleCovers(r, port)) continue
      if (r.cidr) { const c = parseCidr(r.cidr); if (c && srcIp !== null && cidrContainsIp(c, srcIp)) return true }
      if (r.sg && srcSgs.includes(r.sg)) return true
    }
  }
  return false
}
const egressAllows = (w: World, sgIds: string[], port: number, dstIp: number) => sgIds.some((id) => cl(w).sgs.find((s) => s.id === id)?.egress.some((r) => ruleCovers(r, port) && (!r.cidr || (parseCidr(r.cidr) && cidrContainsIp(parseCidr(r.cidr)!, dstIp)))))

export interface Target { kind: 'rds' | 'alb' | 'instance' | 'internet'; ip: string; sgs: string[]; listens: (port: number) => boolean; vpc: string | null; subnetIds: string[]; name: string }

/** DNS as an instance in the VPC would see it: RDS endpoints and ALB names resolve to private addresses, public names to public ones. */
export function resolveName(w: World, host: string): Target | null {
  const c = cl(w)
  const ip = ipToInt(host)
  const rds = c.rds.find((r) => r.endpoint === host)
  if (rds) return { kind: 'rds', ip: rds.ip, sgs: rds.sgs, listens: (p) => p === rds.port && rdsState(w, rds) === 'available', vpc: c.subnets.find((s) => c.dbSubnetGroups.find((g) => g.name === rds.subnetGroup)?.subnets.includes(s.id))?.vpc ?? null, subnetIds: c.dbSubnetGroups.find((g) => g.name === rds.subnetGroup)?.subnets ?? [], name: host }
  const alb = c.albs.find((a) => a.dns === host)
  if (alb) {
    const sub = findSubnet(w, alb.subnets[0])
    return { kind: 'alb', ip: sub ? nextPrivateIpPreview(w, sub) : '10.0.0.10', sgs: alb.sgs, listens: (p) => w.clock >= alb.readyAt && alb.listeners.some((l) => l.port === p), vpc: alb.vpc, subnetIds: alb.subnets, name: host }
  }
  const inst = c.instances.find((i) => i.privateIp === host || i.publicIp === host)
  if (inst) return { kind: 'instance', ip: inst.privateIp, sgs: inst.sgs, listens: (p) => instanceState(w, inst) === 'running' && p === 8080, vpc: inst.vpc, subnetIds: [inst.subnet], name: host }
  if (ip !== null || /\./.test(host)) return { kind: 'internet', ip: ip !== null ? host : '93.184.216.34', sgs: [], listens: () => true, vpc: null, subnetIds: [], name: host }
  return null
}
const nextPrivateIpPreview = (w: World, s: SubnetR) => intToIp(parseCidr(s.cidr)!.base + 10)

export type Reach = { result: 'ok' | 'timeout' | 'refused' | 'dns'; ip?: string; why?: string }

/** Can an instance reach host:port? A silent drop (route or security group) is a timeout; a reachable host with nothing listening is a refusal. */
export function reachFromInstance(w: World, src: InstR, host: string, port: number): Reach {
  const t = resolveName(w, host)
  if (!t) return { result: 'dns' }
  const srcSubnet = findSubnet(w, src.subnet)!
  const srcIp = ipToInt(src.privateIp)!
  const dstIp = ipToInt(t.ip) ?? 0
  if (!egressAllows(w, src.sgs, port, dstIp)) return { result: 'timeout', ip: t.ip, why: 'egress' }
  if (t.kind === 'internet') {
    const rt = routeTableOf(w, srcSubnet)
    const def = rt?.routes.find((r) => r.dest === '0.0.0.0/0')
    if (!def) return { result: 'timeout', ip: t.ip, why: 'no default route' }
    if (def.target.startsWith('igw-') && !src.publicIp) return { result: 'timeout', ip: t.ip, why: 'no public ip' }
    if (def.target.startsWith('nat-') && !cl(w).nats.some((n) => n.id === def.target && natState(w, n) === 'available')) return { result: 'timeout', ip: t.ip, why: 'nat not ready' }
    return { result: 'ok', ip: t.ip }
  }
  if (t.vpc !== src.vpc) return { result: 'timeout', ip: t.ip, why: 'different vpc' }
  if (!sgAllows(w, t.sgs, port, srcIp, src.sgs)) return { result: 'timeout', ip: t.ip, why: 'sg' }
  return t.listens(port) ? { result: 'ok', ip: t.ip } : { result: 'refused', ip: t.ip }
}

// ---------- the app on an instance (from its user-data) ----------

/** What the shop on an instance is configured with, read from the user-data script the learner launched it with. */
export function appConfig(i: InstR): { runs: boolean; db: string; pool: number } {
  const ud = i.userData
  const db = /DB_URL=jdbc:postgresql:\/\/([^:/\s]+)/.exec(ud)?.[1] ?? /spring\.datasource\.url=jdbc:postgresql:\/\/([^:/\s]+)/.exec(ud)?.[1] ?? ''
  const pool = Number(/maximum-pool-size=(\d+)/.exec(ud)?.[1] ?? 10)   // (the properties file on the instance is read with propOf)
  return { runs: /docker run|java -jar|systemctl start/.test(ud) || ud.trim() === '', db, pool }
}

export const defaultProps = (db: string) => ['server.port=8080', `spring.datasource.url=jdbc:postgresql://${db || 'localhost'}:5432/shopdb`, 'spring.datasource.hikari.maximum-pool-size=10', 'spring.datasource.hikari.minimum-idle=3', 'spring.datasource.hikari.connection-timeout=30000', 'spring.datasource.hikari.idle-timeout=600000', 'spring.datasource.hikari.max-lifetime=1700000', 'spring.datasource.hikari.leak-detection-threshold=60000', ''].join('\n')
export const propOf = (i: InstR, key: string) => new RegExp(`^spring\\.datasource\\.hikari\\.${key}=(.*)$`, 'm').exec(i.props)?.[1]?.trim()

/** Can the shop on this instance reach the database it is configured for? (An unknown name is ignored: only a real RDS endpoint is judged.) */
export function dbReachable(w: World, i: InstR): { ok: boolean; why?: 'timeout' | 'refused'; host: string } {
  const host = appConfig(i).db
  const t = host ? resolveName(w, host) : null
  if (!t || t.kind !== 'rds') return { ok: true, host }
  const r = reachFromInstance(w, i, host, 5432)
  return r.result === 'ok' ? { ok: true, host } : { ok: false, why: r.result === 'refused' ? 'refused' : 'timeout', host }
}

export type Health = 'initial' | 'healthy' | 'unhealthy' | 'unused'
/** What the load balancer's health check says about one registered target. */
export function targetHealth(w: World, tg: TgR, targetId: string): { state: Health; reason?: string; desc?: string } {
  const inst = findInstance(w, targetId)
  const reg = tg.targets.find((t) => t.id === targetId)
  if (!inst || !reg) return { state: 'unused', reason: 'Target.NotRegistered' }
  if (instanceState(w, inst) !== 'running') return { state: 'unhealthy', reason: 'Target.Timeout', desc: 'Request timed out' }
  if (w.clock - reg.since < tg.interval * tg.healthyThreshold) return { state: 'initial', reason: 'Elb.InitialHealthChecking', desc: 'Initial health checking in progress' }
  const answers = ['/', '/api/health', ...(inst.actuator ? ['/actuator/health'] : [])]
  if (!dbReachable(w, inst).ok) return { state: 'unhealthy', reason: 'Target.FailedHealthChecks', desc: 'Health checks failed' }
  if (!answers.includes(tg.healthPath)) return { state: 'unhealthy', reason: 'Target.ResponseCodeMismatch', desc: 'Health checks failed with these codes: [404]' }
  if (!sgAllows(w, inst.sgs, tg.port, null, cl(w).albs.find((a) => a.vpc === tg.vpc)?.sgs ?? [])) return { state: 'unhealthy', reason: 'Target.Timeout', desc: 'Request timed out' }
  return { state: 'healthy' }
}

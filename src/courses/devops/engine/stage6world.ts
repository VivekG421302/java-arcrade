// The Stage 6 starting world and its incidents. The learner builds the city in Lab 6.1; the incident builders build the finished city directly
// from the model (no CLI), then break one thing.
import { enterStage5 } from './stage5world'
import { ACCOUNT, REGION, cl, emptyCloud, rid, type AlbR, type InstR, type RdsR, type SgR, type SubnetR, type TgR } from './cloud'
import { defaultProps } from './cloud'
import { hex } from './docker'
import { syncWorld, type World } from './world'

export function enterStage6(w: World) {
  enterStage5(w)
  w.x.docker = undefined        // from here on the shop lives in the cloud, not in containers on one box
  w.x.cloud = emptyCloud()
  w.state.stage = 6
  syncWorld(w)
}

export interface CityOptions { sgRule: boolean; actuator: boolean; leak: boolean; healthPath: string; loaded: boolean; killSecond: boolean; pool?: number }

/** The finished Lab 6.1 city: VPC, public / app / data subnets, gateways, three chained security groups, two app instances, RDS, ALB with its target group. */
export function buildCity(w: World, o: CityOptions) {
  const c = cl(w), t = w.clock
  const tag = (n: string) => [{ Key: 'Name', Value: n }]
  const vpc = { id: rid(w, 'vpc'), cidr: '10.20.0.0/16', dnsHostnames: true, dnsSupport: true, tags: tag('shop-vpc'), igw: '' }
  c.vpcs.push(vpc)
  c.rtbs.push({ id: rid(w, 'rtb'), vpc: vpc.id, routes: [{ dest: vpc.cidr, target: 'local' }], subnets: [], main: true, tags: [] })
  const dflt: SgR = { id: rid(w, 'sg'), name: 'default', desc: 'default VPC security group', vpc: vpc.id, ingress: [], egress: [{ proto: '-1', from: 0, to: 0, cidr: '0.0.0.0/0' }], tags: [] }
  dflt.ingress.push({ proto: '-1', from: 0, to: 0, sg: dflt.id }); c.sgs.push(dflt)
  const sub = (name: string, cidr: string, az: string, pub: boolean): SubnetR => { const s = { id: rid(w, 'subnet'), vpc: vpc.id, cidr, az, mapPublicIp: pub, tags: tag(name) }; c.subnets.push(s); return s }
  const pub1 = sub('shop-public-a', '10.20.1.0/24', `${REGION}a`, true), pub2 = sub('shop-public-b', '10.20.2.0/24', `${REGION}b`, true)
  const app1 = sub('shop-app-a', '10.20.11.0/24', `${REGION}a`, false), app2 = sub('shop-app-b', '10.20.12.0/24', `${REGION}b`, false)
  const db1 = sub('shop-data-a', '10.20.21.0/24', `${REGION}a`, false), db2 = sub('shop-data-b', '10.20.22.0/24', `${REGION}b`, false)
  const igw = { id: rid(w, 'igw'), vpc: vpc.id, tags: tag('shop-igw') }; c.igws.push(igw); vpc.igw = igw.id
  const rtPub = { id: rid(w, 'rtb'), vpc: vpc.id, routes: [{ dest: vpc.cidr, target: 'local' }, { dest: '0.0.0.0/0', target: igw.id }], subnets: [pub1.id, pub2.id], main: false, tags: tag('shop-public') }
  const eip = { id: rid(w, 'eipalloc'), ip: '13.233.10.20' }; c.eips.push(eip)
  const nat = { id: rid(w, 'nat'), subnet: pub1.id, eip: eip.id, ip: '10.20.1.15', readyAt: t - 1, tags: tag('shop-nat') }; c.nats.push(nat)
  const rtPriv = { id: rid(w, 'rtb'), vpc: vpc.id, routes: [{ dest: vpc.cidr, target: 'local' }, { dest: '0.0.0.0/0', target: nat.id }], subnets: [app1.id, app2.id], main: false, tags: tag('shop-private') }
  c.rtbs.push(rtPub, rtPriv)
  const sg = (name: string): SgR => { const g: SgR = { id: rid(w, 'sg'), name, desc: name, vpc: vpc.id, ingress: [], egress: [{ proto: '-1', from: 0, to: 0, cidr: '0.0.0.0/0' }], tags: tag(name) }; c.sgs.push(g); return g }
  const sgAlb = sg('sg-alb'), sgApp = sg('sg-app'), sgRds = sg('sg-rds')
  sgAlb.ingress.push({ proto: 'tcp', from: 443, to: 443, cidr: '0.0.0.0/0' }, { proto: 'tcp', from: 80, to: 80, cidr: '0.0.0.0/0' })
  sgApp.ingress.push({ proto: 'tcp', from: 8080, to: 8080, sg: sgAlb.id })
  if (o.sgRule) sgRds.ingress.push({ proto: 'tcp', from: 5432, to: 5432, sg: sgApp.id })
  c.dbSubnetGroups.push({ name: 'shop-db-subnets', subnets: [db1.id, db2.id], vpc: vpc.id })
  const rds: RdsR = { id: 'shop-db', cls: 'db.t3.medium', engine: 'postgres', multiAz: true, encrypted: true, sgs: [sgRds.id], subnetGroup: 'shop-db-subnets', endpoint: `shop-db.${hex(c.seq++).slice(0, 12)}.${REGION}.rds.amazonaws.com`, ip: '10.20.21.4', readyAt: t - 1, maxConnections: 100, port: 5432, user: 'shopuser' }
  c.rds.push(rds)
  const ud = `docker run -d -p 8080:8080 -e DB_URL=jdbc:postgresql://${rds.endpoint}:5432/shopdb shop-app`
  const mkInst = (name: string, s: SubnetR, ip: string): InstR => {
    const i: InstR = { id: rid(w, 'i'), subnet: s.id, vpc: vpc.id, sgs: [sgApp.id], type: 't3.small', image: 'ami-0f5ee92e2d63afc18', privateIp: ip, state: 'running', readyAt: t - 100, launched: t - 3600, userData: ud, tags: tag(name), actuator: o.actuator, leak: o.leak, props: defaultProps(rds.endpoint), version: 'v1.0', loaded: o.loaded }
    if (o.pool) i.props = i.props.replace('maximum-pool-size=10', `maximum-pool-size=${o.pool}`)
    c.instances.push(i); return i
  }
  const i1 = mkInst('shop-app-1', app1, '10.20.11.4'), i2 = mkInst('shop-app-2', app2, '10.20.12.4')
  if (o.killSecond) i2.state = 'stopped'
  const alb: AlbR = { arn: `arn:aws:elasticloadbalancing:${REGION}:${ACCOUNT}:loadbalancer/app/shop-alb/${hex(c.seq++).slice(0, 16)}`, name: 'shop-alb', dns: `shop-alb-${100000000 + c.seq * 13}.${REGION}.elb.amazonaws.com`, subnets: [pub1.id, pub2.id], sgs: [sgAlb.id], vpc: vpc.id, listeners: [], readyAt: t - 1 }
  const tg: TgR = { arn: `arn:aws:elasticloadbalancing:${REGION}:${ACCOUNT}:targetgroup/shop-tg/${hex(c.seq++).slice(0, 16)}`, name: 'shop-tg', vpc: vpc.id, port: 8080, protocol: 'HTTP', healthPath: o.healthPath, interval: 30, healthyThreshold: 5, unhealthyThreshold: 2, targets: [{ id: i1.id, since: t - 1000 }, { id: i2.id, since: t - 1000 }] }
  alb.listeners.push({ arn: `${alb.arn.replace(':loadbalancer/', ':listener/')}/${hex(c.seq++).slice(0, 16)}`, port: 80, protocol: 'HTTP', tg: tg.arn })
  c.albs.push(alb); c.tgs.push(tg)
  c.buckets.push({ name: `shop-uploads-${ACCOUNT}`, created: t - 86_400, policy: null, encrypted: true, objects: {} })
}

/** The ids an incident hands to the learner's terminal, so the commands stay short: $APPI, $RDSEP, $SGRDS ... */
export function cloudVars(w: World): Record<string, string> {
  const c = cl(w)
  const sg = (n: string) => c.sgs.find((x) => x.name === n)?.id ?? ''
  const v: Record<string, string> = {
    VPC: c.vpcs[0]?.id ?? '', APPI: c.instances[0]?.id ?? '', APPI2: c.instances[1]?.id ?? '', SGALB: sg('sg-alb'), SGAPP: sg('sg-app'), SGRDS: sg('sg-rds'),
    RDSEP: c.rds[0]?.endpoint ?? '', TG: c.tgs[0]?.arn ?? '', ALB: c.albs[0]?.arn ?? '', ALBDNS: c.albs[0]?.dns ?? '',
  }
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x))
}

const fresh = (w: World) => { w.x.cloud = emptyCloud() }

/** Chaos 6.1, "The Warehouse Bouncer Lost the Guest List": sg-rds has no rule for sg-app, so the database port times out. */
export function chaos61(w: World) { enterStage6(w); fresh(w); buildCity(w, { sgRule: false, actuator: true, leak: false, healthPath: '/api/health', loaded: false, killSecond: false }); syncWorld(w) }
/** Chaos 6.2, "All Scooters Checked Out, None Returned": findOpenOrders leaks connections; a load burst has just exhausted the pool. */
export function chaos62(w: World) { enterStage6(w); fresh(w); buildCity(w, { sgRule: true, actuator: true, leak: true, healthPath: '/actuator/health', loaded: true, killSecond: false }); syncWorld(w) }
/** Chaos 6.3, "One Showroom Burned Down": no actuator, so the health check 404s everywhere, and one instance is dead. */
export function chaos63(w: World) { enterStage6(w); fresh(w); buildCity(w, { sgRule: true, actuator: false, leak: false, healthPath: '/actuator/health', loaded: false, killSecond: true }); syncWorld(w) }

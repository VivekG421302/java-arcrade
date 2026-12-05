// The `aws` command (Stage 6): a subset of the real CLI over the cloud model in cloud.ts. Output is the real shape (JSON, --query, --output text),
// errors read like AWS ("An error occurred (InvalidSubnet.Range) when calling the CreateSubnet operation: ...").
import { hex } from './docker'
import {
  ACCOUNT, REGION, appConfig, cidrContains, cidrContainsIp, cidrOverlap, cl, findInstance, findSg, findSubnet, findVpc, instanceState, intToIp, ipToInt, nameOf, natState,
  nextPrivateIp, parseCidr, rdsState, reachFromInstance, defaultProps, dbReachable, propOf, resolveName, rid, routeTableOf, sgAllows, subnetIsPublic, targetHealth,
  type AlbR, type InstR, type RdsR, type SgR, type SgRule, type Tag, type TgR,
} from './cloud'
import type { CmdCtx, CmdFn } from './shellTypes'

const AZS = ['ap-south-1a', 'ap-south-1b', 'ap-south-1c']

// ---------- argument parsing ----------

interface Args { pos: string[]; opt: Record<string, string[]> }
function parseArgs(argv: string[]): Args {
  const a: Args = { pos: [], opt: {} }
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i]
    if (x.startsWith('--') && x.length > 2) {
      const [k, ...eq] = x.slice(2).split('=')
      if (eq.length) { (a.opt[k] ??= []).push(eq.join('=')); continue }
      const vals: string[] = []
      while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) vals.push(argv[++i])
      ;(a.opt[k] ??= []).push(...(vals.length ? vals : ['']))
    } else a.pos.push(x)
  }
  return a
}

const tagsOf = (a: Args): Tag[] => {
  const out: Tag[] = []
  for (const spec of a.opt['tag-specifications'] ?? []) for (const m of spec.matchAll(/Key=([^,}]+),\s*Value=([^,}\]]+)/g)) out.push({ Key: m[1], Value: m[2] })
  return out
}

// ---------- output: JSON, --query and --output text ----------

function query(v: unknown, q: string): unknown {
  const toks = q.match(/[A-Za-z_][\w-]*|\[\d*\]|\[\*\]|\./g) ?? []
  const step = (cur: unknown, i: number): unknown => {
    if (i >= toks.length) return cur
    const t = toks[i]
    if (t === '.') return step(cur, i + 1)
    if (t === '[]' || t === '[*]') { if (!Array.isArray(cur)) return null; return cur.flatMap((x) => { const r = step(x, i + 1); return Array.isArray(r) && toks[i + 1] !== undefined && /^\[/.test(toks[i + 1] ?? '') ? r : [r] }).filter((x) => x !== null && x !== undefined) }
    if (/^\[\d+\]$/.test(t)) { const n = Number(t.slice(1, -1)); return Array.isArray(cur) ? step(cur[n], i + 1) : null }
    if (cur !== null && typeof cur === 'object' && !Array.isArray(cur)) return step((cur as Record<string, unknown>)[t], i + 1)
    return null
  }
  return step(v, 0)
}
const textOf = (v: unknown): string[] => {
  if (v === null || v === undefined) return ['None']
  if (Array.isArray(v)) return v.every((x) => x === null || typeof x !== 'object') ? [v.map((x) => (x === null ? 'None' : String(x))).join('\t')] : v.flatMap((x) => textOf(x))
  if (typeof v === 'object') return [Object.values(v).map((x) => (x !== null && typeof x === 'object' ? JSON.stringify(x) : String(x))).join('\t')]
  return [String(v)]
}

function emit(c: CmdCtx, a: Args, data: unknown) {
  const q = a.opt.query?.[0]
  const out = q ? query(data, q) : data
  const fmt = a.opt.output?.[0] ?? 'json'
  if (fmt === 'text') textOf(out).forEach((l) => c.out(l))
  else if (out !== undefined && !(typeof out === 'string' && q)) JSON.stringify(out, null, 4).split('\n').forEach((l) => c.out(l))
  else if (typeof out === 'string') c.out(JSON.stringify(out))
}

const fail = (c: CmdCtx, code: string, op: string, msg: string) => { c.err(`An error occurred (${code}) when calling the ${op} operation: ${msg}`); return 254 }
const missing = (c: CmdCtx, ...names: string[]) => { c.err('usage: aws [options] <command> <subcommand> [<subcommand> ...] [parameters]'); c.err(`aws: error: the following arguments are required: ${names.map((n) => `--${n}`).join(', ')}`); return 252 }
const one = (a: Args, k: string) => a.opt[k]?.[0]
const iso = (t: number) => new Date(t * 1000).toISOString().replace('.000Z', '+00:00')

// ---------- describe shapes ----------

const tagList = (tags: Tag[]) => (tags.length ? tags : undefined)
const vpcShape = (v: ReturnType<typeof findVpc> & object) => ({ CidrBlock: v.cidr, DhcpOptionsId: 'dopt-0a1b2c3d', State: 'available', VpcId: v.id, OwnerId: ACCOUNT, InstanceTenancy: 'default', IsDefault: false, ...(tagList(v.tags) ? { Tags: v.tags } : {}) })
const subnetShape = (c: CmdCtx, s: NonNullable<ReturnType<typeof findSubnet>>) => ({ AvailabilityZone: s.az, AvailableIpAddressCount: 2 ** (32 - parseCidr(s.cidr)!.bits) - 5 - cl(c.w).instances.filter((i) => i.subnet === s.id).length, CidrBlock: s.cidr, MapPublicIpOnLaunch: s.mapPublicIp, State: 'available', SubnetId: s.id, VpcId: s.vpc, ...(tagList(s.tags) ? { Tags: s.tags } : {}) })
const perm = (r: SgRule) => ({ IpProtocol: r.proto, ...(r.proto === '-1' ? {} : { FromPort: r.from, ToPort: r.to }), IpRanges: r.cidr ? [{ CidrIp: r.cidr }] : [], UserIdGroupPairs: r.sg ? [{ GroupId: r.sg, UserId: ACCOUNT }] : [] })
const sgShape = (s: SgR) => ({ GroupName: s.name, GroupId: s.id, Description: s.desc, VpcId: s.vpc, OwnerId: ACCOUNT, IpPermissions: s.ingress.map(perm), IpPermissionsEgress: s.egress.map(perm), ...(tagList(s.tags) ? { Tags: s.tags } : {}) })
const instShape = (c: CmdCtx, i: InstR) => ({
  InstanceId: i.id, InstanceType: i.type, ImageId: i.image, State: { Code: instanceState(c.w, i) === 'running' ? 16 : instanceState(c.w, i) === 'pending' ? 0 : 48, Name: instanceState(c.w, i) },
  SubnetId: i.subnet, VpcId: i.vpc, PrivateIpAddress: i.privateIp, ...(i.publicIp ? { PublicIpAddress: i.publicIp } : {}), LaunchTime: iso(i.launched),
  Placement: { AvailabilityZone: findSubnet(c.w, i.subnet)?.az ?? '' }, SecurityGroups: i.sgs.map((g) => ({ GroupId: g, GroupName: cl(c.w).sgs.find((s) => s.id === g)?.name ?? '' })), ...(tagList(i.tags) ? { Tags: i.tags } : {}),
})
const albShape = (c: CmdCtx, a: AlbR) => ({ LoadBalancerArn: a.arn, DNSName: a.dns, LoadBalancerName: a.name, Scheme: 'internet-facing', VpcId: a.vpc, State: { Code: c.w.clock >= a.readyAt ? 'active' : 'provisioning' }, Type: 'application', AvailabilityZones: a.subnets.map((s) => ({ ZoneName: findSubnet(c.w, s)?.az ?? '', SubnetId: s })), SecurityGroups: a.sgs })
const tgShape = (t: TgR) => ({ TargetGroupArn: t.arn, TargetGroupName: t.name, Protocol: t.protocol, Port: t.port, VpcId: t.vpc, HealthCheckProtocol: 'HTTP', HealthCheckPort: 'traffic-port', HealthCheckEnabled: true, HealthCheckIntervalSeconds: t.interval, HealthCheckTimeoutSeconds: 5, HealthyThresholdCount: t.healthyThreshold, UnhealthyThresholdCount: t.unhealthyThreshold, HealthCheckPath: t.healthPath, Matcher: { HttpCode: '200' }, TargetType: 'instance' })
const rdsShape = (c: CmdCtx, r: RdsR) => ({
  DBInstanceIdentifier: r.id, DBInstanceClass: r.cls, Engine: r.engine, DBInstanceStatus: rdsState(c.w, r), MasterUsername: r.user,
  ...(rdsState(c.w, r) === 'available' ? { Endpoint: { Address: r.endpoint, Port: r.port, HostedZoneId: 'Z2VFMSZA74J7XZ' } } : {}),
  MultiAZ: r.multiAz, StorageEncrypted: r.encrypted, VpcSecurityGroups: r.sgs.map((g) => ({ VpcSecurityGroupId: g, Status: 'active' })), DBSubnetGroup: { DBSubnetGroupName: r.subnetGroup, SubnetGroupStatus: 'Complete' }, DbInstancePort: r.port,
})

function filterBy<T>(c: CmdCtx, a: Args, list: T[], get: (x: T, name: string) => string | string[] | undefined): T[] {
  let out = list
  for (const f of a.opt.filters ?? []) {
    const name = /Name=([^,\s]+)/.exec(f)?.[1] ?? '', vals = (/Values=(.+)$/.exec(f)?.[1] ?? '').split(',')
    out = out.filter((x) => { const v = get(x, name); const arr = Array.isArray(v) ? v : v === undefined ? [] : [v]; return arr.some((y) => vals.includes(y)) })
  }
  void c
  return out
}

// ---------- ec2 ----------

function ec2(c: CmdCtx, op: string, a: Args): number {
  const w = c.w, s = cl(w)
  switch (op) {
    case 'create-vpc': {
      const cidr = one(a, 'cidr-block'); if (!cidr) return missing(c, 'cidr-block')
      const p = parseCidr(cidr)
      if (!p || p.bits < 16 || p.bits > 28) return fail(c, 'InvalidVpcRange', 'CreateVpc', `The CIDR '${cidr}' is invalid.`)
      if (s.vpcs.some((v) => cidrOverlap(parseCidr(v.cidr)!, p) && false)) return 1
      const v = { id: rid(w, 'vpc'), cidr, dnsHostnames: false, dnsSupport: true, tags: tagsOf(a) }
      s.vpcs.push(v)
      s.rtbs.push({ id: rid(w, 'rtb'), vpc: v.id, routes: [{ dest: cidr, target: 'local' }], subnets: [], main: true, tags: [] })
      s.sgs.push({ id: rid(w, 'sg'), name: 'default', desc: 'default VPC security group', vpc: v.id, ingress: [], egress: [{ proto: '-1', from: 0, to: 0, cidr: '0.0.0.0/0' }], tags: [] })
      const dflt = s.sgs[s.sgs.length - 1]; dflt.ingress.push({ proto: '-1', from: 0, to: 0, sg: dflt.id })
      emit(c, a, { Vpc: { ...vpcShape(v), State: 'pending' } }); return 0
    }
    case 'describe-vpcs': {
      let list = s.vpcs
      const ids = a.opt['vpc-ids']; if (ids) { const bad = ids.find((x) => !s.vpcs.some((v) => v.id === x)); if (bad) return fail(c, 'InvalidVpcID.NotFound', 'DescribeVpcs', `The vpc ID '${bad}' does not exist`); list = list.filter((v) => ids.includes(v.id)) }
      list = filterBy(c, a, list, (v, n) => (n === 'tag:Name' ? nameOf(v.tags) : n === 'cidr' ? v.cidr : n === 'vpc-id' ? v.id : undefined))
      emit(c, a, { Vpcs: list.map(vpcShape) }); return 0
    }
    case 'modify-vpc-attribute': {
      const v = findVpc(w, one(a, 'vpc-id') ?? ''); if (!v) return fail(c, 'InvalidVpcID.NotFound', 'ModifyVpcAttribute', `The vpc ID '${one(a, 'vpc-id') ?? ''}' does not exist`)
      if (a.opt['enable-dns-hostnames']) v.dnsHostnames = true
      if (a.opt['enable-dns-support']) v.dnsSupport = true
      return 0
    }
    case 'create-subnet': {
      const vid = one(a, 'vpc-id'), cidr = one(a, 'cidr-block'); if (!vid || !cidr) return missing(c, ...(!vid ? ['vpc-id'] : []), ...(!cidr ? ['cidr-block'] : []))
      const v = findVpc(w, vid); if (!v) return fail(c, 'InvalidVpcID.NotFound', 'CreateSubnet', `The vpc ID '${vid}' does not exist`)
      const p = parseCidr(cidr)
      if (!p || p.bits < 16 || p.bits > 28 || !cidrContains(parseCidr(v.cidr)!, p)) return fail(c, 'InvalidSubnet.Range', 'CreateSubnet', `The CIDR '${cidr}' is invalid.`)
      if (s.subnets.some((x) => x.vpc === vid && cidrOverlap(parseCidr(x.cidr)!, p))) return fail(c, 'InvalidSubnet.Conflict', 'CreateSubnet', `The CIDR '${cidr}' conflicts with another subnet`)
      const az = one(a, 'availability-zone') ?? AZS[0]
      if (!AZS.includes(az)) return fail(c, 'InvalidParameterValue', 'CreateSubnet', `Value (${az}) for parameter availabilityZone is invalid. Subnets can currently only be created in the following availability zones: ${AZS.join(', ')}.`)
      const sub = { id: rid(w, 'subnet'), vpc: vid, cidr, az, mapPublicIp: false, tags: tagsOf(a) }
      s.subnets.push(sub); emit(c, a, { Subnet: { ...subnetShape(c, sub), State: 'available' } }); return 0
    }
    case 'modify-subnet-attribute': {
      const sub = findSubnet(w, one(a, 'subnet-id') ?? ''); if (!sub) return fail(c, 'InvalidSubnetID.NotFound', 'ModifySubnetAttribute', `The subnet ID '${one(a, 'subnet-id') ?? ''}' does not exist`)
      if (a.opt['map-public-ip-on-launch']) sub.mapPublicIp = true
      if (a.opt['no-map-public-ip-on-launch']) sub.mapPublicIp = false
      return 0
    }
    case 'describe-subnets': {
      let list = s.subnets
      if (a.opt['subnet-ids']) list = list.filter((x) => a.opt['subnet-ids'].includes(x.id))
      list = filterBy(c, a, list, (x, n) => (n === 'vpc-id' ? x.vpc : n === 'tag:Name' ? nameOf(x.tags) : n === 'cidr-block' ? x.cidr : n === 'availability-zone' ? x.az : undefined))
      emit(c, a, { Subnets: list.map((x) => subnetShape(c, x)) }); return 0
    }
    case 'create-internet-gateway': { const g = { id: rid(w, 'igw'), vpc: null, tags: tagsOf(a) }; s.igws.push(g); emit(c, a, { InternetGateway: { InternetGatewayId: g.id, Attachments: [], ...(tagList(g.tags) ? { Tags: g.tags } : {}) } }); return 0 }
    case 'attach-internet-gateway': {
      const g = s.igws.find((x) => x.id === one(a, 'internet-gateway-id')), v = findVpc(w, one(a, 'vpc-id') ?? '')
      if (!g) return fail(c, 'InvalidInternetGatewayID.NotFound', 'AttachInternetGateway', `The internetGateway ID '${one(a, 'internet-gateway-id') ?? ''}' does not exist`)
      if (!v) return fail(c, 'InvalidVpcID.NotFound', 'AttachInternetGateway', `The vpc ID '${one(a, 'vpc-id') ?? ''}' does not exist`)
      if (v.igw) return fail(c, 'Resource.AlreadyAssociated', 'AttachInternetGateway', `resource ${v.id} already has an internet gateway attached`)
      g.vpc = v.id; v.igw = g.id; return 0
    }
    case 'allocate-address': { const id = rid(w, 'eipalloc'); const ip = `13.233.${10 + s.eips.length}.${20 + s.eips.length * 7}`; s.eips.push({ id, ip }); emit(c, a, { PublicIp: ip, AllocationId: id, Domain: 'vpc' }); return 0 }
    case 'create-nat-gateway': {
      const sub = findSubnet(w, one(a, 'subnet-id') ?? ''); if (!sub) return fail(c, 'InvalidSubnetID.NotFound', 'CreateNatGateway', `The subnet ID '${one(a, 'subnet-id') ?? ''}' does not exist`)
      const eip = s.eips.find((e) => e.id === one(a, 'allocation-id')); if (!eip) return fail(c, 'InvalidAllocationID.NotFound', 'CreateNatGateway', `The allocation ID '${one(a, 'allocation-id') ?? ''}' does not exist`)
      if (!subnetIsPublic(w, sub)) c.tip('A NAT gateway must sit in a PUBLIC subnet (one whose route table sends 0.0.0.0/0 to the internet gateway), or the private subnets behind it still have no way out.')
      const n = { id: rid(w, 'nat'), subnet: sub.id, eip: eip.id, ip: nextPrivateIp(w, sub), readyAt: w.clock + 60, tags: tagsOf(a) }
      s.nats.push(n); emit(c, a, { NatGateway: { NatGatewayId: n.id, SubnetId: sub.id, VpcId: sub.vpc, State: 'pending', NatGatewayAddresses: [{ AllocationId: eip.id, PublicIp: eip.ip, PrivateIp: n.ip }] } }); return 0
    }
    case 'create-route-table': {
      const v = findVpc(w, one(a, 'vpc-id') ?? ''); if (!v) return fail(c, 'InvalidVpcID.NotFound', 'CreateRouteTable', `The vpc ID '${one(a, 'vpc-id') ?? ''}' does not exist`)
      const r = { id: rid(w, 'rtb'), vpc: v.id, routes: [{ dest: v.cidr, target: 'local' }], subnets: [], main: false, tags: tagsOf(a) }
      s.rtbs.push(r); emit(c, a, { RouteTable: { RouteTableId: r.id, VpcId: v.id, Routes: [{ DestinationCidrBlock: v.cidr, GatewayId: 'local', State: 'active' }], Associations: [] } }); return 0
    }
    case 'create-route': {
      const r = s.rtbs.find((x) => x.id === one(a, 'route-table-id')); if (!r) return fail(c, 'InvalidRouteTableID.NotFound', 'CreateRoute', `The routeTable ID '${one(a, 'route-table-id') ?? ''}' does not exist`)
      const dest = one(a, 'destination-cidr-block'); if (!dest || !parseCidr(dest)) return missing(c, 'destination-cidr-block')
      const target = one(a, 'gateway-id') ?? one(a, 'nat-gateway-id'); if (!target) return missing(c, 'gateway-id')
      if (target.startsWith('igw-') && !s.igws.some((g) => g.id === target && g.vpc === r.vpc)) return fail(c, 'InvalidParameterValue', 'CreateRoute', `route table ${r.id} and network gateway ${target} belong to different networks`)
      if (target.startsWith('nat-') && !s.nats.some((n) => n.id === target)) return fail(c, 'InvalidNatGatewayID.NotFound', 'CreateRoute', `The natGateway ID '${target}' does not exist`)
      if (r.routes.some((x) => x.dest === dest)) return fail(c, 'RouteAlreadyExists', 'CreateRoute', `The route identified by ${dest} already exists.`)
      r.routes.push({ dest, target }); emit(c, a, { Return: true }); return 0
    }
    case 'associate-route-table': {
      const r = s.rtbs.find((x) => x.id === one(a, 'route-table-id')); const sub = findSubnet(w, one(a, 'subnet-id') ?? '')
      if (!r) return fail(c, 'InvalidRouteTableID.NotFound', 'AssociateRouteTable', `The routeTable ID '${one(a, 'route-table-id') ?? ''}' does not exist`)
      if (!sub) return fail(c, 'InvalidSubnetID.NotFound', 'AssociateRouteTable', `The subnet ID '${one(a, 'subnet-id') ?? ''}' does not exist`)
      for (const o of s.rtbs) o.subnets = o.subnets.filter((x) => x !== sub.id)
      r.subnets.push(sub.id); emit(c, a, { AssociationId: `rtbassoc-${hex(s.seq++).slice(0, 17)}`, AssociationState: { State: 'associated' } }); return 0
    }
    case 'describe-route-tables': {
      let list = s.rtbs
      if (a.opt['route-table-ids']) list = list.filter((x) => a.opt['route-table-ids'].includes(x.id))
      list = filterBy(c, a, list, (x, n) => (n === 'vpc-id' ? x.vpc : n === 'association.subnet-id' ? x.subnets : n === 'tag:Name' ? nameOf(x.tags) : undefined))
      emit(c, a, { RouteTables: list.map((r) => ({ RouteTableId: r.id, VpcId: r.vpc, Routes: r.routes.map((x) => ({ DestinationCidrBlock: x.dest, ...(x.target.startsWith('nat-') ? { NatGatewayId: x.target } : { GatewayId: x.target }), State: 'active', Origin: x.target === 'local' ? 'CreateRouteTable' : 'CreateRoute' })), Associations: [...(r.main ? [{ Main: true, RouteTableId: r.id }] : []), ...r.subnets.map((x) => ({ Main: false, SubnetId: x, RouteTableId: r.id }))], ...(tagList(r.tags) ? { Tags: r.tags } : {}) })) }); return 0
    }
    case 'create-security-group': {
      const name = one(a, 'group-name'), vid = one(a, 'vpc-id'); if (!name || !vid) return missing(c, ...(!name ? ['group-name'] : []), ...(!vid ? ['vpc-id'] : []))
      if (!findVpc(w, vid)) return fail(c, 'InvalidVpcID.NotFound', 'CreateSecurityGroup', `The vpc ID '${vid}' does not exist`)
      if (s.sgs.some((x) => x.vpc === vid && x.name === name)) return fail(c, 'InvalidGroup.Duplicate', 'CreateSecurityGroup', `The security group '${name}' already exists for VPC '${vid}'`)
      const g: SgR = { id: rid(w, 'sg'), name, desc: one(a, 'description') ?? name, vpc: vid, ingress: [], egress: [{ proto: '-1', from: 0, to: 0, cidr: '0.0.0.0/0' }], tags: tagsOf(a) }
      s.sgs.push(g); emit(c, a, { GroupId: g.id }); return 0
    }
    case 'authorize-security-group-ingress': case 'revoke-security-group-ingress': {
      const rev = op.startsWith('revoke'), opName = rev ? 'RevokeSecurityGroupIngress' : 'AuthorizeSecurityGroupIngress'
      const g = findSg(w, one(a, 'group-id') ?? one(a, 'group-name') ?? ''); if (!g) return fail(c, 'InvalidGroup.NotFound', opName, `The security group '${one(a, 'group-id') ?? ''}' does not exist`)
      const proto = (one(a, 'protocol') ?? 'tcp') as SgRule['proto']
      const port = one(a, 'port'); const [from, to] = port ? (port.includes('-') ? port.split('-').map(Number) : [Number(port), Number(port)]) : [0, 65535]
      const cidr = one(a, 'cidr'), src = one(a, 'source-group')
      if (!cidr && !src) return missing(c, 'cidr')
      if (src && !s.sgs.some((x) => x.id === src)) return fail(c, 'InvalidGroup.NotFound', opName, `The security group '${src}' does not exist`)
      if (cidr && !parseCidr(cidr)) return fail(c, 'InvalidParameterValue', opName, `Invalid CIDR address: ${cidr}`)
      const same = (r: SgRule) => r.proto === proto && r.from === from && r.to === to && r.cidr === cidr && r.sg === src
      if (rev) { if (!g.ingress.some(same)) return fail(c, 'InvalidPermission.NotFound', opName, 'The specified rule does not exist in this security group.'); g.ingress = g.ingress.filter((r) => !same(r)) }
      else { if (g.ingress.some(same)) return fail(c, 'InvalidPermission.Duplicate', opName, `the specified rule "peer: ${cidr ?? src}, ${proto.toUpperCase()}, from port: ${from}, to port: ${to}, ALLOW" already exists`); g.ingress.push({ proto, from, to, ...(cidr ? { cidr } : {}), ...(src ? { sg: src } : {}) }) }
      emit(c, a, { Return: true }); return 0
    }
    case 'describe-security-groups': {
      let list = s.sgs
      if (a.opt['group-ids']) list = list.filter((x) => a.opt['group-ids'].includes(x.id))
      if (a.opt['group-names']) list = list.filter((x) => a.opt['group-names'].includes(x.name))
      list = filterBy(c, a, list, (x, n) => (n === 'vpc-id' ? x.vpc : n === 'group-name' ? x.name : n === 'group-id' ? x.id : n === 'tag:Name' ? nameOf(x.tags) : undefined))
      emit(c, a, { SecurityGroups: list.map(sgShape) }); return 0
    }
    case 'run-instances': {
      const subnet = one(a, 'subnet-id'); if (!subnet) return missing(c, 'subnet-id')
      const sub = findSubnet(w, subnet); if (!sub) return fail(c, 'InvalidSubnetID.NotFound', 'RunInstances', `The subnet ID '${subnet}' does not exist`)
      const sgs = a.opt['security-group-ids'] ?? [s.sgs.find((x) => x.vpc === sub.vpc && x.name === 'default')!.id]
      for (const g of sgs) { const sg = s.sgs.find((x) => x.id === g); if (!sg) return fail(c, 'InvalidGroup.NotFound', 'RunInstances', `The security group '${g}' does not exist`); if (sg.vpc !== sub.vpc) return fail(c, 'InvalidParameter', 'RunInstances', `Security group ${g} and subnet ${subnet} belong to different networks.`) }
      let ud = one(a, 'user-data') ?? ''
      if (ud.startsWith('file://')) { const f = c.fs[c.abs(ud.slice(7))]; if (!f) { c.err(`Error parsing parameter '--user-data': Unable to load paramfile ${ud}: [Errno 2] No such file or directory`); return 252 } ud = f.content ?? '' }
      const count = Number(one(a, 'count') ?? 1), out: unknown[] = []
      for (let k = 0; k < count; k++) {
        const pub = sub.mapPublicIp || !!a.opt['associate-public-ip-address']
        const inst: InstR = { id: rid(w, 'i'), subnet, vpc: sub.vpc, sgs, type: one(a, 'instance-type') ?? 't3.small', image: one(a, 'image-id') ?? 'ami-0f5ee92e2d63afc18', privateIp: nextPrivateIp(w, sub), ...(pub ? { publicIp: `13.234.${30 + s.instances.length}.${40 + s.instances.length * 3}` } : {}), state: 'pending', readyAt: w.clock + 10, launched: w.clock, userData: ud, tags: tagsOf(a), actuator: false, leak: false, props: defaultProps(appConfig({ userData: ud } as InstR).db), version: 'v1.0', loaded: false }
        s.instances.push(inst); out.push({ ...instShape(c, inst), State: { Code: 0, Name: 'pending' } })
      }
      emit(c, a, { Instances: out }); return 0
    }
    case 'describe-instances': {
      let list = s.instances
      if (a.opt['instance-ids']) { const bad = a.opt['instance-ids'].find((x) => !s.instances.some((i) => i.id === x)); if (bad) return fail(c, 'InvalidInstanceID.NotFound', 'DescribeInstances', `The instance ID '${bad}' does not exist`); list = list.filter((i) => a.opt['instance-ids'].includes(i.id)) }
      list = filterBy(c, a, list, (i, n) => (n === 'instance-state-name' ? instanceState(w, i) : n === 'subnet-id' ? i.subnet : n === 'vpc-id' ? i.vpc : n === 'tag:Name' ? nameOf(i.tags) : undefined))
      emit(c, a, { Reservations: list.map((i) => ({ ReservationId: `r-${hex(s.seq).slice(0, 17)}`, OwnerId: ACCOUNT, Instances: [instShape(c, i)] })) }); return 0
    }
    case 'terminate-instances': case 'stop-instances': {
      const term = op === 'terminate-instances'
      const out: unknown[] = []
      for (const id of a.opt['instance-ids'] ?? []) {
        const i = findInstance(w, id); if (!i) return fail(c, 'InvalidInstanceID.NotFound', term ? 'TerminateInstances' : 'StopInstances', `The instance ID '${id}' does not exist`)
        const prev = instanceState(w, i); i.state = term ? 'terminated' : 'stopped'
        out.push({ InstanceId: id, CurrentState: { Name: i.state }, PreviousState: { Name: prev } })
      }
      emit(c, a, term ? { TerminatingInstances: out } : { StoppingInstances: out }); return 0
    }
    case 'wait': {
      const [what] = a.pos
      const until = (ok: () => boolean) => { for (let k = 0; k < 600 && !ok(); k++) w.clock += 1; return ok() }
      if (what === 'instance-running') { const ids = a.opt['instance-ids'] ?? []; until(() => ids.every((id) => { const i = findInstance(w, id); return !i || instanceState(w, i) === 'running' })); return 0 }
      if (what === 'nat-gateway-available') { const ids = a.opt['nat-gateway-ids'] ?? []; until(() => ids.every((id) => { const n = s.nats.find((x) => x.id === id); return !n || natState(w, n) === 'available' })); return 0 }
      c.err(`aws: error: argument operation: Invalid choice, valid choices are: instance-running | nat-gateway-available`); return 252
    }
    default:
      c.err('usage: aws [options] <command> <subcommand> [<subcommand> ...] [parameters]'); c.err(`aws: error: argument operation: Invalid choice, valid choices are: create-vpc | describe-vpcs | create-subnet | describe-subnets | create-internet-gateway | attach-internet-gateway | allocate-address | create-nat-gateway | create-route-table | create-route | associate-route-table | describe-route-tables | create-security-group | authorize-security-group-ingress | describe-security-groups | run-instances | describe-instances | terminate-instances | wait`); return 252
  }
}

// ---------- elbv2 ----------

function elbv2(c: CmdCtx, op: string, a: Args): number {
  const w = c.w, s = cl(w)
  const parseTargets = () => (a.opt.targets ?? []).map((t) => /Id=([^,\s]+)/.exec(t)?.[1] ?? '').filter(Boolean)
  switch (op) {
    case 'create-load-balancer': {
      const name = one(a, 'name'), subnets = a.opt.subnets ?? []; if (!name) return missing(c, 'name')
      const subs = subnets.map((x) => findSubnet(w, x))
      const bad = subnets.find((x, i) => !subs[i]); if (bad) return fail(c, 'SubnetNotFound', 'CreateLoadBalancer', `The subnet ID '${bad}' does not exist`)
      if (new Set(subs.map((x) => x!.az)).size < 2) return fail(c, 'ValidationError', 'CreateLoadBalancer', 'At least two subnets in two different Availability Zones must be specified')
      const vpc = subs[0]!.vpc
      if (!findVpc(w, vpc)?.igw) return fail(c, 'InvalidSubnet', 'CreateLoadBalancer', `VPC ${vpc} has no internet gateway`)
      const sgs = a.opt['security-groups'] ?? [s.sgs.find((x) => x.vpc === vpc && x.name === 'default')!.id]
      const alb: AlbR = { arn: `arn:aws:elasticloadbalancing:${REGION}:${ACCOUNT}:loadbalancer/app/${name}/${hex(s.seq++).slice(0, 16)}`, name, dns: `${name}-${100000000 + s.seq * 13}.${REGION}.elb.amazonaws.com`, subnets, sgs, vpc, listeners: [], readyAt: w.clock + 30 }
      s.albs.push(alb); emit(c, a, { LoadBalancers: [{ ...albShape(c, alb), State: { Code: 'provisioning' } }] }); return 0
    }
    case 'describe-load-balancers': emit(c, a, { LoadBalancers: s.albs.filter((x) => !a.opt.names || a.opt.names.includes(x.name)).map((x) => albShape(c, x)) }); return 0
    case 'create-target-group': {
      const name = one(a, 'name'), vpc = one(a, 'vpc-id'); if (!name || !vpc) return missing(c, ...(!name ? ['name'] : []), ...(!vpc ? ['vpc-id'] : []))
      if (!findVpc(w, vpc)) return fail(c, 'ValidationError', 'CreateTargetGroup', `The vpc ID '${vpc}' does not exist`)
      const tg: TgR = { arn: `arn:aws:elasticloadbalancing:${REGION}:${ACCOUNT}:targetgroup/${name}/${hex(s.seq++).slice(0, 16)}`, name, vpc, port: Number(one(a, 'port') ?? 80), protocol: one(a, 'protocol') ?? 'HTTP', healthPath: one(a, 'health-check-path') ?? '/', interval: Number(one(a, 'health-check-interval-seconds') ?? 30), healthyThreshold: Number(one(a, 'healthy-threshold-count') ?? 5), unhealthyThreshold: Number(one(a, 'unhealthy-threshold-count') ?? 2), targets: [] }
      s.tgs.push(tg); emit(c, a, { TargetGroups: [tgShape(tg)] }); return 0
    }
    case 'modify-target-group': {
      const tg = s.tgs.find((x) => x.arn === one(a, 'target-group-arn')); if (!tg) return fail(c, 'TargetGroupNotFound', 'ModifyTargetGroup', 'One or more target groups not found')
      if (one(a, 'health-check-path')) tg.healthPath = one(a, 'health-check-path')!
      if (one(a, 'health-check-interval-seconds')) tg.interval = Number(one(a, 'health-check-interval-seconds'))
      if (one(a, 'healthy-threshold-count')) tg.healthyThreshold = Number(one(a, 'healthy-threshold-count'))
      if (one(a, 'unhealthy-threshold-count')) tg.unhealthyThreshold = Number(one(a, 'unhealthy-threshold-count'))
      emit(c, a, { TargetGroups: [tgShape(tg)] }); return 0
    }
    case 'describe-target-groups': emit(c, a, { TargetGroups: s.tgs.filter((x) => !a.opt['target-group-arns'] || a.opt['target-group-arns'].includes(x.arn)).map(tgShape) }); return 0
    case 'register-targets': case 'deregister-targets': {
      const tg = s.tgs.find((x) => x.arn === one(a, 'target-group-arn')); if (!tg) return fail(c, 'TargetGroupNotFound', 'RegisterTargets', 'One or more target groups not found')
      for (const id of parseTargets()) {
        if (op === 'register-targets') { if (!findInstance(w, id)) return fail(c, 'InvalidTarget', 'RegisterTargets', `The following targets are not in a running state and cannot be registered: '${id}'`); if (!tg.targets.some((t) => t.id === id)) tg.targets.push({ id, since: w.clock }) }
        else tg.targets = tg.targets.filter((t) => t.id !== id)
      }
      return 0
    }
    case 'create-listener': {
      const alb = s.albs.find((x) => x.arn === one(a, 'load-balancer-arn')); if (!alb) return fail(c, 'LoadBalancerNotFound', 'CreateListener', 'One or more load balancers not found')
      const tgArn = /TargetGroupArn=([^,\s]+)/.exec((a.opt['default-actions'] ?? []).join(' '))?.[1] ?? ''
      if (!s.tgs.some((x) => x.arn === tgArn)) return fail(c, 'TargetGroupNotFound', 'CreateListener', 'One or more target groups not found')
      const port = Number(one(a, 'port') ?? 80)
      if (alb.listeners.some((l) => l.port === port)) return fail(c, 'DuplicateListener', 'CreateListener', `A listener already exists on this port for this load balancer '${alb.arn}'`)
      const l = { arn: `${alb.arn.replace(':loadbalancer/', ':listener/')}/${hex(s.seq++).slice(0, 16)}`, port, protocol: one(a, 'protocol') ?? 'HTTP', tg: tgArn }
      alb.listeners.push(l); emit(c, a, { Listeners: [{ ListenerArn: l.arn, LoadBalancerArn: alb.arn, Port: port, Protocol: l.protocol, DefaultActions: [{ Type: 'forward', TargetGroupArn: tgArn }] }] }); return 0
    }
    case 'describe-target-health': {
      const tg = s.tgs.find((x) => x.arn === one(a, 'target-group-arn')); if (!tg) return fail(c, 'TargetGroupNotFound', 'DescribeTargetHealth', 'One or more target groups not found')
      emit(c, a, { TargetHealthDescriptions: tg.targets.map((t) => { const h = targetHealth(w, tg, t.id); return { Target: { Id: t.id, Port: tg.port }, HealthCheckPort: String(tg.port), TargetHealth: { State: h.state, ...(h.reason ? { Reason: h.reason } : {}), ...(h.desc ? { Description: h.desc } : {}) } } }) }); return 0
    }
    case 'wait': {
      const alb = s.albs.find((x) => x.arn === (a.opt['load-balancer-arns']?.[0] ?? '')); if (alb) while (w.clock < alb.readyAt) w.clock += 1
      return 0
    }
    default: c.err(`aws: error: argument operation: Invalid choice for elbv2: ${op}`); return 252
  }
}

// ---------- rds ----------

function rds(c: CmdCtx, op: string, a: Args): number {
  const w = c.w, s = cl(w)
  switch (op) {
    case 'create-db-subnet-group': {
      const name = one(a, 'db-subnet-group-name'), ids = a.opt['subnet-ids'] ?? []; if (!name) return missing(c, 'db-subnet-group-name')
      const subs = ids.map((x) => findSubnet(w, x)); const bad = ids.find((_x, i) => !subs[i]); if (bad) return fail(c, 'InvalidSubnet', 'CreateDBSubnetGroup', `The subnet ID '${bad}' is invalid`)
      if (new Set(subs.map((x) => x!.az)).size < 2) return fail(c, 'DBSubnetGroupDoesNotCoverEnoughAZs', 'CreateDBSubnetGroup', 'The DB subnet group doesn\'t meet Availability Zone (AZ) coverage requirement. Current AZ coverage: ' + (subs[0]?.az ?? '') + '. Add subnets to cover at least 2 AZs.')
      s.dbSubnetGroups.push({ name, subnets: ids, vpc: subs[0]!.vpc })
      emit(c, a, { DBSubnetGroup: { DBSubnetGroupName: name, VpcId: subs[0]!.vpc, SubnetGroupStatus: 'Complete', Subnets: subs.map((x) => ({ SubnetIdentifier: x!.id, SubnetAvailabilityZone: { Name: x!.az }, SubnetStatus: 'Active' })) } }); return 0
    }
    case 'create-db-instance': {
      const id = one(a, 'db-instance-identifier'); if (!id) return missing(c, 'db-instance-identifier')
      if (s.rds.some((r) => r.id === id)) return fail(c, 'DBInstanceAlreadyExists', 'CreateDBInstance', 'DB instance already exists')
      const sg = one(a, 'db-subnet-group-name') ?? ''
      const grp = s.dbSubnetGroups.find((g) => g.name === sg); if (!grp) return fail(c, 'DBSubnetGroupNotFoundFault', 'CreateDBInstance', `DB subnet group '${sg}' does not exist.`)
      const sgs = a.opt['vpc-security-group-ids'] ?? [s.sgs.find((x) => x.vpc === grp.vpc && x.name === 'default')!.id]
      const first = findSubnet(w, grp.subnets[0])!
      const cls = one(a, 'db-instance-class') ?? 'db.t3.medium'
      const r: RdsR = { id, cls, engine: one(a, 'engine') ?? 'postgres', multiAz: !!a.opt['multi-az'], encrypted: !!a.opt['storage-encrypted'], sgs, subnetGroup: sg, endpoint: `${id}.${hex(s.seq++).slice(0, 12)}.${REGION}.rds.amazonaws.com`, ip: nextPrivateIp(w, first), readyAt: w.clock + 300, maxConnections: /micro/.test(cls) ? 66 : /small/.test(cls) ? 150 : 100, port: 5432, user: one(a, 'master-username') ?? 'postgres' }
      s.rds.push(r); emit(c, a, { DBInstance: { ...rdsShape(c, r), DBInstanceStatus: 'creating' } }); return 0
    }
    case 'describe-db-instances': {
      const id = one(a, 'db-instance-identifier')
      if (id && !s.rds.some((r) => r.id === id)) return fail(c, 'DBInstanceNotFound', 'DescribeDBInstances', `DBInstance ${id} not found.`)
      emit(c, a, { DBInstances: s.rds.filter((r) => !id || r.id === id).map((r) => rdsShape(c, r)) }); return 0
    }
    case 'wait': { const r = s.rds.find((x) => x.id === one(a, 'db-instance-identifier')); if (r) while (w.clock < r.readyAt) w.clock += 1; return 0 }
    default: c.err(`aws: error: argument operation: Invalid choice for rds: ${op}`); return 252
  }
}

// ---------- s3 ----------

function s3(c: CmdCtx, op: string, a: Args, api: boolean): number {
  const w = c.w, s = cl(w)
  const bucketOf = (u: string) => u.replace(/^s3:\/\//, '').split('/')[0]
  const keyOf = (u: string) => u.replace(/^s3:\/\//, '').split('/').slice(1).join('/')
  if (!api) {
    if (op === 'mb') { const b = bucketOf(a.pos[0] ?? ''); if (!b) return missing(c, 'bucket'); if (s.buckets.some((x) => x.name === b)) { c.err(`make_bucket failed: s3://${b} An error occurred (BucketAlreadyOwnedByYou) when calling the CreateBucket operation: Your previous request to create the named bucket succeeded and you already own it.`); return 1 } s.buckets.push({ name: b, created: w.clock, policy: null, encrypted: true, objects: {} }); c.out(`make_bucket: ${b}`); return 0 }
    if (op === 'ls') {
      if (!a.pos[0]) { s.buckets.forEach((b) => c.out(`${iso(b.created).slice(0, 19).replace('T', ' ')} ${b.name}`)); return 0 }
      const b = s.buckets.find((x) => x.name === bucketOf(a.pos[0])); if (!b) { c.err('An error occurred (NoSuchBucket) when calling the ListObjectsV2 operation: The specified bucket does not exist'); return 254 }
      Object.entries(b.objects).forEach(([k, sz]) => c.out(`${iso(w.clock).slice(0, 19).replace('T', ' ')} ${String(sz).padStart(10)} ${k}`)); return 0
    }
    if (op === 'cp') {
      const [src, dst] = a.pos
      if (dst?.startsWith('s3://')) {
        const b = s.buckets.find((x) => x.name === bucketOf(dst)); if (!b) { c.err(`upload failed: ${src} to ${dst} An error occurred (NoSuchBucket) when calling the PutObject operation: The specified bucket does not exist`); return 1 }
        const f = c.fs[c.abs(src)]; if (!f) { c.err(`The user-provided path ${src} does not exist.`); return 1 }
        b.objects[keyOf(dst) || src.split('/').pop()!] = f.size; c.out(`upload: ${src} to ${dst}`); return 0
      }
      c.err('This simulator uploads to S3 (aws s3 cp FILE s3://bucket/key); downloads come with a presigned URL.'); return 1
    }
    if (op === 'presign') {
      const u = a.pos[0] ?? ''; const b = s.buckets.find((x) => x.name === bucketOf(u))
      if (!b) { c.err('An error occurred (NoSuchBucket) when calling the PresignedUrl operation: The specified bucket does not exist'); return 254 }
      const exp = Number(one(a, 'expires-in') ?? 3600)
      c.out(`https://${b.name}.s3.${REGION}.amazonaws.com/${keyOf(u)}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAEXAMPLE%2F20261124%2F${REGION}%2Fs3%2Faws4_request&X-Amz-Date=20261124T090000Z&X-Amz-Expires=${exp}&X-Amz-SignedHeaders=host&X-Amz-Signature=${hex(w.clock + exp).slice(0, 64)}`); return 0
    }
    if (op === 'rm') { const b = s.buckets.find((x) => x.name === bucketOf(a.pos[0] ?? '')); if (b) { delete b.objects[keyOf(a.pos[0])]; c.out(`delete: ${a.pos[0]}`) } return 0 }
    c.err(`aws: error: argument operation: Invalid choice for s3: ${op}`); return 252
  }
  const b = s.buckets.find((x) => x.name === one(a, 'bucket'))
  if (!b) return fail(c, 'NoSuchBucket', op === 'put-bucket-policy' ? 'PutBucketPolicy' : 'S3 operation', 'The specified bucket does not exist')
  if (op === 'put-bucket-policy') {
    let pol = one(a, 'policy') ?? ''
    if (pol.startsWith('file://')) { const f = c.fs[c.abs(pol.slice(7))]; if (!f) { c.err(`Error parsing parameter '--policy': Unable to load paramfile ${pol}`); return 252 } pol = f.content ?? '' }
    try { JSON.parse(pol) } catch { return fail(c, 'MalformedPolicy', 'PutBucketPolicy', 'This policy contains invalid Json') }
    b.policy = pol; return 0
  }
  if (op === 'head-object') {
    const key = one(a, 'key') ?? ''
    if (!(key in b.objects)) return fail(c, 'NotFound', 'HeadObject', 'Not Found')
    emit(c, a, { ContentLength: b.objects[key], ETag: `"${hex(b.objects[key]).slice(0, 32)}"`, ServerSideEncryption: b.encrypted ? 'aws:kms' : 'AES256', ContentType: 'binary/octet-stream' }); return 0
  }
  if (op === 'get-bucket-policy') { if (!b.policy) return fail(c, 'NoSuchBucketPolicy', 'GetBucketPolicy', 'The bucket policy does not exist'); emit(c, a, { Policy: b.policy }); return 0 }
  if (op === 'put-bucket-encryption') { b.encrypted = true; return 0 }
  if (op === 'get-bucket-encryption') { emit(c, a, { ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: b.encrypted ? 'aws:kms' : 'AES256' } }] } }); return 0 }
  c.err(`aws: error: argument operation: Invalid choice for s3api: ${op}`); return 252
}

// ---------- inside an instance (aws ssm start-session) ----------

/** One command as the instance itself would run it: this is where timeouts and refusals are felt, and where the shop's pool, logs and properties live. */
function inInstance(c: CmdCtx, inst: InstR, line0: string): number {
  const w = c.w, s = cl(w)
  const line = line0.trim().replace(/^sudo\s+/, '')
  if (/\s&&\s/.test(line)) { let code = 0; for (const part of line.split(/\s+&&\s+/)) { code = inInstance(c, inst, part); if (code !== 0) break } return code }
  const words = line.match(/"[^"]*"|'[^']*'|\S+/g)?.map((x) => x.replace(/^["']|["']$/g, '')) ?? []
  const cmd = words[0]
  const args = words.slice(1).filter((x) => !x.startsWith('-') || /^-\d/.test(x))
  const pool = Number(propOf(inst, 'maximum-pool-size') ?? 10), minIdle = Number(propOf(inst, 'minimum-idle') ?? 3)
  const db = dbReachable(w, inst)
  const leaking = inst.leak && inst.loaded
  const ts = () => new Date(w.clock * 1000).toISOString().replace('T', ' ').slice(0, 19)
  const metric = (name: string, value: number) => { c.out(JSON.stringify({ name, description: null, baseUnit: 'connections', measurements: [{ statistic: 'VALUE', value }], availableTags: [{ tag: 'pool', values: ['HikariPool-1'] }] })); return 0 }
  switch (cmd) {
    case 'hostname': c.out(`ip-${inst.privateIp.replace(/\./g, '-')}`); return 0
    case 'nc': {
      const [host, portS] = args; const port = Number(portS)
      if (!host || !port) { c.err('usage: nc [-zv] host port'); return 1 }
      const r = reachFromInstance(w, inst, host, port)
      if (r.result === 'dns') { c.err(`nc: getaddrinfo for host "${host}" port ${port}: Name or service not known`); return 1 }
      if (r.result === 'ok') { c.out(`Connection to ${host} (${r.ip}) ${port} port [tcp/${port === 5432 ? 'postgresql' : port === 8080 ? 'http-alt' : port === 443 ? 'https' : 'http'}] succeeded!`); return 0 }
      if (r.result === 'refused') { c.err(`nc: connect to ${host} (${r.ip}) port ${port} (tcp) failed: Connection refused`); return 1 }
      c.err(`nc: connect to ${host} (${r.ip}) port ${port} (tcp) timed out: Operation now in progress`); return 1
    }
    case 'dig': {
      const host = args.find((x) => !x.startsWith('+')) ?? ''
      const t = resolveName(w, host)
      if (!t || (t.kind === 'internet' && ipToInt(host) === null && !/\./.test(host))) return 0   // an empty answer
      c.out(t.ip); return 0
    }
    case 'cat': {
      if (args[0] === '/etc/hostname') { c.out(`ip-${inst.privateIp.replace(/\./g, '-')}`); return 0 }
      if (args[0] === '/opt/shop/application.properties') { inst.props.replace(/\n$/, '').split('\n').forEach((l) => c.out(l)); return 0 }
      c.err(`cat: ${args[0] ?? ''}: No such file or directory`); return 1
    }
    case 'grep': {
      const [pat, file] = args
      if (file !== '/opt/shop/application.properties') { c.err(`grep: ${file ?? ''}: No such file or directory`); return 2 }
      const hits = inst.props.split('\n').filter((l) => l.includes(pat ?? ''))
      hits.forEach((l) => c.out(l)); return hits.length ? 0 : 1
    }
    case 'sed': {
      const expr = words.find((x) => /^s\/.*\/.*\//.test(x)), file = words[words.length - 1]
      if (!expr || file !== '/opt/shop/application.properties') { c.err('sed: only s/old/new/ on /opt/shop/application.properties is supported here'); return 1 }
      const [, from, to] = expr.split('/')
      inst.props = inst.props.split('\n').map((l) => l.replace(from, to)).join('\n'); return 0
    }
    case 'systemctl': {
      if (args[0] === 'is-active') { c.out(instanceState(w, inst) === 'running' ? 'active' : 'inactive'); return 0 }
      if (args[0] === 'restart' || args[0] === 'start') { inst.loaded = false; return 0 }
      c.err('systemctl: only restart, start and is-active on the shop service are simulated here'); return 1
    }
    case 'shop-update': {
      const v = args[0]
      if (v !== 'v1.1' && v !== 'v1.2') { c.err(`shop-update: no build named ${v ?? ''} in the registry (try v1.1 or v1.2)`); return 1 }
      c.out(`Pulling shop:${v} ... done`)
      inst.version = v; inst.leak = false; if (v === 'v1.2') inst.actuator = true; inst.loaded = false
      c.out('Restarting shop ... done'); return 0
    }
    case 'loadtest': case '/opt/shop/loadtest': {
      inst.loaded = true
      c.out('Running load test: 100 requests, 20 at a time ...')
      const okCount = !db.ok ? 0 : inst.leak ? pool : 100
      c.out(`status 200: ${okCount}`)
      if (okCount < 100) c.out(`status 500: ${100 - okCount}   (HikariPool-1 - Connection is not available, request timed out after ${propOf(inst, 'connection-timeout') ?? 30000}ms)`)
      return 0
    }
    case 'journalctl': {
      c.out(`-- Logs begin at ${ts()} --`)
      c.out(`${ts()} INFO  ShopApplication : Starting ShopApplication ${inst.version} with PID 1`)
      if (!db.ok) {
        c.out(`${ts()} WARN  HikariPool-1 - Exception during pool initialization.`)
        c.out(db.why === 'refused' ? `org.postgresql.util.PSQLException: Connection to ${db.host}:5432 refused.` : `org.postgresql.util.PSQLException: The connection attempt failed.\nCaused by: java.net.SocketTimeoutException: connect timed out`)
        return 0
      }
      c.out(`${ts()} INFO  HikariPool-1 - Start completed.`)
      c.out(`${ts()} INFO  TomcatWebServer : Tomcat started on port 8080 (http)`)
      if (leaking) {
        c.out(`${ts()} WARN  ProxyLeakTask : Connection leak detection triggered for org.postgresql.jdbc.PgConnection@1a2b3c on thread http-nio-8080-exec-7, stack trace follows`)
        c.out('java.lang.Exception: Apparent connection leak detected')
        c.out('\tat com.zaxxer.hikari.HikariDataSource.getConnection(HikariDataSource.java:128)')
        c.out('\tat com.shop.repo.OrderRepository.findOpenOrders(OrderRepository.java:48)')
        c.out(`${ts()} ERROR HikariPool-1 - Connection is not available, request timed out after ${propOf(inst, 'connection-timeout') ?? 30000}ms.`)
      }
      return 0
    }
    case 'curl': {
      let url = ''
      for (let k = 1; k < words.length; k++) { if (['-o', '-w', '-H', '-X', '-d', '-u'].includes(words[k])) { k++; continue } if (words[k].startsWith('-')) continue; url = words[k]; break }
      if (url && !/^https?:\/\//.test(url)) url = `http://${url}`
      const silent = words.includes('-o') && words[words.indexOf('-o') + 1] === '/dev/null'
      const wfmt = words.includes('-w') ? words[words.indexOf('-w') + 1] : ''
      const m = /^https?:\/\/([^/:]+)(?::(\d+))?(\/.*)?$/.exec(url)
      if (!m) { c.err('curl: (3) URL rejected: No host part in the URL'); return 3 }
      const path = m[3] ?? '/', port = Number(m[2] ?? (url.startsWith('https') ? 443 : 80))
      const show = (code: number, body: string) => { if (silent && /%\{http_code\}/.test(wfmt)) c.out(String(code)); else c.out(body); return code >= 500 ? 0 : 0 }
      if (m[1] === 'localhost' || m[1] === '127.0.0.1') {
        if (instanceState(w, inst) !== 'running') { c.err('curl: (7) Failed to connect to localhost port 8080 after 0 ms: Connection refused'); return 7 }
        if (path === '/actuator/health') return inst.actuator ? show(200, '{"status":"UP"}') : show(404, '{"timestamp":"2026-11-24T09:00:00.000+00:00","status":404,"error":"Not Found","path":"/actuator/health"}')
        if (path.startsWith('/actuator/metrics/hikaricp.connections')) {
          if (!inst.actuator) return show(404, '{"status":404,"error":"Not Found"}')
          const what = path.split('.').pop()
          return metric(`hikaricp.connections.${what}`, what === 'active' ? (leaking ? pool : 1) : what === 'pending' ? (leaking ? 24 : 0) : what === 'max' ? pool : what === 'min' ? minIdle : what === 'idle' ? (leaking ? 0 : minIdle) : 0)
        }
        if (path === '/api/health' || path === '/') return show(db.ok ? 200 : 503, db.ok ? '{"status":"UP"}' : '{"status":"DOWN"}')
        return show(404, '{"status":404,"error":"Not Found"}')
      }
      const r = reachFromInstance(w, inst, m[1], port)
      if (r.result === 'dns') { c.err(`curl: (6) Could not resolve host: ${m[1]}`); return 6 }
      if (r.result === 'timeout') { c.err(`curl: (28) Failed to connect to ${m[1]} port ${port} after 130000 ms: Timeout was reached`); return 28 }
      if (r.result === 'refused') { c.err(`curl: (7) Failed to connect to ${m[1]} port ${port} after 1 ms: Connection refused`); return 7 }
      const alb = s.albs.find((x) => x.dns === m[1])
      if (alb) {
        const tg = s.tgs.find((x) => x.arn === alb.listeners.find((l) => l.port === port)?.tg)
        const regs = tg?.targets ?? []
        const healthy = regs.filter((t) => targetHealth(w, tg!, t.id).state === 'healthy')
        const pick = (healthy.length ? healthy : regs)
        if (!pick.length) return show(503, '<html><head><title>503 Service Temporarily Unavailable</title></head></html>')
        const t = pick[(s.rr = (s.rr ?? 0) + 1) % pick.length]
        const ti = findInstance(w, t.id)
        if (!ti || instanceState(w, ti) !== 'running') return show(502, '<html><head><title>502 Bad Gateway</title></head><body><center><h1>502 Bad Gateway</h1></center></body></html>')
        return show(200, '{"status":"UP"}')
      }
      return show(200, '{"status":"UP"}')
    }
    case 'echo': c.out(words.slice(1).join(' ')); return 0
    default: c.err(`sh: 1: ${cmd}: not found`); return 127
  }
}

function ssm(c: CmdCtx, op: string, a: Args): number {
  const w = c.w
  if (op !== 'start-session') { c.err(`aws: error: argument operation: Invalid choice for ssm: ${op}`); return 252 }
  const id = one(a, 'target'); if (!id) return missing(c, 'target')
  const inst = findInstance(w, id); if (!inst) return fail(c, 'InvalidInstanceId', 'StartSession', `Instances [[${id}]] not in a valid state for account ${ACCOUNT}`)
  const route = routeTableOf(w, cl(w).subnets.find((x) => x.id === inst.subnet)!)?.routes.find((r) => r.dest === '0.0.0.0/0')
  const online = instanceState(w, inst) === 'running' && !!route && (!route.target.startsWith('nat-') || cl(w).nats.some((n) => n.id === route.target && natState(w, n) === 'available')) && (!route.target.startsWith('igw-') || !!inst.publicIp)
  if (!online) return fail(c, 'TargetNotConnected', 'StartSession', `${id} is not connected.`)
  const cmd = /command=(.+)$/.exec((a.opt.parameters ?? []).join(' '))?.[1]?.replace(/^["']|["']$/g, '')
  const sid = `learner-${hex(cl(w).seq++).slice(0, 17)}`
  c.out(`\nStarting session with SessionId: ${sid}`)
  if (!cmd) { c.err('An interactive shell on the instance is not simulated here. Run one command: aws ssm start-session --target ID --document-name AWS-StartInteractiveCommand --parameters command="nc -zv HOST 5432"'); return 0 }
  const code = inInstance(c, inst, cmd)
  c.out(`\nExiting session with sessionId: ${sid}.`)
  return code
}

// ---------- the command ----------

const aws: CmdFn = (c) => {
  const argv = c.argv.slice(1)
  if (!argv.length || argv[0] === 'help') { c.err('usage: aws [options] <command> <subcommand> [<subcommand> ...] [parameters]'); c.err('To see help text, you can run:'); c.err('  aws help'); return 252 }
  if (argv[0] === '--version') { c.out('aws-cli/2.17.40 Python/3.11.9 Linux/6.8.0-1015-aws exe/x86_64.ubuntu.22'); return 0 }
  const [svc, op, ...rest] = argv.filter((x) => !['--no-cli-pager', '--no-paginate'].includes(x))
  const a = parseArgs(rest)
  if (svc === 'configure') return 0
  if (svc === 'sts' && op === 'get-caller-identity') { emit(c, parseArgs(rest), { UserId: 'AIDAEXAMPLE1234567890', Account: ACCOUNT, Arn: `arn:aws:iam::${ACCOUNT}:user/learner` }); return 0 }
  if (!op) { c.err('usage: aws [options] <command> <subcommand> [<subcommand> ...] [parameters]'); c.err(`aws: error: the following arguments are required: operation`); return 252 }
  switch (svc) {
    case 'ec2': return ec2(c, op, a)
    case 'elbv2': return elbv2(c, op, a)
    case 'rds': return rds(c, op, a)
    case 's3': return s3(c, op, a, false)
    case 's3api': return s3(c, op, a, true)
    case 'ssm': return ssm(c, op, a)
    default: c.err('usage: aws [options] <command> <subcommand> [<subcommand> ...] [parameters]'); c.err(`aws: error: argument command: Invalid choice, valid choices are: ec2 | elbv2 | rds | s3 | s3api | ssm | sts | configure`); return 252
  }
}

void [cidrContainsIp, intToIp, sgAllows, appConfig]
export const AWS: Record<string, CmdFn> = { aws }

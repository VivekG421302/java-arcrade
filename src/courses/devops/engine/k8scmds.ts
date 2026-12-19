// `kubectl` (apply, get, describe, logs, delete, scale, rollout, set image, top, port-forward, patch, create secret, exec, config) and the simulator's `chaos-load`.
import { parseYamlAll, dumpYaml, type Y } from './yaml'
import { applyDoc, b64d, b64e, envOf, hashTpl, hpaUtil, k8s, runK8s, settleK8s, type K8sState, type Pod, type Workload } from './k8s'
import type { CmdCtx, CmdFn } from './shellTypes'

const age = (k: K8sState, t: number) => { const s = Math.max(0, k.t - t); return s < 120 ? `${s}s` : s < 7200 ? `${Math.floor(s / 60)}m` : s < 172800 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d` }
const table = (rows: string[][]) => { const w = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length))); return rows.map((r) => r.map((x, i) => (i === r.length - 1 ? x : x.padEnd(w[i] + 3))).join('').trimEnd()) }
const out = (c: CmdCtx, ...l: string[]) => l.forEach((x) => c.out(x))
const ALIAS: Record<string, string> = { po: 'pod', pods: 'pod', pod: 'pod', deploy: 'deployment', deployment: 'deployment', deployments: 'deployment', rs: 'replicaset', replicaset: 'replicaset', replicasets: 'replicaset', sts: 'statefulset', statefulset: 'statefulset', statefulsets: 'statefulset', svc: 'service', service: 'service', services: 'service', ing: 'ingress', ingress: 'ingress', ingresses: 'ingress', cm: 'configmap', configmap: 'configmap', configmaps: 'configmap', secret: 'secret', secrets: 'secret', hpa: 'hpa', horizontalpodautoscaler: 'hpa', pvc: 'pvc', persistentvolumeclaim: 'pvc', persistentvolumeclaims: 'pvc', node: 'node', nodes: 'node', event: 'event', events: 'event', all: 'all' }

export function podStatus(k: K8sState, p: Pod): string {
  if (p.phase === 'Terminating') return 'Terminating'
  if (!p.node) return 'Pending'
  if (p.reason === 'ErrImagePull' || p.reason === 'ImagePullBackOff') return p.reason
  if (p.backoffUntil !== undefined) return 'CrashLoopBackOff'
  if (p.startedAt === undefined) return 'ContainerCreating'
  return 'Running'
}
const podRow = (k: K8sState, p: Pod, wide: boolean) => [p.name, `${p.ready ? 1 : 0}/1`, podStatus(k, p), String(p.restarts), age(k, p.created), ...(wide ? [p.ip, p.node ?? '<none>'] : [])]
const sel = (s: string | undefined) => (s ? Object.fromEntries(s.split(',').map((x) => x.split('=') as [string, string])) : undefined)
const clusterIp = (n: string) => `10.96.${(n.length * 7) % 200}.${(n.charCodeAt(0) * 3) % 250}`
const ownerRs = (k: K8sState, d: string) => k.rs.filter((r) => r.deploy === d)

function getTable(c: CmdCtx, kind: string, name: string | undefined, wide: boolean, selector: Record<string, string> | undefined): string[] | null {
  const k = k8s(c.w)
  const tm = (rows: string[][]) => (rows.length > 1 ? table(rows) : null)
  switch (kind) {
    case 'pod': { const ps = k.pods.filter((p) => (!name || p.name === name) && (!selector || Object.entries(selector).every(([a, b]) => p.labels[a] === b))); return tm([['NAME', 'READY', 'STATUS', 'RESTARTS', 'AGE', ...(wide ? ['IP', 'NODE'] : [])], ...ps.map((p) => podRow(k, p, wide))]) }
    case 'deployment': return tm([['NAME', 'READY', 'UP-TO-DATE', 'AVAILABLE', 'AGE'], ...k.workloads.filter((x) => x.kind === 'Deployment' && (!name || x.name === name)).map((x) => {
      const pods = k.pods.filter((p) => ownerRs(k, x.name).some((r) => r.name === p.owner) && p.phase === 'Running' && p.ready)
      const nu = k.rs.find((r) => r.deploy === x.name && r.hash === x.hash)
      return [x.name, `${pods.length}/${x.replicas}`, String(nu?.replicas ?? 0), String(pods.length), age(k, x.created)]
    })])
    case 'replicaset': return tm([['NAME', 'DESIRED', 'CURRENT', 'READY', 'AGE'], ...k.rs.filter((r) => !name || r.name === name).map((r) => { const mine = k.pods.filter((p) => p.owner === r.name && p.phase !== 'Terminating'); return [r.name, String(r.replicas), String(mine.length), String(mine.filter((p) => p.ready).length), age(k, r.created)] })])
    case 'statefulset': return tm([['NAME', 'READY', 'AGE'], ...k.workloads.filter((x) => x.kind === 'StatefulSet' && (!name || x.name === name)).map((x) => [x.name, `${k.pods.filter((p) => p.owner === x.name && p.ready).length}/${x.replicas}`, age(k, x.created)])])
    case 'service': return tm([['NAME', 'TYPE', 'CLUSTER-IP', 'EXTERNAL-IP', 'PORT(S)', 'AGE'], ['kubernetes', 'ClusterIP', '10.96.0.1', '<none>', '443/TCP', '30d'], ...k.svcs.filter((s) => !name || s.name === name).map((s) => [s.name, s.type, clusterIp(s.name), '<none>', s.ports.map((p) => `${p.port}/TCP`).join(','), age(k, s.created)])].filter((r) => !name || r[0] === name))
    case 'ingress': return tm([['NAME', 'CLASS', 'HOSTS', 'ADDRESS', 'PORTS', 'AGE'], ...k.ings.filter((i) => !name || i.name === name).map((i) => [i.name, 'nginx', i.host, 'localhost', '80, 443', age(k, i.created)])])
    case 'configmap': return tm([['NAME', 'DATA', 'AGE'], ...Object.entries(k.configMaps).filter(([n]) => !name || n === name).map(([n, v]) => [n, String(Object.keys(v.data).length), age(k, v.created)])])
    case 'secret': return tm([['NAME', 'TYPE', 'DATA', 'AGE'], ...Object.entries(k.secrets).filter(([n]) => !name || n === name).map(([n, v]) => [n, 'Opaque', String(Object.keys(v.data).length), age(k, v.created)])])
    case 'hpa': return tm([['NAME', 'REFERENCE', 'TARGETS', 'MINPODS', 'MAXPODS', 'REPLICAS', 'AGE'], ...k.hpas.filter((h) => !name || h.name === name).map((h) => [h.name, `Deployment/${h.target}`, `${hpaUtil(k, h)}%/${h.cpu}%`, String(h.min), String(h.max), String(k.workloads.find((x) => x.name === h.target)?.replicas ?? 0), age(k, h.created)])])
    case 'pvc': return tm([['NAME', 'STATUS', 'VOLUME', 'CAPACITY', 'ACCESS MODES', 'STORAGECLASS', 'AGE'], ...k.pvcs.filter((p) => !name || p.name === name).map((p) => [p.name, p.phase, p.phase === 'Bound' ? `pvc-${p.name.slice(0, 8)}` : '', p.phase === 'Bound' ? p.size : '', p.phase === 'Bound' ? 'RWO' : '', p.storageClass, age(k, p.created)])])
    case 'node': return tm([['NAME', 'STATUS', 'ROLES', 'AGE', 'VERSION'], ...k.nodes.map((n, i) => [n.name, n.ready ? 'Ready' : 'NotReady', i === 0 ? 'control-plane' : '<none>', '30d', 'v1.30.0'])])
    case 'event': return tm([['LAST SEEN', 'TYPE', 'REASON', 'OBJECT', 'MESSAGE'], ...k.events.slice(-25).map((e) => [age(k, e.at), e.type, e.reason, e.obj, e.msg])])
    default: return null
  }
}

function describe(c: CmdCtx, kind: string, name: string): number {
  const k = k8s(c.w)
  const evTable = (obj: string) => { const es = k.events.filter((e) => e.obj === obj); return es.length ? ['Events:', ...table([['  Type', 'Reason', 'Age', 'Message'], ...es.map((e) => [`  ${e.type}`, e.reason, age(k, e.at), e.msg])])] : ['Events:  <none>'] }
  if (kind === 'pod') {
    const p = k.pods.find((x) => x.name === name); if (!p) { c.err(`Error from server (NotFound): pods "${name}" not found`); return 1 }
    const cn = p.tpl.container, st = podStatus(k, p)
    out(c, `Name:             ${p.name}`, 'Namespace:        default', `Node:             ${p.node ? `${p.node}/172.18.0.${p.node.endsWith('worker') ? 3 : 2}` : '<none>'}`, `Labels:           ${Object.entries(p.labels).map(([a, b]) => `${a}=${b}`).join(', ')}`, `Status:           ${p.phase === 'Running' && p.ready ? 'Running' : st === 'Running' ? 'Running' : 'Pending'}`, `IP:               ${p.node ? p.ip : ''}`, 'Containers:', `  ${cn.name}:`, `    Image:          ${cn.image}`,
      `    State:          ${st === 'Running' ? `Running\n      Started:      ${age(k, p.startedAt ?? k.t)} ago` : st === 'CrashLoopBackOff' ? 'Waiting\n      Reason:       CrashLoopBackOff' : st === 'ImagePullBackOff' || st === 'ErrImagePull' ? `Waiting\n      Reason:       ${st}` : 'Waiting\n      Reason:       ContainerCreating'}`)
    if (p.lastExit) out(c, '    Last State:     Terminated', `      Reason:       ${p.lastExit.reason}`, `      Exit Code:    ${p.lastExit.code}`)
    out(c, `    Ready:          ${p.ready}`, `    Restart Count:  ${p.restarts}`)
    if (cn.liveness) out(c, `    Liveness:       http-get http://:${cn.liveness.port}${cn.liveness.path} delay=${cn.liveness.initialDelay}s timeout=1s period=${cn.liveness.period}s #success=1 #failure=${cn.liveness.failureThreshold}`)
    if (cn.readiness) out(c, `    Readiness:      http-get http://:${cn.readiness.port}${cn.readiness.path} delay=${cn.readiness.initialDelay}s timeout=1s period=${cn.readiness.period}s #success=1 #failure=${cn.readiness.failureThreshold}`)
    if (cn.startup) out(c, `    Startup:        http-get http://:${cn.startup.port}${cn.startup.path} delay=${cn.startup.initialDelay}s timeout=1s period=${cn.startup.period}s #success=1 #failure=${cn.startup.failureThreshold}`)
    if (cn.cpuM || cn.memMi) out(c, '    Requests:', `      cpu:     ${cn.cpuM}m`, `      memory:  ${cn.memMi}Mi`)
    if (cn.envFrom.length) out(c, '    Environment Variables from:', ...cn.envFrom.map((e) => `      ${e.name}  ${e.kind === 'configMap' ? 'ConfigMap' : 'Secret'}  Optional: false`))
    out(c, ...evTable(`pod/${p.name}`)); return 0
  }
  if (kind === 'service') {
    const s = k.svcs.find((x) => x.name === name); if (!s) { c.err(`Error from server (NotFound): services "${name}" not found`); return 1 }
    const eps = k.pods.filter((p) => p.phase === 'Running' && p.ready && Object.entries(s.selector).every(([a, b]) => p.labels[a] === b))
    out(c, `Name:              ${s.name}`, 'Namespace:         default', `Selector:          ${Object.entries(s.selector).map(([a, b]) => `${a}=${b}`).join(',')}`, `Type:              ${s.type}`, `IP:                ${clusterIp(s.name)}`, `Port:              ${s.ports[0]?.port}/TCP`, `TargetPort:        ${s.ports[0]?.target}/TCP`, `Endpoints:         ${eps.length ? eps.map((p) => `${p.ip}:${s.ports[0]?.target}`).join(',') : '<none>'}`); return 0
  }
  if (kind === 'deployment') {
    const x = k.workloads.find((w2) => w2.kind === 'Deployment' && w2.name === name); if (!x) { c.err(`Error from server (NotFound): deployments.apps "${name}" not found`); return 1 }
    const pods = k.pods.filter((p) => ownerRs(k, x.name).some((r) => r.name === p.owner) && p.phase === 'Running' && p.ready).length
    const nu = k.rs.find((r) => r.deploy === x.name && r.hash === x.hash)
    out(c, `Name:                   ${x.name}`, 'Namespace:              default', `Selector:                ${Object.entries(x.selector).map(([a, b]) => `${a}=${b}`).join(',')}`, `Replicas:                ${x.replicas} desired | ${nu?.replicas ?? 0} updated | ${k.pods.filter((p) => ownerRs(k, x.name).some((r) => r.name === p.owner) && p.phase !== 'Terminating').length} total | ${pods} available`, 'StrategyType:            RollingUpdate', 'RollingUpdateStrategy:   25% max unavailable, 25% max surge', `Image:                   ${x.tpl.container.image}`, `NewReplicaSet:           ${nu?.name ?? ''}`, ...evTable(`deployment/${x.name}`)); return 0
  }
  if (kind === 'pvc') {
    const p = k.pvcs.find((x) => x.name === name); if (!p) { c.err(`Error from server (NotFound): persistentvolumeclaims "${name}" not found`); return 1 }
    out(c, `Name:          ${p.name}`, 'Namespace:     default', `StorageClass:  ${p.storageClass}`, `Status:        ${p.phase}`, ...evTable(`persistentvolumeclaim/${p.name}`)); return 0
  }
  c.err(`error: describe of ${kind} is not simulated: try pod, service, deployment or pvc`); return 1
}

function patchJson(text: string): Record<string, unknown> | null { try { const v = JSON.parse(text); return v && typeof v === 'object' ? v : null } catch { return null } }

function setTpl(k: K8sState, wl: Workload, mut: (c: Workload['tpl']['container']) => void) {
  const c = { ...wl.tpl.container }; mut(c)
  wl.tpl = { ...wl.tpl, container: c }
  wl.hash = hashTpl(wl.tpl)
  void k
}

function rolloutStatus(c: CmdCtx, name: string): number {
  const k = k8s(c.w)
  const wl = k.workloads.find((x) => x.kind === 'Deployment' && x.name === name)
  if (!wl) { c.err(`Error from server (NotFound): deployments.apps "${name}" not found`); return 1 }
  let last = ''
  const state = () => {
    const nu = k.rs.find((r) => r.deploy === name && r.hash === wl.hash)
    const mine = (r: string) => k.pods.filter((p) => p.owner === r && p.phase !== 'Terminating')
    const updated = nu ? mine(nu.name).length : 0, availNew = nu ? mine(nu.name).filter((p) => p.ready).length : 0
    const oldTotal = k.rs.filter((r) => r.deploy === name && r.hash !== wl.hash).reduce((n, r) => n + mine(r.name).length, 0)
    if (updated < wl.replicas) return `Waiting for deployment "${name}" rollout to finish: ${updated} out of ${wl.replicas} new replicas have been updated...`
    if (oldTotal > 0) return `Waiting for deployment "${name}" rollout to finish: ${oldTotal} old replicas are pending termination...`
    if (availNew < wl.replicas) return `Waiting for deployment "${name}" rollout to finish: ${availNew} of ${wl.replicas} updated replicas are available...`
    return `deployment "${name}" successfully rolled out`
  }
  settleK8s(c.w)
  for (let i = 0; i <= 240; i++) {
    const s = state()
    if (s !== last) { c.out(s); last = s }
    if (s.startsWith('deployment')) return 0
    runK8s(c.w, 1)
  }
  c.err('error: timed out waiting for the condition')
  return 1
}

const kubectl: CmdFn = (c) => {
  const w = c.w
  const [sub, ...rest] = c.argv.slice(1)
  if (!sub || sub === 'help') { out(c, 'kubectl controls the Kubernetes cluster manager.', '', 'Basic Commands: create, get, delete, apply, scale, rollout, set, logs, exec, port-forward, top, describe, patch, config'); return 0 }
  settleK8s(w)
  const k = k8s(w)
  const flags = new Set(rest.filter((a) => a.startsWith('-')))
  const flagVal = (n: string, s?: string) => { const i = rest.findIndex((a) => a === n || (s && a === s)); if (i >= 0) return rest[i + 1]; const eq = rest.find((a) => a.startsWith(`${n}=`)); return eq?.slice(n.length + 1) }
  const pos = rest.filter((a, i) => !a.startsWith('-') && !['-f', '-o', '-n', '-l', '-p', '--replicas', '--tail', '-c', '--type'].includes(rest[i - 1] ?? ''))
  switch (sub) {
    case 'version': out(c, 'Client Version: v1.30.0', 'Kustomize Version: v5.0.4-0.20230601165947-6ce0bf390ce3', 'Server Version: v1.30.0'); return 0
    case 'cluster-info': out(c, 'Kubernetes control plane is running at https://127.0.0.1:6443', 'CoreDNS is running at https://127.0.0.1:6443/api/v1/namespaces/kube-system/services/kube-dns:dns/proxy'); return 0
    case 'config': if (pos[0] === 'current-context') { c.out('kind-learning'); return 0 } if (pos[0] === 'get-contexts') { out(c, 'CURRENT   NAME            CLUSTER         AUTHINFO        NAMESPACE', '*         kind-learning   kind-learning   kind-learning   default'); return 0 } return 0
    case 'apply': case 'create': {
      if (sub === 'create' && pos[0] === 'secret') {
        const name = pos[2]; if (!name) { c.err('error: exactly one NAME is required, got 0'); return 1 }
        const data: Record<string, string> = {}
        for (const a of rest) if (a.startsWith('--from-literal=')) { const [kk, ...v] = a.slice(15).split('='); data[kk] = v.join('=') }
        if (k.secrets[name]) { c.err(`Error from server (AlreadyExists): secrets "${name}" already exists`); return 1 }
        k.secrets[name] = { data, created: k.t }; c.out(`secret/${name} created`); return 0
      }
      const f = flagVal('-f', '-f'); if (!f) { c.err('error: must specify one of -f and -k'); return 1 }
      const path = c.abs(f)
      const targets = c.fs[path]?.type === 'dir' ? Object.keys(c.fs).filter((p) => p.startsWith(`${path}/`) && /\.ya?ml$/.test(p) && !p.slice(path.length + 1).includes('/')).sort() : [path]
      if (!targets.length || !c.fs[targets[0]]) { c.err(`error: the path "${f}" does not exist`); return 1 }
      let code = 0
      for (const t of targets) {
        let docs: Y[]
        try { docs = parseYamlAll(c.fs[t].content ?? '') } catch (e) { c.err(`error: error parsing ${t.split('/').pop()}: error converting YAML to JSON: ${(e as Error).message}`); code = 1; continue }
        for (const d of docs) { const r = applyDoc(w, d); if (r.err) { c.err(r.err); code = 1 } else c.out(r.line) }
      }
      settleK8s(w)
      return code
    }
    case 'get': {
      const kind = ALIAS[(pos[0] ?? '').split('/')[0]]; if (!kind) { c.err(`error: the server doesn't have a resource type "${pos[0] ?? ''}"`); return 1 }
      const name = pos[1] ?? (pos[0].includes('/') ? pos[0].split('/')[1] : undefined)
      const o = flagVal('-o'), wide = o === 'wide', selector = sel(flagVal('-l'))
      if (kind === 'all') { for (const kk of ['pod', 'service', 'deployment', 'replicaset', 'statefulset']) { const t = getTable(c, kk, undefined, false, undefined); if (t) { out(c, ...t.map((l, i) => (i === 0 ? l : `${kk === 'pod' ? 'pod' : kk === 'service' ? 'service' : kk === 'deployment' ? 'deployment.apps' : kk === 'replicaset' ? 'replicaset.apps' : 'statefulset.apps'}/${l}`))); c.out('') } } return 0 }
      if (o === 'yaml' || o === 'json') {
        if (kind === 'secret' && name && k.secrets[name]) { dumpYaml({ apiVersion: 'v1', kind: 'Secret', metadata: { name, namespace: 'default' }, type: 'Opaque', data: Object.fromEntries(Object.entries(k.secrets[name].data).map(([a, b]) => [a, b64e(b)])) } as Y).forEach((l) => c.out(l)); return 0 }
        if (kind === 'configmap' && name && k.configMaps[name]) { dumpYaml({ apiVersion: 'v1', kind: 'ConfigMap', metadata: { name, namespace: 'default' }, data: k.configMaps[name].data } as Y).forEach((l) => c.out(l)); return 0 }
        const wl = k.workloads.find((x) => x.name === name && ALIAS[x.kind.toLowerCase()] === kind)
        if (wl) { dumpYaml(wl.raw).forEach((l) => c.out(l)); return 0 }
        c.err(`error: -o ${o} is simulated for secrets, configmaps and workloads only`); return 1
      }
      const t = getTable(c, kind, name, wide, selector)
      if (!t) { if (name) { c.err(`Error from server (NotFound): ${kind === 'pod' ? 'pods' : kind + 's'} "${name}" not found`); return 1 } c.err('No resources found in default namespace.'); return 0 }
      out(c, ...t)
      if (flags.has('-w') || flags.has('--watch')) {
        const snap = new Map(k.pods.map((p) => [p.name, `${p.ready}|${podStatus(k, p)}|${p.restarts}`]))
        let quiet = 0
        for (let i = 0; i < 150 && quiet < 25; i++) {
          let changed = false
          runK8s(w, 1, () => { for (const p of k.pods) { const sig = `${p.ready}|${podStatus(k, p)}|${p.restarts}`; if (snap.get(p.name) !== sig) { snap.set(p.name, sig); const r = podRow(k, p, wide); c.out(`${r[0]}   ${r[1]}   ${r[2]}   ${r[3]}   ${r[4]}`); changed = true } } })
          quiet = changed ? 0 : quiet + 1
        }
      }
      return 0
    }
    case 'describe': { const kind = ALIAS[pos[0] ?? '']; if (!kind || !pos[1]) { c.err('error: you must specify the type of resource to describe'); return 1 } return describe(c, kind, pos[1]) }
    case 'logs': {
      let target = pos[0]; if (!target) { c.err('error: expected \'logs [-f] [-p] (POD | TYPE/NAME) [-c CONTAINER]\''); return 1 }
      if (target.startsWith('deployment/') || target.startsWith('deploy/') || target.startsWith('statefulset/')) { const wn = target.split('/')[1]; const p = k.pods.find((x) => x.phase === 'Running' && (x.owner.startsWith(wn) || x.owner === wn)); if (!p) { c.err(`error: no pods found for ${target}`); return 1 } target = p.name }
      if (target.startsWith('pod/')) target = target.slice(4)
      const p = k.pods.find((x) => x.name === target); if (!p) { c.err(`Error from server (NotFound): pods "${target}" not found`); return 1 }
      if (p.startedAt === undefined) { c.err(`Error from server (BadRequest): container "${p.tpl.container.name}" in pod "${p.name}" is waiting to start: ${p.reason === 'ContainerCreating' ? 'ContainerCreating' : 'trying and failing to pull image'}`); return 1 }
      const lines = flags.has('-p') || flags.has('--previous') ? p.prevLogs : p.logs
      if ((flags.has('-p') || flags.has('--previous')) && !lines.length) { c.err(`Error from server (BadRequest): previous terminated container "${p.tpl.container.name}" in pod "${p.name}" not found`); return 1 }
      const tail = Number(flagVal('--tail') ?? NaN)
      ;(Number.isFinite(tail) ? lines.slice(-tail) : lines).forEach((l) => c.out(l)); return 0
    }
    case 'delete': {
      const f = flagVal('-f', '-f')
      if (f) { const docs = parseYamlAll(c.fs[c.abs(f)]?.content ?? ''); for (const d of docs) { const o = (d ?? {}) as { kind?: string; metadata?: { name?: string } }; const r = remove(c, String(o.kind ?? '').toLowerCase(), String(o.metadata?.name ?? '')); if (r) c.out(r) } return 0 }
      const kind = ALIAS[(pos[0] ?? '').split('/')[0]], name = pos[1] ?? pos[0]?.split('/')[1]
      if (!kind || !name) { c.err('error: resource(s) were provided, but no name was specified'); return 1 }
      const r = remove(c, kind, name); if (!r) { c.err(`Error from server (NotFound): ${kind}s "${name}" not found`); return 1 } c.out(r); return 0
    }
    case 'scale': {
      const kind = ALIAS[(pos[0] ?? '').split('/')[0]], name = pos[1] ?? pos[0]?.split('/')[1]
      const n = Number(flagVal('--replicas')); const wl = k.workloads.find((x) => x.name === name && ALIAS[x.kind.toLowerCase()] === kind)
      if (!wl || !Number.isFinite(n)) { c.err(`Error from server (NotFound): ${kind ?? 'deployment'}s.apps "${name ?? ''}" not found`); return 1 }
      wl.replicas = n; c.out(`${kind === 'statefulset' ? 'statefulset' : 'deployment'}.apps/${wl.name} scaled`); return 0
    }
    case 'rollout': {
      const act = pos[0], target = (pos[1] ?? '').split('/').pop() ?? ''
      const wl = k.workloads.find((x) => x.kind === 'Deployment' && x.name === target)
      if (!wl) { c.err(`Error from server (NotFound): deployments.apps "${target}" not found`); return 1 }
      if (act === 'status') return rolloutStatus(c, target)
      if (act === 'history') { out(c, `deployment.apps/${target}`, 'REVISION  CHANGE-CAUSE'); k.rs.filter((r) => r.deploy === target).sort((a, b) => a.revision - b.revision).forEach((r) => c.out(`${String(r.revision).padEnd(9)} <none>`)); return 0 }
      if (act === 'restart') { wl.tpl = { ...wl.tpl, restartedAt: k.t }; setTpl(k, wl, () => undefined); c.out(`deployment.apps/${target} restarted`); return 0 }
      if (act === 'undo') {
        const prev = k.rs.filter((r) => r.deploy === target && r.hash !== wl.hash).sort((a, b) => b.revision - a.revision)[0]
        if (!prev) { c.err(`error: no rollout history found for deployment "${target}"`); return 1 }
        wl.tpl = prev.tpl; wl.hash = prev.hash; c.out(`deployment.apps/${target} rolled back`); return 0
      }
      c.err('error: rollout: use status, history, restart or undo'); return 1
    }
    case 'set': {
      if (pos[0] !== 'image') { c.err('error: only "kubectl set image" is simulated'); return 1 }
      const wl = k.workloads.find((x) => x.name === (pos[1] ?? '').split('/').pop()); const [, img] = (pos[2] ?? '').split('=')
      if (!wl || !img) { c.err('error: expected "set image deployment/NAME CONTAINER=IMAGE"'); return 1 }
      setTpl(k, wl, (cn) => { cn.image = img }); c.out(`deployment.apps/${wl.name} image updated`); return 0
    }
    case 'patch': {
      const kind = ALIAS[pos[0] ?? ''], name = pos[1]; const body = patchJson(flagVal('-p') ?? '')
      if (!body || !name) { c.err('error: unable to parse "-p" as JSON'); return 1 }
      const data = { ...((body.stringData as Record<string, string>) ?? {}), ...Object.fromEntries(Object.entries((body.data as Record<string, string>) ?? {}).map(([a, b]) => [a, kind === 'secret' ? b64d(b) : b])) }
      if (kind === 'secret' && k.secrets[name]) { Object.assign(k.secrets[name].data, data); c.out(`secret/${name} patched`); return 0 }
      if (kind === 'configmap' && k.configMaps[name]) { Object.assign(k.configMaps[name].data, data); c.out(`configmap/${name} patched`); return 0 }
      c.err(`Error from server (NotFound): ${kind ?? 'resource'}s "${name}" not found`); return 1
    }
    case 'top': {
      const kind = ALIAS[pos[0] ?? '']
      if (kind === 'pod') { out(c, ...table([['NAME', 'CPU(cores)', 'MEMORY(bytes)'], ...k.pods.filter((p) => p.ready).map((p) => { const util = k.demand > 0 ? Math.min(100, hpaUtil(k, k.hpas[0] ?? { target: '', cpu: 70, min: 1, max: 10, name: '', raw: null, lastScale: 0, created: 0 })) : 4; return [p.name, `${Math.round((p.tpl.container.cpuM * util) / 100)}m`, `${p.tpl.container.image.startsWith('postgres') ? 52 : 380}Mi`] })])); return 0 }
      if (kind === 'node') { out(c, ...table([['NAME', 'CPU(cores)', 'CPU%', 'MEMORY(bytes)', 'MEMORY%'], ...k.nodes.map((n) => [n.name, `${Math.round(k.demand * 200) + 180}m`, `${Math.min(99, Math.round(k.demand * 20) + 18)}%`, '1210Mi', '30%'])])); return 0 }
      c.err('error: top: use pods or nodes'); return 1
    }
    case 'port-forward': {
      const target = (pos[0] ?? '').split('/')[1] ?? '', m = /^(\d+):(\d+)$/.exec(pos[1] ?? '')
      if (!m) { c.err('error: port-forward needs LOCAL:REMOTE, for example 8080:80'); return 1 }
      if (!k.svcs.some((s) => s.name === target)) { c.err(`Error from server (NotFound): services "${target}" not found`); return 1 }
      k.forwards = k.forwards.filter((f) => f.local !== Number(m[1])); k.forwards.push({ local: Number(m[1]), svc: target, port: Number(m[2]) })
      out(c, `Forwarding from 127.0.0.1:${m[1]} -> ${m[2]}`, `Forwarding from [::1]:${m[1]} -> ${m[2]}`)
      c.tip('A real port-forward holds the terminal. Here it keeps running in the background: curl localhost:' + m[1] + ' reaches the service.'); return 0
    }
    case 'exec': {
      const i = c.argv.indexOf('--'); const pod = k.pods.find((p) => p.name === pos[0]); const cmd = i >= 0 ? c.argv.slice(i + 1) : []
      if (!pod || !cmd.length) { c.err('error: usage: kubectl exec POD -- COMMAND'); return 1 }
      if (!pod.ready && pod.startedAt === undefined) { c.err(`error: unable to upgrade connection: container not found ("${pod.tpl.container.name}")`); return 1 }
      if (cmd[0] === 'env' || cmd[0] === 'printenv') { Object.entries({ HOSTNAME: pod.name, ...envOf(w, pod.tpl.container) }).forEach(([a, b]) => c.out(`${a}=${b}`)); return 0 }
      if (cmd[0] === 'hostname') { c.out(pod.name); return 0 }
      c.err(`OCI runtime exec failed: exec: "${cmd[0]}": executable file not found in $PATH`); return 126
    }
    default: c.err(`error: unknown command "${sub}" for "kubectl"`); return 1
  }
}

function remove(c: CmdCtx, kind: string, name: string): string {
  const k = k8s(c.w)
  const lower = kind.toLowerCase()
  if (lower === 'pod') { const p = k.pods.find((x) => x.name === name); if (!p) return ''; p.phase = 'Terminating'; p.terminatingAt = k.t; p.ready = false; return `pod "${name}" deleted` }
  if (lower === 'deployment' || lower === 'statefulset') { const n = k.workloads.length; k.workloads = k.workloads.filter((x) => !(x.name === name && x.kind.toLowerCase() === lower)); k.rs = k.rs.filter((r) => r.deploy !== name); for (const p of k.pods) if (p.owner === name || !k.rs.some((r) => r.name === p.owner) && p.ownerKind === 'ReplicaSet') { p.phase = 'Terminating'; p.terminatingAt = k.t; p.ready = false } return k.workloads.length < n ? `${lower === 'deployment' ? 'deployment.apps' : 'statefulset.apps'} "${name}" deleted` : '' }
  if (lower === 'service') { const n = k.svcs.length; k.svcs = k.svcs.filter((s) => s.name !== name); return k.svcs.length < n ? `service "${name}" deleted` : '' }
  if (lower === 'ingress') { const n = k.ings.length; k.ings = k.ings.filter((s) => s.name !== name); return k.ings.length < n ? `ingress.networking.k8s.io "${name}" deleted` : '' }
  if (lower === 'secret') { if (!k.secrets[name]) return ''; delete k.secrets[name]; return `secret "${name}" deleted` }
  if (lower === 'configmap') { if (!k.configMaps[name]) return ''; delete k.configMaps[name]; return `configmap "${name}" deleted` }
  if (lower === 'horizontalpodautoscaler' || lower === 'hpa') { const n = k.hpas.length; k.hpas = k.hpas.filter((s) => s.name !== name); return k.hpas.length < n ? `horizontalpodautoscaler.autoscaling "${name}" deleted` : '' }
  if (lower === 'persistentvolumeclaim' || lower === 'pvc') { const n = k.pvcs.length; k.pvcs = k.pvcs.filter((s) => s.name !== name); return k.pvcs.length < n ? `persistentvolumeclaim "${name}" deleted` : '' }
  return ''
}

const chaosLoad: CmdFn = (c) => {
  const k = k8s(c.w)
  const act = c.argv[1]
  if (act === 'start') { k.demand = Number(c.argv[2] ?? 4.5) || 4.5; out(c, `load generator started: about ${k.demand} pods worth of CPU demand`); return 0 }
  if (act === 'stop') { k.demand = 0; c.out('load generator stopped'); return 0 }
  c.err('usage: chaos-load start [PODS_OF_DEMAND] | chaos-load stop'); return 1
}

export const K8S: Record<string, CmdFn> = { kubectl, 'chaos-load': chaosLoad }

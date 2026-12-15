// CloudHub 2.0 / Runtime Manager and the `anypoint-cli-v4` commands that manage it. Pure TypeScript, no UI.
// Checked against: Anypoint CLI 4.x "CLI for Cloudhub 2.0", "Authentication", "List of Commands"; CloudHub 2.0 "Updating Apps Deployed to CloudHub 2.0" and
// "Deploying Apps to Private Spaces". What the docs do not say (output tables, error wording, how many replicas a rolling update replaces at once, the
// meaning of <specID>, what `deploy` does for an existing name or a missing --assetVersion) is ours and is listed in the lab Guide ("How faithful...").
import { norm, type Vfs } from './vfs'

export type Strategy = 'rolling' | 'recreate'
export interface CloudAsset { artifactId: string; groupId?: string; versions: { version: string; requires?: string[] }[] }
export interface CloudTarget { id: string; runtimeVersions: string[] }
export interface CloudAppDef { name: string; env: string; target: string; runtimeVersion: string; artifactId: string; assetVersion: string; replicas?: number; replicaSize?: number; updateStrategy?: Strategy; properties?: Record<string, string> }
export interface CloudDef { credentials: { clientId: string; clientSecret: string }; environments: string[]; targets: CloudTarget[]; assets: CloudAsset[]; apps?: CloudAppDef[] }

interface Step { appStatus: 'Running' | 'Not running'; replicas: string[] }
interface Config {
  hash: string; assetVersion: string; runtimeVersion: string; replicas: number; replicaSize: number; updateStrategy: Strategy; clustered: boolean
  javaVersion?: string; releaseChannel?: string; properties: Record<string, string>; status: 'Applied' | 'Update failed'; rollout: Step[]; logs: string[]; clock: number
}
interface App { name: string; env: string; target: string; artifactId: string; groupId?: string; stopped: boolean; current: string | null; configs: Config[] }
export interface CloudState { conf: Record<string, string>; apps: App[]; clock: number }

class CliError extends Error {}
const KEYS = ['client_id', 'client_secret', 'organization']
const BOOLS = ['clustered', 'disableAmLogForwarding', 'forwardSslSession', 'lastMileSecurity', 'objectStoreV2']
const DEFAULT_FLAGS = ['environment', 'client_id', 'client_secret', 'organization']
const DEPLOY_FLAGS = ['artifactId', 'assetVersion', 'deploymentTargetId', 'groupId', 'instanceType', 'name', 'replicaSize', 'runtimeVersion', 'secureProperty', 'javaVersion', 'pathRewrite', 'property', 'propertiesFile', 'publicEndpoints', 'releaseChannel', 'replicas', 'scopeLoggingConfig', 'scopeLoggingConfigFile', 'updateStrategy', ...BOOLS]
const CMDS: Record<string, string[]> = {
  'runtime-mgr:application:list': ['output'], 'runtime-mgr:application:describe': ['output'], 'runtime-mgr:application:deploy': DEPLOY_FLAGS,
  'runtime-mgr:application:modify': DEPLOY_FLAGS.filter((f) => f !== 'name' && f !== 'deploymentTargetId'), 'runtime-mgr:application:start': [], 'runtime-mgr:application:stop': [],
  'runtime-mgr:application:delete': [], 'runtime-mgr:application:logs': [], 'runtime-mgr:application:download-logs': [], conf: [],
}
const ALIAS: Record<string, string> = { 'runtime-mgr:application:download:logs': 'runtime-mgr:application:download-logs' } // the docs table prints it this way, the heading with a dash
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0).toString(16).padStart(8, '0').slice(0, 7) }
const table = (head: string[], rows: string[][]) => { const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length))); return [head, ...rows].map((r) => r.map((c, i) => c.padEnd(w[i])).join('  ').trimEnd()).join('\n') }
const vc = (n: number) => `${n} vCore${n === 1 ? '' : 's'}`

export interface CliCtx { env: Record<string, string>; fs: Vfs; cwd: string }

export class CloudHub {
  def: CloudDef; conf: Record<string, string> = {}; apps: App[] = []; clock = 0
  constructor(def?: CloudDef, state?: CloudState) {
    this.def = def ?? { credentials: { clientId: '', clientSecret: '' }, environments: ['Production'], targets: [], assets: [] }
    if (state) { this.conf = { ...state.conf }; this.apps = JSON.parse(JSON.stringify(state.apps)); this.clock = state.clock }
    else for (const a of this.def.apps ?? []) this.seed(a)
  }
  snapshot(): CloudState { return JSON.parse(JSON.stringify({ conf: this.conf, apps: this.apps, clock: this.clock })) }
  clone() { return new CloudHub(this.def, this.snapshot()) }
  get(name: string, env: string) { return this.apps.find((a) => a.name === name && a.env.toLowerCase() === env.toLowerCase()) }
  /** The status Runtime Manager shows: Running when at least one replica receives traffic (docs: Updating Apps Deployed to CloudHub 2.0). */
  status(a: App): 'Running' | 'Not running' { return a.current && !a.stopped ? 'Running' : 'Not running' }
  applied(a: App) { return a.configs.find((c) => c.hash === a.current) }

  private seed(d: CloudAppDef) {
    const a: App = { name: d.name, env: d.env, target: d.target, artifactId: d.artifactId, stopped: false, current: null, configs: [] }
    this.apps.push(a)
    this.apply(a, { assetVersion: d.assetVersion, runtimeVersion: d.runtimeVersion, replicas: d.replicas ?? 1, replicaSize: d.replicaSize ?? 0.1, updateStrategy: d.updateStrategy ?? 'rolling', clustered: false, properties: d.properties ?? {} })
  }

  /** Creates a configuration, runs the rollout and keeps or rolls back. Docs: every deployment creates a versioned configuration; a failed update rolls back to the last successful one. */
  private apply(a: App, spec: Omit<Config, 'hash' | 'status' | 'rollout' | 'logs' | 'clock'>): Config {
    const clock = ++this.clock, prev = this.applied(a)
    const asset = this.def.assets.find((x) => x.artifactId === a.artifactId)?.versions.find((v) => v.version === spec.assetVersion)
    const missing = (asset?.requires ?? []).filter((k) => !(k in spec.properties))
    const cfg: Config = { ...spec, hash: hash(JSON.stringify([a.name, spec, clock])), status: 'Applied', rollout: [], logs: [], clock }
    const rep = (i: number, v: string, st: string) => `${a.name}-${i} ${v} ${st}`
    const all = (v: string, st: string, n = cfg.replicas) => Array.from({ length: n }, (_, i) => rep(i, v, st))
    const log = cfg.logs; log.push(`INFO  Deploying ${a.artifactId}:${spec.assetVersion} on Mule ${spec.runtimeVersion} (${cfg.replicas} x ${vc(cfg.replicaSize)}, ${cfg.updateStrategy})`)
    if (!prev) cfg.rollout.push({ appStatus: 'Not running', replicas: all(spec.assetVersion, 'Starting') })
    else if (cfg.updateStrategy === 'recreate') {
      cfg.rollout.push({ appStatus: 'Not running', replicas: all(prev.assetVersion, 'Stopping', prev.replicas) })
      cfg.rollout.push({ appStatus: 'Not running', replicas: all(spec.assetVersion, 'Starting') })
    } else {
      for (let k = 0; k < (missing.length ? 1 : cfg.replicas); k++) cfg.rollout.push({ appStatus: 'Running', replicas: Array.from({ length: cfg.replicas }, (_, i) => i < k ? rep(i, spec.assetVersion, 'Started') : i === k ? rep(i, prev.assetVersion + ' -> ' + spec.assetVersion, 'Applying') : rep(i, prev.assetVersion, 'Started')) })
    }
    if (missing.length) {
      log.push(`ERROR Failed to start application: the property '${missing[0]}' is not set`)
      cfg.status = 'Update failed'
      if (prev) {
        if (cfg.updateStrategy === 'recreate') cfg.rollout.push({ appStatus: 'Not running', replicas: all(spec.assetVersion, 'Failed') })
        else cfg.rollout.push({ appStatus: 'Running', replicas: Array.from({ length: prev.replicas }, (_, i) => (i === 0 ? rep(0, spec.assetVersion, 'Failed') : rep(i, prev.assetVersion, 'Started'))) })
        cfg.rollout.push({ appStatus: 'Running', replicas: all(prev.assetVersion, 'Started', prev.replicas) }); log.push(`WARN  Rolled back to configuration ${prev.hash}`)
      }
      else cfg.rollout.push({ appStatus: 'Not running', replicas: all(spec.assetVersion, 'Failed') })
    } else {
      cfg.rollout.push({ appStatus: 'Running', replicas: all(spec.assetVersion, 'Started') }); log.push(`INFO  Application started on ${cfg.replicas} replica${cfg.replicas === 1 ? '' : 's'}`)
      a.current = cfg.hash; a.stopped = false
    }
    a.configs.unshift(cfg); a.configs = a.configs.slice(0, 10) // docs: the Config changes tab keeps the last 10 deployments
    return cfg
  }

  /** Runs one anypoint-cli-v4 command line (the words after `anypoint-cli-v4`). */
  cli(argv: string[], ctx: CliCtx): string {
    try { return this.run(argv, ctx) } catch (e) { if (e instanceof CliError) return `Error: ${e.message}`; throw e }
  }

  private run(argv: string[], ctx: CliCtx): string {
    // 1. the command: `runtime-mgr:application:list` or `runtime-mgr application list` (docs: a colon or a space separates the words)
    const first = argv[0] ?? ''
    if (!first || first.startsWith('-')) throw new CliError('Missing command. Try: runtime-mgr:application:list, runtime-mgr:application:deploy, conf')
    const words = first.includes(':') ? first.split(':') : [first]; let i = 1
    const known = () => words.join(':') in CMDS || words.join(':') in ALIAS
    while (!known() && i < argv.length && !argv[i].startsWith('-') && words.length < 4) { words.push(...(argv[i].includes(':') ? argv[i].split(':') : [argv[i]])); i++ }
    const cmd = ALIAS[words.join(':')] ?? words.join(':')
    if (!(cmd in CMDS)) throw new CliError(`'${words.join(':')}' is not a command this simulator knows. It knows: ${Object.keys(CMDS).join(', ')}.`)
    // 2. flags and positional arguments
    const pos: string[] = [], flags = new Map<string, string[]>(), allowed = [...CMDS[cmd], ...(cmd === 'conf' ? [] : DEFAULT_FLAGS)]
    let rest = false
    for (; i < argv.length; i++) {
      const t = argv[i]
      if (rest || !t.startsWith('--')) { pos.push(t); continue }
      if (t === '--') { rest = true; continue }
      let name = t.slice(2), val: string | undefined, bool: boolean | undefined
      if (name.includes('=')) { [name, val] = [name.slice(0, name.indexOf('=')), name.slice(name.indexOf('=') + 1)] }
      else if (name.startsWith('no-') && BOOLS.includes(name.slice(3))) { name = name.slice(3); bool = false }
      if (!allowed.includes(name)) throw new CliError(`Nonexistent flag: --${name}`)
      if (BOOLS.includes(name)) val = String(bool ?? (val === undefined ? true : val !== 'false'))
      else if (val === undefined) { val = argv[++i]; if (val === undefined) throw new CliError(`Flag --${name} expects a value`) }
      flags.set(name, [...(flags.get(name) ?? []), val])
    }
    const flag = (n: string) => flags.get(n)?.[flags.get(n)!.length - 1]
    if (cmd === 'conf') return this.conf_(pos)
    // 3. credentials and environment. Docs: command-line flags override environment variables, which override the credentials file; no environment named means Production.
    const id = flag('client_id') ?? ctx.env.ANYPOINT_CLIENT_ID ?? this.conf.client_id, secret = flag('client_secret') ?? ctx.env.ANYPOINT_CLIENT_SECRET ?? this.conf.client_secret
    if (!id || !secret) throw new CliError('You are not logged in. Set the Connected App credentials with `conf client_id` and `conf client_secret`, or with ANYPOINT_CLIENT_ID and ANYPOINT_CLIENT_SECRET.')
    if (id !== this.def.credentials.clientId || secret !== this.def.credentials.clientSecret) throw new CliError('Unauthorized: the platform rejected the client ID and secret.')
    const envName = flag('environment') ?? ctx.env.ANYPOINT_ENV ?? 'Production'
    const env = this.def.environments.find((e) => e.toLowerCase() === envName.toLowerCase())
    if (!env) throw new CliError(`There is no environment named '${envName}'. This organization has: ${this.def.environments.join(', ')}.`)
    const json = flag('output') === 'json'; if (flag('output') && !['table', 'json'].includes(flag('output')!)) throw new CliError(`--output must be table or json, not '${flag('output')}'`)
    const need = (n: number, what: string) => { if (pos.length < n) throw new CliError(`Missing <${what}>. To get an application ID, run: runtime-mgr:application:list`); return pos[n - 1] }
    const app = () => { const n = need(1, 'appID'); const a = this.get(n, env); if (!a) throw new CliError(`There is no application named '${n}' in the ${env} environment.${this.apps.some((x) => x.name === n) ? ` An application with that name exists in ${this.apps.filter((x) => x.name === n).map((x) => x.env).join(', ')}: add --environment <name>.` : ''}`); return a }
    switch (cmd) {
      case 'runtime-mgr:application:list': {
        const rows = this.apps.filter((a) => a.env === env)
        if (json) return JSON.stringify(rows.map((a) => ({ name: a.name, status: this.status(a), target: a.target, runtimeVersion: this.applied(a)?.runtimeVersion ?? a.configs[0].runtimeVersion })), null, 2)
        if (!rows.length) return `No applications in the ${env} environment.`
        return table(['ID / NAME', 'STATUS', 'TARGET', 'RUNTIME', 'REPLICAS'], rows.map((a) => { const c = this.applied(a) ?? a.configs[0]; return [a.name, this.status(a), a.target, c.runtimeVersion, `${c.replicas} x ${c.replicaSize}`] }))
      }
      case 'runtime-mgr:application:describe': return this.describe(app(), json)
      case 'runtime-mgr:application:stop': { const a = app(); a.stopped = true; this.clock++; return `Stopped ${a.name}. Status: ${this.status(a)}` }
      case 'runtime-mgr:application:start': { const a = app(); if (!a.current) throw new CliError(`${a.name} has no successfully deployed configuration to start. Deploy a working version first.`); a.stopped = false; this.clock++; return `Started ${a.name}. Status: ${this.status(a)}` }
      case 'runtime-mgr:application:delete': { const a = app(); this.apps = this.apps.filter((x) => x !== a); return `Deleted ${a.name}.` } // docs: delete does not ask for confirmation
      case 'runtime-mgr:application:logs': {
        const a = app(); const spec = need(2, 'specID'); const c = a.configs.find((x) => x.hash === spec)
        if (!c) throw new CliError(`${a.name} has no specification '${spec}'. Run runtime-mgr:application:describe ${a.name} to see the IDs.`)
        return c.logs.join('\n')
      }
      case 'runtime-mgr:application:download-logs': {
        const a = app(), dir = need(2, 'directory'), spec = need(3, 'specID'); const c = a.configs.find((x) => x.hash === spec)
        if (!c) throw new CliError(`${a.name} has no specification '${spec}'. Run runtime-mgr:application:describe ${a.name} to see the IDs.`)
        const target = norm(dir.startsWith('~') ? '/home/dev' + dir.slice(1) : dir, ctx.cwd)
        if (!ctx.fs.isDir(target)) throw new CliError(`The directory ${dir} does not exist.`)
        const file = `${target}/${a.name}-${c.hash}.log`; ctx.fs.write(file, c.logs.join('\n') + '\n'); return `Saved ${file}`
      }
      case 'runtime-mgr:application:deploy': case 'runtime-mgr:application:modify': return this.deployOrModify(cmd.endsWith('deploy'), env, pos, flag, flags, ctx)
    }
    return ''
  }

  private conf_(pos: string[]): string {
    if (!pos.length) return `usage: conf <${KEYS.join('|')}> <value>`
    if (!KEYS.includes(pos[0])) throw new CliError(`'${pos[0]}' is not a setting this simulator knows. It knows: ${KEYS.join(', ')}.`)
    if (pos.length === 1) return this.conf[pos[0]] === undefined ? `${pos[0]} is not set.` : `${pos[0]}: ${pos[0] === 'client_secret' ? '********' : this.conf[pos[0]]}`
    this.conf[pos[0]] = pos[1]; return `${pos[0]} saved.`
  }

  private deployOrModify(isDeploy: boolean, env: string, pos: string[], flag: (n: string) => string | undefined, flags: Map<string, string[]>, ctx: CliCtx): string {
    // deploy: the docs print <appID> <deploymentTargetID> <runtimeVersion> <artifactID> and also list the same four as flags; both are accepted here
    const name = isDeploy ? pos[0] ?? flag('name') : pos[0]
    if (!name) throw new CliError(isDeploy ? 'Missing <appID> (or --name).' : 'Missing <appID>. To get it, run: runtime-mgr:application:list')
    if (!isDeploy && pos.length > 1) throw new CliError('modify takes <appID> and flags. The docs page also prints <certificateName> in its usage line, which looks copied from another command, so this simulator does not accept it.')
    if (isDeploy && pos.length > 4) throw new CliError('deploy takes <appID> <deploymentTargetID> <runtimeVersion> <artifactID>.')
    let a = this.get(name, env)
    if (isDeploy && a) throw new CliError(`An application named '${name}' already exists in ${env}. Use runtime-mgr:application:modify to change it.`)
    if (!isDeploy && !a) throw new CliError(`There is no application named '${name}' in the ${env} environment.`)
    const target = isDeploy ? pos[1] ?? flag('deploymentTargetId') : a!.target, rtv = pos[2] ?? flag('runtimeVersion'), art = isDeploy ? pos[3] ?? flag('artifactId') : flag('artifactId') ?? a!.artifactId
    if (isDeploy && (!target || !rtv || !art)) throw new CliError('deploy needs a deployment target, a runtime version and an artifact: <appID> <deploymentTargetID> <runtimeVersion> <artifactID>, or --deploymentTargetId, --runtimeVersion and --artifactId.')
    const prev = a ? (this.applied(a) ?? a.configs[0]) : undefined
    const num = (n: string, v: string | undefined, d: number) => { if (v === undefined) return d; const x = Number(v); if (!Number.isFinite(x)) throw new CliError(`--${n} must be a number, not '${v}'`); return x }
    const replicas = num('replicas', flag('replicas'), prev?.replicas ?? 1), size = num('replicaSize', flag('replicaSize'), prev?.replicaSize ?? 0.1)
    if (!Number.isInteger(replicas) || replicas <= 0) throw new CliError('--replicas must be a whole number above 0.') // docs: must be above 0
    if (size <= 0 || size > 4) throw new CliError('--replicaSize must be above 0 and at most 4 vCores (CloudHub 2.0 limits the replica size per deployment to four vCores).')
    const clustered = flags.has('clustered') ? flag('clustered') === 'true' : prev?.clustered ?? false
    if (clustered && replicas < 2) throw new CliError('Clustered mode requires at least two replicas.') // docs: --clustered requires at least two replicas
    const strategy = (flag('updateStrategy') ?? prev?.updateStrategy ?? 'rolling') as string
    if (strategy !== 'rolling' && strategy !== 'recreate') throw new CliError(`--updateStrategy must be rolling or recreate, not '${strategy}'.`)
    const jv = flag('javaVersion') ?? prev?.javaVersion; if (jv !== undefined && jv !== '8' && jv !== '17') throw new CliError('--javaVersion must be 8 or 17.')
    const rc = flag('releaseChannel') ?? prev?.releaseChannel; if (rc !== undefined && !['NONE', 'EDGE', 'LTS'].includes(rc)) throw new CliError('--releaseChannel must be NONE, EDGE or LTS.')
    const tgt = this.def.targets.find((t) => t.id === target); if (!tgt) throw new CliError(`There is no deployment target '${target}'. Targets: ${this.def.targets.map((t) => t.id).join(', ')}.`)
    const runtimeVersion = rtv ?? prev!.runtimeVersion
    if (!tgt.runtimeVersions.includes(runtimeVersion)) throw new CliError(`Mule ${runtimeVersion} is not available on ${tgt.id}. Available: ${tgt.runtimeVersions.join(', ')}.`)
    const asset = this.def.assets.find((x) => x.artifactId === art); if (!asset) throw new CliError(`Exchange has no asset '${art}'. Assets: ${this.def.assets.map((x) => x.artifactId).join(', ')}.`)
    let version = flag('assetVersion') ?? (isDeploy ? undefined : prev!.assetVersion)
    let note = ''
    if (version === undefined) { version = asset.versions[asset.versions.length - 1].version; note = `\nNo --assetVersion given: using the latest version in Exchange (${version}).` }
    if (!asset.versions.some((v) => v.version === version)) throw new CliError(`Exchange has no version '${version}' of ${art}. Versions: ${asset.versions.map((v) => v.version).join(', ')}.`)
    // properties: docs say --property and --propertiesFile REPLACE all existing properties
    let props = { ...(prev?.properties ?? {}) }
    if (flags.has('property') || flags.has('propertiesFile')) {
      props = {}
      for (const p of flags.get('property') ?? []) { const k = p.indexOf(':'); if (k < 1) throw new CliError(`--property must look like name:value, not '${p}'.`); props[p.slice(0, k)] = p.slice(k + 1) }
      for (const f of flags.get('propertiesFile') ?? []) {
        const path = norm(f.startsWith('~') ? '/home/dev' + f.slice(1) : f, ctx.cwd), text = ctx.fs.read(path); if (text === null) throw new CliError(`Cannot read the properties file ${f}.`)
        for (const line of text.split('\n')) { const m = /^\s*([^#\s][^:]*?)\s*:\s*(.*?)\s*$/.exec(line); if (m) props[m[1]] = m[2] }
      }
    }
    if (isDeploy) { a = { name, env, target: tgt.id, artifactId: art!, stopped: false, current: null, configs: [] }; this.apps.push(a) } else a!.artifactId = art!
    const cfg = this.apply(a!, { assetVersion: version!, runtimeVersion, replicas, replicaSize: size, updateStrategy: strategy as Strategy, clustered, javaVersion: jv, releaseChannel: rc, properties: props })
    const what = isDeploy ? 'Deployed' : 'Updated'
    const head = cfg.status === 'Applied' ? `${what} ${name}: configuration ${cfg.hash} applied (${cfg.updateStrategy}).` : `${what === 'Deployed' ? 'Deployment' : 'Update'} of ${name} FAILED: configuration ${cfg.hash} is 'Update failed'.${prev && a!.current ? ` Rolled back to ${a!.current}.` : ' The application stays failed.'} Read the logs: runtime-mgr:application:logs ${name} ${cfg.hash}`
    return head + note
  }

  private describe(a: App, json: boolean): string {
    const cur = this.applied(a) ?? a.configs[0], last = a.configs[0]
    if (json) return JSON.stringify({ name: a.name, environment: a.env, status: this.status(a), target: a.target, artifact: `${a.artifactId}:${cur.assetVersion}`, runtimeVersion: cur.runtimeVersion, replicas: cur.replicas, replicaSize: cur.replicaSize, updateStrategy: cur.updateStrategy, clustered: cur.clustered, properties: Object.keys(cur.properties), appliedConfiguration: a.current, configurations: a.configs.map((c) => ({ id: c.hash, status: c.status, assetVersion: c.assetVersion, updateStrategy: c.updateStrategy, replicas: c.replicas })) }, null, 2)
    const L: string[] = []
    const kv = (k: string, v: string) => L.push(`${(k + ':').padEnd(18)}${v}`)
    kv('Name', a.name); kv('Environment', a.env); kv('Status', this.status(a)); kv('Target', a.target); kv('Artifact', `${a.artifactId} ${cur.assetVersion}`); kv('Runtime', `Mule ${cur.runtimeVersion}`)
    kv('Replicas', `${cur.replicas} x ${vc(cur.replicaSize)}`); kv('Update strategy', cur.updateStrategy); kv('Clustered', cur.clustered ? 'enabled' : 'disabled')
    kv('Properties', Object.keys(cur.properties).join(', ') || '(none)'); kv('Applied spec ID', a.current ?? '(none: the first deployment failed)')
    L.push('', 'Configurations (newest first; the last 10 are kept):', table(['SPEC ID', 'STATUS', 'ASSET', 'STRATEGY', 'REPLICAS'], a.configs.map((c) => [c.hash + (c.hash === a.current ? ' *' : ''), c.status, c.assetVersion, c.updateStrategy, `${c.replicas} x ${c.replicaSize}`])))
    L.push('', `Last rollout (${last.updateStrategy}, spec ${last.hash}):`); last.rollout.forEach((s, n) => L.push(`  step ${n + 1}  app ${s.appStatus.padEnd(11)} ${s.replicas.join(' | ')}`))
    return L.join('\n')
  }
}

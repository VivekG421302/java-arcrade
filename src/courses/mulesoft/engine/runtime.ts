// A simulated Mule 4 runtime for the Mule Lab. It compiles the learner's real Mule XML, validates it like Studio does, and executes
// flows against mock systems, recording a before/after snapshot of the event at every processor (the "trace").
// It is a teaching simulator, not Mule: it covers the components listed in SUPPORTED and simplifies threading, timing and transactions.
import { DwError, parseCsv, runDataWeave, toPlain } from '../../../lib/dataweave'
import { parseXml, XmlError, type XNode } from './xml'
import { Vfs, base, join, norm } from './vfs'
import { defaultSystems, type HttpReq, type Service } from './systems'
import { Apim } from './apim'
import { Database, DbError, type DbRow } from './db'
import { parseRaml, type RamlApi } from './raml'
import { CloudHub } from './cloudhub'
import { Broker, MqError, type MqMsg, type MqQueue, type QueueDef } from './mq'

// ---------------------------------------------------------------- types
export interface Problem { file: string; line: number; message: string }
export interface Snap { payload: unknown; vars: Record<string, unknown>; attributes: unknown }
export interface ErrInfo { type: string; description: string }
export interface Step {
  id: number; flow: string; path: string; kind: string; label: string; file: string; line: number; depth: number; thread: string
  status: 'ok' | 'error'; before: Snap; after: Snap; error?: ErrInfo; note?: string; ms: number
}
export interface LogLine { at: number; level: string; thread: string; where: string; event: string; msg: string }
export interface NetCall { system: string; method: string; url: string; status: number; ms: number }
export interface RunResult { steps: Step[]; logs: LogLine[]; net: NetCall[]; ms: number; flow: string; ok: boolean; error?: ErrInfo }
export interface HttpResult extends RunResult { status: number; headers: Record<string, string>; body: string }
export interface FileRun extends RunResult { file: string }
export interface MqRun extends RunResult { queue: string; messageId: string; delivery: number; outcome: string }

interface Conn { host: string; port: number; basePath: string }
export interface FlowDef { name: string; kind: 'flow' | 'sub-flow'; node: XNode; source?: XNode; procs: XNode[]; handler?: XNode; file: string }
/** One <apikit:config>: the parsed API definition, the two variable names and the explicit flow mappings. */
export interface ApikitCfg {
  name: string; api: RamlApi | null; apiFile: string; outName: string; statusName: string
  mappings: { resource: string; action: string; contentType?: string; flowRef: string; file: string; line: number }[]; file: string; line: number
}
export interface App {
  name: string; root: string; flows: Map<string, FlowDef>
  listeners: Map<string, Conn>; requests: Map<string, Conn>; fileCfgs: Map<string, string>
  props: Record<string, string>; globalHandlers: Map<string, XNode>; defaultHandler?: string; mqConfigs: Set<string>; dbConfigs: Set<string>; apikit: Map<string, ApikitCfg>
  autodiscovery?: { apiId: string; flowRef: string; file: string; line: number }
  problems: Problem[]; files: string[]
}
/** One record inside a batch job instance. `failures` holds one BatchError per step the record failed in, in step order. */
interface BatchRecord { payload: unknown; vars: Record<string, unknown>; failures: Record<string, unknown>; counted: boolean; stepsDone: number }
interface Ev { payload: unknown; mediaType: string; attributes: unknown; vars: Record<string, unknown>; correlationId: string; error?: MuleErr; batch?: BatchRecord
  /** The payload, when it is a String that a script wrote as `output application/json`: on the way out it is a quoted JSON string. */
  jsonText?: string }

export class MuleErr extends Error {
  constructor(public type: string, public description: string, public children: MuleErr[] = []) { super(description) }
}

export const SUPPORTED = [
  'flow', 'sub-flow', 'flow-ref', 'set-payload', 'set-variable', 'remove-variable', 'logger', 'ee:transform', 'choice', 'foreach', 'scatter-gather', 'first-successful',
  'try', 'error-handler', 'on-error-continue', 'on-error-propagate', 'raise-error', 'async', 'until-successful', 'http:listener', 'http:request',
  'os:store', 'os:retrieve', 'os:contains', 'os:remove', 'anypoint-mq:subscriber', 'anypoint-mq:publish', 'anypoint-mq:ack', 'anypoint-mq:nack', 'file:listener', 'file:read', 'file:write', 'file:move', 'file:delete',
  'db:select', 'db:insert', 'db:update', 'db:delete', 'db:bulk-insert', 'db:bulk-update', 'db:bulk-delete',
  'batch:job', 'apikit:router',
]
const CONTAINER_ONLY = ['when', 'otherwise', 'route', 'ee:message', 'ee:set-payload', 'ee:set-attributes', 'ee:variables', 'ee:set-variable', 'http:response', 'http:error-response',
  'http:body', 'http:headers', 'http:query-params', 'http:uri-params', 'http:listener-config', 'http:listen-connection', 'http:request-config', 'http:request-connection',
  'file:config', 'file:connection', 'file:content', 'anypoint-mq:config', 'anypoint-mq:connection', 'anypoint-mq:body', 'anypoint-mq:user-properties', 'os:value', 'os:default-value', 'os:config', 'configuration-properties', 'configuration', 'error-mapping', 'api-gateway:autodiscovery', 'db:config', 'db:sql', 'db:input-parameters', 'db:bulk-input-parameters',
  'apikit:config', 'apikit:flow-mappings', 'apikit:flow-mapping',
  'batch:process-records', 'batch:step', 'batch:aggregator', 'batch:on-complete', 'batch:history', 'batch:expiration',
  'http:basic-authentication']
const KNOWN = new Set([...SUPPORTED, ...CONTAINER_ONLY, 'mule'])
const RESERVED_NS = new Set(['HTTP', 'DB', 'FILE', 'OS', 'ANYPOINT-MQ', 'SFTP', 'JMS', 'VM', 'VALIDATION', 'APIKIT', 'EMAIL', 'FTP', 'SOCKETS', 'WSC', 'AMQP', 'OAUTH2', 'JSON', 'XML'])

// ---------------------------------------------------------------- errors
const PARENT: Record<string, string> = {
  'HTTP:UNAUTHORIZED': 'MULE:CLIENT_SECURITY', 'HTTP:FORBIDDEN': 'MULE:CLIENT_SECURITY', 'MULE:CLIENT_SECURITY': 'MULE:SECURITY', 'MULE:SERVER_SECURITY': 'MULE:SECURITY', 'MULE:SECURITY': 'ANY',
  'HTTP:CONNECTIVITY': 'MULE:CONNECTIVITY', 'MULE:CONNECTIVITY': 'ANY',
  'MULE:COMPOSITE_ROUTING': 'MULE:ROUTING', 'MULE:ROUTING': 'ANY', // docs: mule-error-concept, ROUTING > COMPOSITE_ROUTING
}
export const normType = (t: string) => { const x = t.trim(); return x === 'ANY' ? 'ANY' : x.includes(':') ? x : `MULE:${x}` }
export function chain(type: string): string[] { const out = [type]; let cur = type; while (PARENT[cur]) { cur = PARENT[cur]; out.push(cur) } if (!out.includes('ANY')) out.push('ANY'); return out }
const typeParts = (t: string) => { const i = t.indexOf(':'); return i < 0 ? { namespace: 'MULE', identifier: t } : { namespace: t.slice(0, i), identifier: t.slice(i + 1) } }
const errObj = (e: MuleErr): unknown => ({ description: e.description, detailedDescription: e.description, errorType: typeParts(e.type), childErrors: e.children.map(errObj), cause: e.description })

const STATUS: Record<number, [string, string]> = {
  400: ['BAD_REQUEST', 'bad request'], 401: ['UNAUTHORIZED', 'unauthorized'], 403: ['FORBIDDEN', 'forbidden'], 404: ['NOT_FOUND', 'not found'], 405: ['METHOD_NOT_ALLOWED', 'method not allowed'],
  406: ['NOT_ACCEPTABLE', 'not acceptable'], 415: ['UNSUPPORTED_MEDIA_TYPE', 'unsupported media type'], 429: ['TOO_MANY_REQUESTS', 'too many requests'],
  500: ['INTERNAL_SERVER_ERROR', 'internal server error'], 503: ['SERVICE_UNAVAILABLE', 'service unavailable'],
}
const REASON: Record<number, string> = { 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 500: 'Internal Server Error', 503: 'Service Unavailable' }

// ---------------------------------------------------------------- properties
function loadProps(text: string, file: string): Record<string, string> {
  const out: Record<string, string> = {}
  if (/\.properties$/.test(file)) { for (const l of text.split('\n')) { const m = /^\s*([^#=\s][^=]*?)\s*=\s*(.*)$/.exec(l); if (m) out[m[1]] = m[2].trim() } return out }
  const stack: { indent: number; key: string }[] = []
  for (const raw of text.split('\n')) {
    const l = raw.replace(/\s+#.*$/, '').replace(/\r/g, '')
    if (!l.trim() || l.trim().startsWith('#')) continue
    const indent = l.length - l.trimStart().length
    const m = /^\s*([\w.\-]+)\s*:\s*(.*)$/.exec(l)
    if (!m) continue
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop()
    const full = [...stack.map((s) => s.key), m[1]].join('.')
    const v = m[2].trim()
    if (v === '') stack.push({ indent, key: m[1] })
    else out[full] = v.replace(/^["'](.*)["']$/, '$1')
  }
  return out
}

// ---------------------------------------------------------------- compile
const isExpr = (s: string) => /^\s*#\[[\s\S]*\]\s*$/.test(s)

export function compileApp(project: Vfs, root: string): App {
  const app: App = { name: base(root), root, flows: new Map(), listeners: new Map(), requests: new Map(), fileCfgs: new Map(), props: {}, globalHandlers: new Map(), mqConfigs: new Set(), dbConfigs: new Set(), apikit: new Map(), problems: [], files: [] }
  const problem = (file: string, line: number, message: string) => app.problems.push({ file, line, message })
  const pom = project.read(join(root, 'pom.xml'))
  if (pom) { const m = /<artifactId>([^<]+)<\/artifactId>/.exec(pom.replace(/<parent>[\s\S]*?<\/parent>/, '')); if (m) app.name = m[1].trim() }
  const muleDir = join(root, 'src/main/mule')
  const xmlFiles = project.allFiles(muleDir).filter((f) => f.endsWith('.xml'))
  if (!xmlFiles.length) problem(muleDir, 1, `No Mule configuration files found. Put your flows in ${muleDir}/*.xml`)
  const trees: { file: string; node: XNode }[] = []
  for (const f of xmlFiles) {
    app.files.push(f)
    try { const node = parseXml(project.read(f) ?? ''); if (node.name !== 'mule') problem(f, node.line, `The root element must be <mule>, but it is <${node.name}>`); else trees.push({ file: f, node }) }
    catch (e) { problem(f, e instanceof XmlError ? e.line : 1, `XML error: ${(e as Error).message}`) }
  }
  // properties first, so ${placeholders} resolve everywhere
  for (const { file, node } of trees) for (const c of node.children) if (c.name === 'configuration-properties') {
    const pf = c.attrs.file
    if (!pf) { problem(file, c.line, '<configuration-properties> needs a file attribute'); continue }
    const t = project.read(join(root, 'src/main/resources', pf))
    if (t === null) problem(file, c.line, `Cannot find the properties file ${pf} in src/main/resources`)
    else Object.assign(app.props, loadProps(t, pf))
  }
  const resolve = (n: XNode, file: string) => {
    for (const [k, v] of Object.entries(n.attrs)) n.attrs[k] = v.replace(/\$\{([^}]+)\}/g, (_, key: string) => {
      const kk = key.replace(/^secure::/, '')
      if (kk in app.props) return app.props[kk]
      problem(file, n.line, `Could not resolve the placeholder \${${key}}. Add it to a properties file loaded by <configuration-properties>.`); return ''
    })
    n.children.forEach((c) => resolve(c, file))
  }
  const assign = (n: XNode, path: string) => { n.path = path; n.children.forEach((c, i) => assign(c, `${path}/${i}`)) }
  for (const { file, node } of trees) {
    resolve(node, file)
    for (const c of node.children) {
      switch (c.name) {
        case 'http:listener-config': { const cn = c.children.find((x) => x.name === 'http:listen-connection'); app.listeners.set(c.attrs.name, { host: cn?.attrs.host ?? '0.0.0.0', port: Number(cn?.attrs.port ?? 8081), basePath: c.attrs.basePath ?? '' }); break }
        case 'http:request-config': { const cn = c.children.find((x) => x.name === 'http:request-connection'); app.requests.set(c.attrs.name, { host: cn?.attrs.host ?? 'localhost', port: Number(cn?.attrs.port ?? 80), basePath: c.attrs.basePath ?? '' }); break }
        case 'api-gateway:autodiscovery': app.autodiscovery = { apiId: c.attrs.apiId ?? '', flowRef: c.attrs.flowRef ?? '', file, line: c.line }; break
        case 'anypoint-mq:config': {
          const cn = c.children.find((x) => x.name === 'anypoint-mq:connection')
          if (!c.attrs.name) problem(file, c.line, '<anypoint-mq:config> needs a name')
          else if (!cn) problem(file, c.line, `<anypoint-mq:config name="${c.attrs.name}"> needs an <anypoint-mq:connection> with url, clientId and clientSecret`)
          else if (!cn.attrs.clientId || !cn.attrs.clientSecret) problem(file, cn.line, '<anypoint-mq:connection> needs clientId and clientSecret (the Client App ID and secret from the Anypoint MQ console)')
          app.mqConfigs.add(c.attrs.name ?? ''); break
        }
        case 'apikit:config': {
          const name = c.attrs.name, apiAttr = c.attrs.api ?? c.attrs.raml
          if (!name) { problem(file, c.line, '<apikit:config> needs a name'); break }
          if (!apiAttr) { problem(file, c.line, `<apikit:config name="${name}"> needs an api attribute: the API definition (RAML) file under src/main/resources/api`); break }
          if (app.apikit.has(name)) { problem(file, c.line, `Two <apikit:config> elements are named '${name}'`); break }
          // docs (APIkit module reference): api is a URL or the relative path of a file under src/main/resources/api
          const apiFile = [join(root, 'src/main/resources/api', apiAttr), join(root, 'src/main/resources', apiAttr)].find((q) => project.read(q) !== null)
          let api: RamlApi | null = null
          if (!apiFile) problem(file, c.line, `Cannot find the API definition '${apiAttr}'. APIkit reads the api attribute as a path under src/main/resources/api.`)
          else { api = parseRaml(project.read(apiFile) ?? ''); for (const rp of api.problems) problem(apiFile, rp.line, rp.message) }
          const mappings: ApikitCfg['mappings'] = []
          for (const fm of c.children.find((x) => x.name === 'apikit:flow-mappings')?.children ?? []) {
            if (fm.name !== 'apikit:flow-mapping') { problem(file, fm.line, `<${fm.name}> is not valid inside <apikit:flow-mappings>`); continue }
            if (!fm.attrs.resource || !fm.attrs.action || !fm.attrs['flow-ref']) { problem(file, fm.line, '<apikit:flow-mapping> needs resource, action and flow-ref'); continue }
            mappings.push({ resource: fm.attrs.resource, action: fm.attrs.action.toLowerCase(), contentType: fm.attrs['content-type']?.toLowerCase(), flowRef: fm.attrs['flow-ref'], file, line: fm.line })
          }
          app.apikit.set(name, { name, api, apiFile: apiFile ?? apiAttr, outName: c.attrs.outboundHeadersMapName ?? 'outboundHeaders', statusName: c.attrs.httpStatusVarName ?? 'httpStatus', mappings, file, line: c.line })
          break
        }
        case 'db:config': {
          // docs (database-insert-update-delete): <db:config name><db:my-sql-connection host port user password database/></db:config>. The simulator has one in-memory database, so any db:*-connection is accepted and its settings are not used.
          const cn = c.children.find((x) => /^db:[a-z-]*connection$/.test(x.name))
          if (!c.attrs.name) problem(file, c.line, '<db:config> needs a name')
          else if (!cn) problem(file, c.line, `<db:config name="${c.attrs.name}"> needs a connection element, for example <db:my-sql-connection host="localhost" port="3306" user="root" password="root" database="dev"/>`)
          else app.dbConfigs.add(c.attrs.name)
          break
        }
        case 'file:config': { const cn = c.children.find((x) => x.name === 'file:connection'); app.fileCfgs.set(c.attrs.name, cn?.attrs.workingDir ?? '/'); break }
        case 'configuration': if (c.attrs.defaultErrorHandler) app.defaultHandler = c.attrs.defaultErrorHandler; if (c.attrs['defaultErrorHandler-ref']) app.defaultHandler = c.attrs['defaultErrorHandler-ref']; break
        case 'error-handler': if (c.attrs.name) app.globalHandlers.set(c.attrs.name, c); else problem(file, c.line, 'A global <error-handler> needs a name'); break
        case 'flow': case 'sub-flow': {
          const name = c.attrs.name
          if (!name) { problem(file, c.line, `<${c.name}> needs a name`); break }
          if (app.flows.has(name)) { problem(file, c.line, `Two flows are named '${name}'. Flow names must be unique.`); break }
          const kids = c.children
          const source = c.name === 'flow' && kids[0] && (kids[0].name === 'http:listener' || kids[0].name === 'file:listener' || kids[0].name === 'anypoint-mq:subscriber') ? kids[0] : undefined
          const handler = kids.find((k) => k.name === 'error-handler')
          const procs = kids.filter((k) => k !== source && k !== handler)
          assign(c, name)
          app.flows.set(name, { name, kind: c.name as 'flow' | 'sub-flow', node: c, source, procs, handler, file })
          break
        }
        default: if (!KNOWN.has(c.name)) problem(file, c.line, `The element <${c.name}> is not supported by the Mule Lab simulator. Supported processors: ${SUPPORTED.join(', ')}.`)
      }
    }
  }
  // validation
  const seenListen = new Map<string, string>()
  const walk = (n: XNode, file: string, flow: string) => {
    const where = (m: string) => problem(file, n.line, m)
    if (!KNOWN.has(n.name)) where(`The element <${n.name}> is not supported by the Mule Lab simulator.`)
    switch (n.name) {
      case 'flow-ref': if (!n.attrs.name) where('<flow-ref> needs a name'); else if (!app.flows.has(n.attrs.name)) where(`<flow-ref> points at '${n.attrs.name}', but no flow or sub-flow has that name`); break
      case 'set-variable': case 'remove-variable': if (!n.attrs.variableName) where(`<${n.name}> needs variableName`); break
      case 'set-payload': if (n.attrs.value === undefined && !n.text.trim()) where('<set-payload> needs a value'); break
      case 'raise-error': {
        if (!n.attrs.type) where('<raise-error> needs a type, for example APP:NOT_FOUND')
        else { const t = normType(n.attrs.type); const ns = typeParts(t).namespace; if (RESERVED_NS.has(ns)) where(`<raise-error> cannot raise ${n.attrs.type}: the namespace ${ns} belongs to a connector or module. Use your own namespace, for example APP:${typeParts(t).identifier}.`) }
        break
      }
      case 'choice': if (!n.children.some((c) => c.name === 'when')) where('<choice> needs at least one <when>'); break
      case 'when': if (!n.attrs.expression) where('<when> needs an expression'); break
      case 'http:request': {
        const cr = n.attrs['config-ref']
        if (!cr && !n.attrs.url) where('<http:request> needs a config-ref or a url')
        else if (cr && !app.requests.has(cr)) where(`<http:request> uses config-ref '${cr}', but there is no <http:request-config name="${cr}">`)
        if (n.attrs.responseTimeout !== undefined && !(Number(n.attrs.responseTimeout) > 0)) where(`<http:request> responseTimeout must be a number of milliseconds above 0, not '${n.attrs.responseTimeout}'`)
        break
      }
      case 'http:listener': {
        const cr = n.attrs['config-ref']
        if (!cr || !app.listeners.has(cr)) where(`<http:listener> needs a config-ref that matches an <http:listener-config>${cr ? ` (no config named '${cr}')` : ''}`)
        else if (n.attrs.path === undefined) where('<http:listener> needs a path')
        else {
          const c = app.listeners.get(cr)!
          for (const m of (n.attrs.allowedMethods ?? '*').split(',')) { const key = `${c.port} ${m.trim().toUpperCase()} ${c.basePath}${n.attrs.path}`; if (seenListen.has(key)) where(`Another flow already listens on ${key}`); seenListen.set(key, flow) }
        }
        break
      }
      case 'apikit:router': {
        const cr = n.attrs['config-ref']
        if (!cr || !app.apikit.has(cr)) where(`<apikit:router> needs a config-ref that matches an <apikit:config>${cr ? ` (no config named '${cr}')` : ''}`)
        if (app.flows.get(flow)?.source?.name !== 'http:listener') where('<apikit:router> must run in a flow that starts with an <http:listener>: it routes by the request path')
        break
      }
      case 'file:listener': if (!n.attrs.directory) where('<file:listener> needs a directory'); break
      case 'anypoint-mq:subscriber': case 'anypoint-mq:publish': case 'anypoint-mq:ack': case 'anypoint-mq:nack': {
        const cr = n.attrs['config-ref']
        if (!cr || !app.mqConfigs.has(cr)) where(`<${n.name}> needs a config-ref that matches an <anypoint-mq:config>${cr ? ` (no config named '${cr}')` : ''}`)
        if ((n.name === 'anypoint-mq:subscriber' || n.name === 'anypoint-mq:publish') && !n.attrs.destination) where(`<${n.name}> needs a destination (the queue name)`)
        if ((n.name === 'anypoint-mq:ack' || n.name === 'anypoint-mq:nack') && !n.attrs.ackToken) where(`<${n.name}> needs an ackToken, for example #[attributes.ackToken]`)
        if (n.name === 'anypoint-mq:subscriber') {
          const m = (n.attrs.acknowledgementMode ?? 'AUTO').toUpperCase()
          if (!['IMMEDIATE', 'AUTO', 'MANUAL'].includes(m)) where(`acknowledgementMode must be IMMEDIATE, AUTO or MANUAL, not ${n.attrs.acknowledgementMode}`)
        }
        break
      }
      case 'db:select': case 'db:insert': case 'db:update': case 'db:delete': case 'db:bulk-insert': case 'db:bulk-update': case 'db:bulk-delete': {
        const cr = n.attrs['config-ref']
        if (!cr || !app.dbConfigs.has(cr)) where(`<${n.name}> needs a config-ref that matches a <db:config>${cr ? ` (no config named '${cr}')` : ''}`)
        const sq = n.children.filter((x) => x.name === 'db:sql')
        if (sq.length !== 1 || !sq[0].text.trim()) where(`<${n.name}> needs exactly one <db:sql> with the SQL text`)
        // docs (database-connector-examples, Execute Bulk Operations): bulk operations take a list of maps in <db:bulk-input-parameters>
        const bulkOp = n.name.startsWith('db:bulk-')
        if (bulkOp && n.children.some((x) => x.name === 'db:input-parameters')) where(`<${n.name}> takes its list of rows in <db:bulk-input-parameters>, not in <db:input-parameters>`)
        if (!bulkOp && n.children.some((x) => x.name === 'db:bulk-input-parameters')) where(`<db:bulk-input-parameters> belongs to the bulk operations. <${n.name}> takes its values in <db:input-parameters>`)
        break
      }
      case 'batch:job': {
        // docs (Batch Component Reference, Handling Errors During Batch Job): one process-records with at least one step; an aggregator takes size or streaming, never both
        if (!(n.attrs.jobName ?? n.attrs.name)) where('<batch:job> needs a jobName')
        const mf = n.attrs.maxFailedRecords
        if (mf !== undefined && (!/^-?\d+$/.test(mf) || Number(mf) < -1)) where(`maxFailedRecords must be a whole number, 0 or more, or -1 for no limit, but it is '${mf}'`)
        const bs = n.attrs.blockSize
        if (bs !== undefined && (!/^\d+$/.test(bs) || Number(bs) < 1)) where(`blockSize must be a whole number of at least 1, but it is '${bs}'`)
        const pr = n.children.filter((x) => x.name === 'batch:process-records')
        if (pr.length !== 1) where('<batch:job> needs exactly one <batch:process-records>, which holds the batch steps')
        const steps = pr[0]?.children.filter((x) => x.name === 'batch:step') ?? []
        if (pr.length === 1 && steps.length === 0) where('A <batch:job> needs at least one <batch:step> inside <batch:process-records>')
        if (n.children.filter((x) => x.name === 'batch:on-complete').length > 1) where('A <batch:job> can have only one <batch:on-complete>')
        const seen = new Set<string>()
        steps.forEach((s, i) => {
          const nm = s.attrs.name ?? (i === 0 ? 'Batch_Step' : `Batch_Step${i}`)
          if (seen.has(nm)) problem(file, s.line, `Two batch steps are called '${nm}'. Step names must be unique`); seen.add(nm)
          const pol = s.attrs.acceptPolicy
          if (pol !== undefined && !['NO_FAILURES', 'ONLY_FAILURES', 'ALL'].includes(pol)) problem(file, s.line, `acceptPolicy must be NO_FAILURES (the default), ONLY_FAILURES or ALL, but it is '${pol}'`)
          if (s.attrs['accept-policy'] !== undefined) problem(file, s.line, 'The attribute is acceptPolicy. (One older docs example spells it accept-policy; the Batch Component Reference uses acceptPolicy.)')
          const ag = s.children.filter((x) => x.name === 'batch:aggregator')
          if (ag.length > 1) problem(file, s.line, `Batch step '${nm}' has ${ag.length} aggregators. A step can have at most one`)
          for (const g of ag) {
            const sz = g.attrs.size, stm = g.attrs.streaming
            if ((sz === undefined) === (stm === undefined)) problem(file, g.line, 'A <batch:aggregator> needs size or streaming, but not both (the docs: "You must set the Size or Streaming property but not both")')
            else if (sz !== undefined && (!/^\d+$/.test(sz) || Number(sz) < 1)) problem(file, g.line, `The aggregator size must be a whole number of at least 1, but it is '${sz}'`)
            else if (stm !== undefined && stm !== 'true' && stm !== 'false') problem(file, g.line, `streaming must be true or false, but it is '${stm}'`)
          }
        })
        break
      }
      case 'os:store': case 'os:retrieve': case 'os:contains': case 'os:remove': if (!n.attrs.key) where(`<${n.name}> needs a key`); break
      case 'foreach': case 'async': case 'try': case 'until-successful': case 'scatter-gather': case 'first-successful': break
    }
    n.children.forEach((c) => walk(c, file, flow))
  }
  for (const f of app.flows.values()) { walk(f.node, f.file, f.name); if (f.kind === 'flow' && !f.source && f.node.children.length === 0) problem(f.file, f.node.line, `The flow '${f.name}' is empty`) }
  for (const k of app.apikit.values()) for (const m of k.mappings) if (!app.flows.has(m.flowRef)) problem(m.file, m.line, `<apikit:flow-mapping> points at flow '${m.flowRef}', but no flow has that name`)
  if (app.defaultHandler && !app.globalHandlers.has(app.defaultHandler)) problem(trees[0]?.file ?? muleDir, 1, `The default error handler '${app.defaultHandler}' does not exist`)
  for (const t of trees) for (const c of t.node.children) if (c.name === 'error-handler') walk(c, t.file, '(global)')
  return app
}

// ---------------------------------------------------------------- runtime
const clone = <T,>(x: T): T => { if (x === undefined) return null as T; try { return JSON.parse(JSON.stringify(x)) as T } catch { return x } }
const snap = (e: Ev): Snap => ({ payload: clone(e.payload), vars: clone(e.vars), attributes: clone(e.attributes) })
const THREAD: Record<string, string> = { 'ee:transform': 'cpuIntensive', 'http:request': 'io', 'file:read': 'io', 'file:write': 'io', 'file:move': 'io', 'file:delete': 'io', 'os:store': 'io', 'os:retrieve': 'io', 'os:contains': 'io', 'os:remove': 'io', 'anypoint-mq:publish': 'io', 'anypoint-mq:ack': 'io', 'anypoint-mq:nack': 'io', 'db:select': 'io', 'db:insert': 'io', 'db:update': 'io', 'db:delete': 'io', 'db:bulk-insert': 'io', 'db:bulk-update': 'io', 'db:bulk-delete': 'io' }
const short = (s: string, n = 48) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const mimeOf = (path: string) => (/\.csv$/i.test(path) ? 'application/csv' : /\.json$/i.test(path) ? 'application/json' : 'text/plain')
// docs (DataWeave JSON format): values map one to one, so a String written as JSON keeps its quotes
const isJsonText = (v: unknown, ev: Ev) => typeof v === 'string' && v === ev.jsonText && /json/.test(ev.mediaType)
const ser = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v))
const newId = () => Math.random().toString(16).slice(2, 10)

class Ctx {
  steps: Step[] = []; logs: LogLine[] = []; net: NetCall[] = []; ms = 0; seq = 0
  deferred: (() => void)[] = []
  thread = 'cpuLight'
  constructor(public rt: Runtime, public flow: string) {}
}

export class Runtime {
  systems: Service[] = defaultSystems()
  app: App | null = null
  project: Vfs | null = null
  server: Vfs = new Vfs()
  state: 'STOPPED' | 'STARTED' | 'FAILED' = 'STOPPED'
  logs: LogLine[] = []
  os = new Map<string, unknown>()
  processed = new Set<string>()
  broker: Broker
  /** The most recent subscriber deliveries, newest last, for the Queues tab. */
  mqLog: MqRun[] = []
  apim: Apim
  /** The in-memory database behind every <db:config>. It belongs to the session, so it survives a redeploy like a real database does. */
  db: Database
  /** CloudHub 2.0 / Runtime Manager and the anypoint-cli-v4 commands (a model of the platform, not of a Mule app). */
  cloud: CloudHub
  /** instance ids already used, per job: the docs say a repeated jobInstanceId is an error */
  private batchIds = new Set<string>()
  private batchSeq = 0
  /** The API Manager instance this app is paired with through autodiscovery, or null. */
  pairedApi: string | null = null
  constructor(queues: QueueDef[] = [], apim: Apim = new Apim(), db: Database = new Database(), cloud: CloudHub = new CloudHub()) { this.broker = new Broker(queues); this.apim = apim; this.db = db; this.cloud = cloud }
  private clock = 0

  // ---- lifecycle
  deploy(project: Vfs, root: string, server: Vfs): { ok: boolean; problems: Problem[] } {
    this.project = project; this.server = server
    this.os.clear(); this.processed.clear()
    const app = compileApp(project, root)
    for (const f of app.flows.values()) { const sn = f.source; if (sn?.name === 'anypoint-mq:subscriber' && sn.attrs.destination && !this.broker.queues.has(sn.attrs.destination)) app.problems.push({ file: f.file, line: sn.line, message: `The queue '${sn.attrs.destination}' does not exist in Anypoint MQ (ANYPOINT-MQ:DESTINATION_NOT_FOUND). Create it in the MQ console, or fix the destination.` }) }
    if (app.autodiscovery) { const ad = app.autodiscovery, fl = app.flows.get(ad.flowRef)
      if (!ad.apiId) app.problems.push({ file: ad.file, line: ad.line, message: '<api-gateway:autodiscovery> needs an apiId, the API ID that API Manager assigned to your API instance' })
      if (!ad.flowRef) app.problems.push({ file: ad.file, line: ad.line, message: '<api-gateway:autodiscovery> needs a flowRef, the flow that contains the HTTP listener of the API' })
      else if (!fl) app.problems.push({ file: ad.file, line: ad.line, message: `<api-gateway:autodiscovery> flowRef '${ad.flowRef}' does not match any flow` })
      else if (fl.source?.name !== 'http:listener') app.problems.push({ file: ad.file, line: ad.line, message: `The flow '${ad.flowRef}' must start with an HTTP listener: only HTTP listener flows can be paired with an API` }) }
    this.logs = []
    this.sys('INFO', 'Mule Lab runtime is starting')
    this.sys('INFO', `Deploying application '${app.name}'`)
    if (app.problems.length) {
      this.app = null; this.state = 'FAILED'
      for (const p of app.problems) this.sys('ERROR', `${base(p.file)}:${p.line}  ${p.message}`)
      this.sys('ERROR', `Failed to deploy '${app.name}': ${app.problems.length} problem${app.problems.length > 1 ? 's' : ''}. Fix them and deploy again.`)
      return { ok: false, problems: app.problems }
    }
    this.batchIds.clear(); this.app = app; this.state = 'STARTED'
    for (const f of app.flows.values()) {
      const s = f.source
      if (s?.name === 'http:listener') { const c = app.listeners.get(s.attrs['config-ref'])!; this.sys('INFO', `Flow '${f.name}' is listening on http://localhost:${c.port}${c.basePath}${s.attrs.path}${s.attrs.allowedMethods ? ` [${s.attrs.allowedMethods}]` : ''}`) }
      else if (s?.name === 'file:listener') this.sys('INFO', `Flow '${f.name}' is watching the directory ${s.attrs.directory}`)
      else if (s?.name === 'anypoint-mq:subscriber') this.sys('INFO', `Flow '${f.name}' is subscribed to the queue '${s.attrs.destination}' (acknowledgement mode ${(s.attrs.acknowledgementMode ?? 'AUTO').toUpperCase()})`)
      else this.sys('INFO', `Flow '${f.name}' started${f.kind === 'sub-flow' ? ' (sub-flow)' : ''}`)
    }
    this.pairedApi = null
    if (app.autodiscovery) {
      const ad = app.autodiscovery, api = this.apim.apis.get(ad.apiId)
      if (api) { this.pairedApi = api.id; this.sys('INFO', `API Autodiscovery: the flow '${ad.flowRef}' is paired with the API instance '${api.name}' (${api.id}). Policies from API Manager apply to it.`) }
      else this.sys('ERROR', `API Autodiscovery: no API with the id '${ad.apiId}' was found in API Manager. The application keeps running, but no policy applies to it.`)
    }
    this.sys('INFO', `* ${app.name} * default * DEPLOYED *`)
    this.pump()
    return { ok: true, problems: [] }
  }
  stop() { if (this.state === 'STARTED') this.sys('INFO', `Application '${this.app?.name}' stopped`); this.state = 'STOPPED'; this.app = null }
  sys(level: string, msg: string) { this.logs.push({ at: this.clock++, level, thread: 'main', where: 'runtime', event: '', msg }); if (this.logs.length > 600) this.logs.shift() }

  // ---- expressions
  private bindings(ev: Ev, c: Ctx) {
    let payload = ev.payload
    if (typeof payload === 'string') {
      if (/csv/.test(ev.mediaType)) { try { payload = toPlain(parseCsv(payload)) } catch { /* keep text */ } }
      else if (/json/.test(ev.mediaType)) { try { payload = JSON.parse(payload) } catch { /* keep text */ } }
    }
    const b: Record<string, unknown> = {
      payload, attributes: ev.attributes ?? {}, vars: ev.vars, correlationId: ev.correlationId, flow: { name: c.flow },
      message: { payload, attributes: ev.attributes ?? {} }, p: (k: string) => this.app?.props[String(k)] ?? null,
    }
    if (ev.error) b.error = errObj(ev.error)
    if (ev.batch) {
      // docs (Handling Errors During Batch Job, Batch Errors): the Batch:: functions work inside a batch step
      const f = ev.batch.failures, steps = () => Object.keys(f)
      b['Batch::isSuccessfulRecord'] = () => steps().length === 0
      b['Batch::isFailedRecord'] = () => steps().length > 0
      b['Batch::failureErrorForStep'] = (s: unknown) => f[String(s)] ?? null
      b['Batch::getStepErrors'] = () => ({ ...f })
      b['Batch::getFirstError'] = () => f[steps()[0]] ?? null
      b['Batch::getLastError'] = () => f[steps()[steps().length - 1]] ?? null
    }
    return b
  }
  private dw(script: string, ev: Ev, c: Ctx, node: XNode): { value: unknown; mime: string; output: string } {
    try { return runDataWeave(script, this.bindings(ev, c)) }
    catch (e) { if (e instanceof DwError) throw new MuleErr('MULE:EXPRESSION', `${e.message}${e.line ? ` (script line ${e.line})` : ''}`); throw e }
  }
  /**
   * A DataWeave script in an ee: element may have no header at all: the APIkit scaffold writes `<ee:set-variable variableName="httpStatus">400</ee:set-variable>`
   * (docs: APIkit error handling reference). The shared interpreter wants a header, so a script with no `%dw` line and no `---` line gets the default one.
   * A script that has a header but no `---` still fails, as in DataWeave. The default output when no header is written (json here) is not in the docs read.
   */
  private eeScript(text: string): string { return /^\s*%dw\b/.test(text) || /^\s*---\s*$/m.test(text) ? text : `%dw 2.0\noutput application/json\n---\n${text}` }
  /** Attribute or text: `#[expression]` is evaluated, anything else is a literal. */
  private expr(raw: string | undefined, ev: Ev, c: Ctx, node: XNode): unknown {
    if (raw === undefined) return undefined
    if (isExpr(raw)) { const inner = raw.trim().slice(2, -1); return this.dw(`%dw 2.0\noutput application/json\n---\n${inner}`, ev, c, node).value }
    return raw
  }
  private exprText(n: XNode | undefined, ev: Ev, c: Ctx): unknown { return n ? this.expr(n.text.trim(), ev, c, n) : undefined }

  // ---- logging and steps
  private log(c: Ctx, ev: Ev, level: string, msg: string, where: string) {
    const line = { at: this.clock++, level, thread: `[MuleRuntime].${c.thread}.01`, where, event: ev.correlationId.slice(0, 8), msg }
    c.logs.push(line); this.logs.push(line); if (this.logs.length > 600) this.logs.shift()
  }
  private label(n: XNode): string {
    const a = n.attrs
    switch (n.name) {
      case 'flow-ref': return `flow-ref → ${a.name}`
      case 'set-variable': return `set-variable ${a.variableName}`
      case 'remove-variable': return `remove-variable ${a.variableName}`
      case 'set-payload': return `set-payload ${short(a.value ?? n.text.trim())}`
      case 'logger': return `logger ${short(a.message ?? '')}`
      case 'ee:transform': return a['doc:name'] ?? 'Transform Message'
      case 'when': return `when ${short(a.expression ?? '')}`
      case 'raise-error': return `raise-error ${a.type}`
      case 'http:request': return `http:request ${(a.method ?? 'GET').toUpperCase()} ${a.path ?? a.url ?? ''}`
      case 'http:listener': return `http:listener ${a.path}`
      case 'file:listener': return `file:listener ${a.directory}`
      case 'foreach': return 'foreach'
      case 'on-error-continue': case 'on-error-propagate': return `${n.name}${a.type ? ` ${a.type}` : ' (ANY)'}`
      case 'os:store': case 'os:retrieve': case 'os:contains': case 'os:remove': return `${n.name} ${short(a.key)}`
      case 'anypoint-mq:subscriber': return `anypoint-mq:subscriber ${a.destination} (${(a.acknowledgementMode ?? 'AUTO').toUpperCase()})`
      case 'anypoint-mq:publish': return `anypoint-mq:publish → ${short(a.destination ?? '')}`
      case 'anypoint-mq:ack': case 'anypoint-mq:nack': return `${n.name} ${short(a.ackToken ?? '')}`
      case 'apikit:router': return `apikit:router ${a['config-ref']}`
      case 'batch:job': return `batch:job ${a.jobName ?? a.name ?? ''}`
      case 'db:select': case 'db:insert': case 'db:update': case 'db:delete': case 'db:bulk-insert': case 'db:bulk-update': case 'db:bulk-delete': return `${n.name} ${short((n.children.find((x) => x.name === 'db:sql')?.text ?? '').replace(/\s+/g, ' ').trim(), 40)}`
      default: return a['doc:name'] ?? n.name + (a.path ? ` ${a.path}` : '')
    }
  }
  private begin(c: Ctx, n: XNode, ev: Ev, depth: number, file: string, kind = n.name, note?: string): Step {
    const s: Step = { id: c.seq++, flow: c.flow, path: n.path ?? '', kind, label: this.label(n), file, line: n.line, depth, thread: c.thread, status: 'ok', before: snap(ev), after: snap(ev), note, ms: c.ms }
    if (THREAD[n.name]) s.thread = THREAD[n.name]
    c.steps.push(s); return s
  }
  private end(c: Ctx, s: Step, ev: Ev) { s.after = snap(ev); s.ms = c.ms - s.ms + 1; c.ms += 1 }
  private fail(c: Ctx, s: Step, ev: Ev, e: MuleErr) { s.status = 'error'; s.after = snap(ev); s.error = { type: e.type, description: e.description }; s.ms = c.ms - s.ms + 1; c.ms += 1 }

  // ---- execution
  private exec(nodes: XNode[], ev: Ev, c: Ctx, flow: FlowDef, depth: number) {
    for (const n of nodes) {
      if (n.name === 'error-handler') continue
      const st = this.begin(c, n, ev, depth, flow.file)
      try { this.run(n, ev, c, flow, depth, st); this.end(c, st, ev) }
      catch (e) { if (e instanceof MuleErr) { this.fail(c, st, ev, e); throw e } throw e }
    }
  }
  /** Runs a body with an error handler: handlers are tried in the order written and the first match runs. */
  private handled(body: XNode[], handler: XNode | undefined, ev: Ev, c: Ctx, flow: FlowDef, depth: number) {
    try { this.exec(body, ev, c, flow, depth) }
    catch (e) {
      if (!(e instanceof MuleErr)) throw e
      const h = handler
      if (!h) throw e
      const prevErr = ev.error
      ev.error = e
      let chosen: XNode | undefined
      for (const oe of h.children) {
        if (oe.name !== 'on-error-continue' && oe.name !== 'on-error-propagate') continue
        const types = (oe.attrs.type ?? 'ANY').split(',').map(normType)
        if (!types.some((t) => chain(e.type).includes(t))) continue
        if (oe.attrs.when !== undefined) {
          const ok = this.expr(oe.attrs.when, ev, c, oe)
          if (ok !== true) continue
        }
        chosen = oe; break
      }
      if (!chosen) { ev.error = prevErr; throw e }
      const st = this.begin(c, chosen, ev, depth, flow.file, chosen.name, `caught ${e.type}`)
      try { this.exec(chosen.children, ev, c, flow, depth + 1) }
      catch (e2) { if (e2 instanceof MuleErr) { this.fail(c, st, ev, e2); throw e2 } throw e2 }
      this.end(c, st, ev)
      if (chosen.name === 'on-error-continue') { if (chosen.attrs.logException !== 'false') this.log(c, ev, 'ERROR', `${e.type}: ${e.description}`, chosen.path ?? ''); ev.error = prevErr; return }
      if (chosen.attrs.logException !== 'false') this.log(c, ev, 'ERROR', `${e.type}: ${e.description}`, chosen.path ?? '')
      throw e
    }
  }
  private flowErrorHandler(f: FlowDef): XNode | undefined {
    if (f.handler) return f.handler
    const g = this.app?.defaultHandler; return g ? this.app?.globalHandlers.get(g) : undefined
  }
  private runFlowBody(f: FlowDef, ev: Ev, c: Ctx, depth: number) {
    const saved = c.flow; c.flow = f.name
    try { if (f.kind === 'flow') this.handled(f.procs, this.flowErrorHandler(f), ev, c, f, depth); else this.exec(f.procs, ev, c, f, depth) }
    finally { c.flow = saved }
  }
  private copyEv(ev: Ev): Ev { return { payload: clone(ev.payload), mediaType: ev.mediaType, attributes: clone(ev.attributes), vars: clone(ev.vars), correlationId: ev.correlationId, error: ev.error, batch: ev.batch } }

  private run(n: XNode, ev: Ev, c: Ctx, flow: FlowDef, depth: number, st: Step) {
    const a = n.attrs
    switch (n.name) {
      case 'set-payload': {
        const v = this.expr(a.value ?? n.text.trim(), ev, c, n)
        ev.payload = v ?? null; ev.mediaType = typeof v === 'string' ? (a.mimeType ?? 'text/plain') : 'application/json'; break
      }
      case 'set-variable': ev.vars[a.variableName] = this.expr(a.value ?? n.text.trim(), ev, c, n) ?? null; break
      case 'remove-variable': delete ev.vars[a.variableName]; break
      case 'logger': { const m = this.expr(a.message, ev, c, n); this.log(c, ev, (a.level ?? 'INFO').toUpperCase(), ser(m), n.path ?? ''); break }
      case 'ee:transform': {
        const msg = n.children.find((x) => x.name === 'ee:message')
        const sp = msg?.children.find((x) => x.name === 'ee:set-payload')
        const out: { kind: string; name?: string; r: { value: unknown; mime: string; output: string } }[] = []
        if (sp) out.push({ kind: 'payload', r: this.dw(this.eeScript(sp.text.trim()), ev, c, sp) })
        const sa = msg?.children.find((x) => x.name === 'ee:set-attributes')
        if (sa) out.push({ kind: 'attributes', r: this.dw(this.eeScript(sa.text.trim()), ev, c, sa) })
        for (const v of n.children.find((x) => x.name === 'ee:variables')?.children ?? []) if (v.name === 'ee:set-variable') out.push({ kind: 'var', name: v.attrs.variableName, r: this.dw(this.eeScript(v.text.trim()), ev, c, v) })
        for (const o of out) {
          if (o.kind === 'payload') { if (/json/.test(o.r.mime)) { ev.payload = o.r.value; ev.mediaType = 'application/json'; ev.jsonText = typeof o.r.value === 'string' ? o.r.value : undefined } else { ev.payload = o.r.output; ev.mediaType = o.r.mime } }
          else if (o.kind === 'attributes') ev.attributes = o.r.value
          else ev.vars[o.name!] = /json/.test(o.r.mime) ? o.r.value : o.r.output
        }
        break
      }
      case 'flow-ref': {
        const t = this.app!.flows.get(a.name)
        if (!t) throw new MuleErr('MULE:UNKNOWN', `Flow '${a.name}' does not exist`)
        this.runFlowBody(t, ev, c, depth + 1); break
      }
      case 'choice': {
        let ran = false
        for (const w of n.children) {
          if (w.name === 'when') {
            const ws = this.begin(c, w, ev, depth + 1, flow.file)
            let v: unknown
            try { v = this.expr(w.attrs.expression, ev, c, w); if (typeof v !== 'boolean') throw new MuleErr('MULE:EXPRESSION', `The expression of a <when> must return true or false, but it returned ${v === null || v === undefined ? 'null' : typeof v}: ${w.attrs.expression}`) }
            catch (e) { if (e instanceof MuleErr) { this.fail(c, ws, ev, e); throw e } throw e }
            ws.note = v ? 'true: this branch runs' : 'false'; this.end(c, ws, ev)
            if (v) { this.exec(w.children, ev, c, flow, depth + 2); ran = true; break }
          } else if (w.name === 'otherwise') {
            const os = this.begin(c, w, ev, depth + 1, flow.file); os.note = 'no when matched'; this.exec(w.children, ev, c, flow, depth + 2); this.end(c, os, ev); ran = true
          }
        }
        if (!ran) st.note = 'no branch ran'
        break
      }
      case 'foreach': {
        const coll = a.collection !== undefined ? this.expr(a.collection, ev, c, n) : ev.payload
        const arr = typeof coll === 'string' && /json/.test(ev.mediaType) ? JSON.parse(coll) : coll
        if (!Array.isArray(arr)) throw new MuleErr('MULE:EXPRESSION', `foreach needs an array to iterate, but got ${arr === null ? 'null' : typeof arr}`)
        const orig = ev.payload, origType = ev.mediaType, counter = a.counterVariableName ?? 'counter'
        arr.forEach((item, i) => {
          ev.payload = item; ev.mediaType = typeof item === 'string' ? 'text/plain' : 'application/json'; ev.vars[counter] = i + 1
          const is = this.begin(c, n, ev, depth + 1, flow.file, 'foreach-item', `item ${i + 1} of ${arr.length}`); is.label = `item ${i + 1} of ${arr.length}`
          try { this.exec(n.children, ev, c, flow, depth + 2); this.end(c, is, ev) } catch (e) { if (e instanceof MuleErr) { this.fail(c, is, ev, e); ev.payload = orig; throw e } throw e }
        })
        ev.payload = orig; ev.mediaType = origType; st.note = `${arr.length} item${arr.length === 1 ? '' : 's'}`; break
      }
      case 'scatter-gather': {
        const routes = n.children.filter((r) => r.name === 'route')
        const results: { payload: unknown; attributes: unknown }[] = [], errs: { i: number; e: MuleErr }[] = [], routeVars: Record<string, unknown>[] = []
        routes.forEach((r, i) => {
          const re = this.copyEv(ev), rs = this.begin(c, r, re, depth + 1, flow.file, 'route', `route ${i + 1} of ${routes.length}, a copy of the event`); rs.label = `route ${i + 1}`
          try { this.exec(r.children, re, c, flow, depth + 2); this.end(c, rs, re); results[i] = { payload: re.payload, attributes: re.attributes }; routeVars.push(re.vars) }
          catch (e) { if (e instanceof MuleErr) { this.fail(c, rs, re, e); errs.push({ i, e }) } else throw e }
        })
        if (errs.length) throw new MuleErr('MULE:COMPOSITE_ROUTING', `Exception(s) were found for route(s): ${errs.map((x) => `${x.i}: ${x.e.description}`).join('; ')}`, errs.map((x) => x.e))
        // Variable propagation (docs: scatter-gather-concept): every route starts from the same variables; a variable added or
        // changed by exactly one route keeps that route's value; one changed by several routes becomes a list of their values.
        const changed: Record<string, unknown[]> = {}
        for (const rv of routeVars) for (const [k, v] of Object.entries(rv)) if (JSON.stringify(v) !== JSON.stringify(ev.vars[k])) (changed[k] ??= []).push(v)
        for (const [k, vals] of Object.entries(changed)) ev.vars[k] = vals.length === 1 ? vals[0] : vals
        ev.payload = results; ev.mediaType = 'application/json'; break
      }
      case 'first-successful': {
        const routes = n.children.filter((r) => r.name === 'route'); let last: MuleErr | null = null
        for (const [i, r] of routes.entries()) {
          const re = this.copyEv(ev), rs = this.begin(c, r, re, depth + 1, flow.file, 'route', `try route ${i + 1}`); rs.label = `route ${i + 1}`
          try { this.exec(r.children, re, c, flow, depth + 2); this.end(c, rs, re); ev.payload = re.payload; ev.mediaType = re.mediaType; ev.vars = re.vars; last = null; break }
          catch (e) { if (e instanceof MuleErr) { this.fail(c, rs, re, e); last = e } else throw e }
        }
        if (last) throw last
        break
      }
      case 'try': this.handled(n.children.filter((k) => k.name !== 'error-handler'), n.children.find((k) => k.name === 'error-handler'), ev, c, flow, depth + 1); break
      case 'raise-error': throw new MuleErr(normType(a.type), ser(this.expr(a.description, ev, c, n) ?? a.type))
      case 'async': {
        const copy = this.copyEv(ev); st.note = 'scheduled; the flow does not wait'
        c.deferred.push(() => {
          const saved = c.thread; c.thread = 'async'
          const as = this.begin(c, n, copy, depth + 1, flow.file, 'async-run', 'runs after the response, on another thread'); as.label = 'async scope runs'
          try { this.exec(n.children, copy, c, flow, depth + 2); this.end(c, as, copy) } catch (e) { if (e instanceof MuleErr) { this.fail(c, as, copy, e); this.log(c, copy, 'ERROR', `Error inside async (nobody is waiting for it): ${e.description}`, n.path ?? '') } else throw e }
          c.thread = saved
        }); break
      }
      case 'until-successful': {
        const max = Number(a.maxRetries ?? 5), delay = Number(a.millisBetweenRetries ?? 60000)
        let last: MuleErr | null = null
        for (let i = 0; i <= max; i++) {
          const re = this.copyEv(ev), rs = this.begin(c, n, re, depth + 1, flow.file, 'attempt', `attempt ${i + 1} of ${max + 1}`); rs.label = `attempt ${i + 1}`
          try { this.exec(n.children, re, c, flow, depth + 2); this.end(c, rs, re); ev.payload = re.payload; ev.mediaType = re.mediaType; ev.attributes = re.attributes; ev.vars = re.vars; last = null; break }
          catch (e) { if (e instanceof MuleErr) { this.fail(c, rs, re, e); last = e; if (i < max) { c.ms += delay; this.log(c, ev, 'WARN', `Attempt ${i + 1} failed (${e.type}). Retrying in ${delay} ms`, n.path ?? '') } } else throw e }
        }
        if (last) throw new MuleErr('MULE:RETRY_EXHAUSTED', "'until-successful' retries exhausted", [last]) // docs: until-successful-scope; 1 try + maxRetries retries
        break
      }
      case 'http:request': this.httpRequest(n, ev, c); break
      case 'os:store': {
        const key = ser(this.expr(a.key, ev, c, n))
        if (a.failIfPresent === 'true' && this.os.has(key)) throw new MuleErr('OS:KEY_ALREADY_EXISTS', `The key '${key}' already exists in the object store`)
        const vn = n.children.find((x) => x.name === 'os:value')
        const val = vn ? this.exprText(vn, ev, c) : ev.payload
        // docs (object-store-to-store-and-retrieve): null cannot be stored; OS:NULL_VALUE unless failOnNullValue="false", which does nothing
        if (val === null || val === undefined) { if (a.failOnNullValue === 'false') break; throw new MuleErr('OS:NULL_VALUE', `Cannot store a null value under the key '${key}'`) }
        this.os.set(key, clone(val)); break
      }
      case 'db:select': case 'db:insert': case 'db:update': case 'db:delete': case 'db:bulk-insert': case 'db:bulk-update': case 'db:bulk-delete': this.dbOp(n, ev, c, st); break
      case 'batch:job': this.batchJob(n, ev, c, flow, depth, st); break
      case 'apikit:router': this.apikitRoute(n, ev, c, flow, depth, st); break
      case 'anypoint-mq:publish': {
        const dest = ser(this.expr(a.destination, ev, c, n))
        const bn = n.children.find((x) => x.name === 'anypoint-mq:body'), pn = n.children.find((x) => x.name === 'anypoint-mq:user-properties')
        const body = bn ? this.exprText(bn, ev, c) : ev.payload
        const props = (pn ? this.exprText(pn, ev, c) : {}) as Record<string, unknown>
        const quoted = isJsonText(body, ev)
        const text = quoted ? JSON.stringify(body) : typeof body === 'string' ? body : body === null || body === undefined ? '' : JSON.stringify(body)
        const ct = quoted ? 'application/json' : bn ? (typeof body === 'string' ? 'text/plain' : 'application/json') : ev.mediaType
        const id = this.mq(() => this.broker.publish(dest, text, ct, props && typeof props === 'object' ? props : {}, a.messageGroupId ? ser(this.expr(a.messageGroupId, ev, c, n)) : undefined, a.messageId ? ser(this.expr(a.messageId, ev, c, n)) : undefined))
        this.log(c, ev, 'INFO', `Published message ${id} to the queue '${dest}'`, n.path ?? '')
        ev.attributes = { messageId: id }; break // an operation replaces the attributes; the payload stays
      }
      case 'anypoint-mq:ack': case 'anypoint-mq:nack': {
        const tok = ser(this.expr(a.ackToken, ev, c, n))
        this.mq(() => (n.name === 'anypoint-mq:ack' ? this.broker.ack(tok) : this.broker.nack(tok)))
        this.log(c, ev, 'INFO', `${n.name === 'anypoint-mq:ack' ? 'Acknowledged' : 'Not acknowledged'} the message with ackToken ${tok}`, n.path ?? ''); break
      }
      case 'os:retrieve': {
        const key = ser(this.expr(a.key, ev, c, n)); let v: unknown
        if (this.os.has(key)) v = clone(this.os.get(key))
        else { const d = n.children.find((x) => x.name === 'os:default-value'); if (!d) throw new MuleErr('OS:KEY_NOT_FOUND', `The key '${key}' does not exist in the object store`); v = this.exprText(d, ev, c) }
        if (a.target) ev.vars[a.target] = v ?? null; else { ev.payload = v ?? null; ev.mediaType = typeof v === 'string' ? 'text/plain' : 'application/json' }
        break
      }
      case 'os:contains': { const has = this.os.has(ser(this.expr(a.key, ev, c, n))); if (a.target) ev.vars[a.target] = has; else { ev.payload = has; ev.mediaType = 'application/json' } break }
      case 'os:remove': { const key = ser(this.expr(a.key, ev, c, n)); if (!this.os.has(key)) throw new MuleErr('OS:KEY_NOT_FOUND', `The key '${key}' does not exist in the object store`); this.os.delete(key); break }
      case 'file:read': {
        const p = this.filePath(n, ser(this.expr(a.path, ev, c, n))), t = this.server.read(p)
        if (t === null) throw new MuleErr('FILE:ILLEGAL_PATH', `The file '${p}' does not exist`) // docs: file-read, a missing file throws FILE:ILLEGAL_PATH
        ev.payload = t; ev.mediaType = mimeOf(p); ev.attributes = { fileName: base(p), path: p, size: t.length }; break
      }
      case 'file:write': {
        const p = this.filePath(n, ser(this.expr(a.path, ev, c, n))), cn = n.children.find((x) => x.name === 'file:content')
        const out = cn ? this.exprText(cn, ev, c) : ev.payload
        const content = isJsonText(out, ev) ? JSON.stringify(out) : ser(out)
        this.server.write(p, a.mode === 'APPEND' ? (this.server.read(p) ?? '') + content : content); break
      }
      case 'file:move': {
        const from = this.filePath(n, ser(this.expr(a.sourcePath, ev, c, n))), to = this.filePath(n, ser(this.expr(a.targetPath, ev, c, n)))
        if (!this.server.exists(from)) throw new MuleErr('FILE:ILLEGAL_PATH', `The file '${from}' does not exist`)
        const dest = this.server.isDir(to) ? join(to, base(from)) : to
        this.server.mv(from, dest); break
      }
      case 'file:delete': { const p = this.filePath(n, ser(this.expr(a.path, ev, c, n))); if (!this.server.rm(p, true)) throw new MuleErr('FILE:ILLEGAL_PATH', `The file '${p}' does not exist`); break }
      default: break   // containers and config elements are handled by their parents
    }
  }
  private filePath(n: XNode, p: string) { const wd = this.app?.fileCfgs.get(n.attrs['config-ref'] ?? '') ?? '/'; return norm(p, wd) }

  private httpRequest(n: XNode, ev: Ev, c: Ctx) {
    const a = n.attrs, app = this.app!
    const method = (a.method ?? 'GET').toUpperCase()
    let host = 'localhost', port = 80, basePath = ''
    if (a.url) { const m = /^https?:\/\/([^/:]+)(?::(\d+))?(\/.*)?$/.exec(a.url); if (m) { host = m[1]; port = Number(m[2] ?? 80); basePath = m[3] ?? '' } }
    else { const cfg = app.requests.get(a['config-ref'])!; host = cfg.host; port = cfg.port; basePath = cfg.basePath }
    let path = String(this.expr(a.path ?? '', ev, c, n) ?? '')
    const child = (nm: string) => n.children.find((x) => x.name === nm)
    const up = this.exprText(child('http:uri-params'), ev, c) as Record<string, unknown> | undefined
    if (up) path = path.replace(/\{([^}]+)\}/g, (_, k: string) => encodeURIComponent(ser(up[k])))
    const qp = this.exprText(child('http:query-params'), ev, c) as Record<string, unknown> | undefined
    const headers = (this.exprText(child('http:headers'), ev, c) ?? {}) as Record<string, string>
    const bodyNode = child('http:body')
    let body: unknown = bodyNode ? this.exprText(bodyNode, ev, c) : (['POST', 'PUT', 'PATCH'].includes(method) ? ev.payload : null)
    if (typeof body === 'string' && /json/.test(ev.mediaType) && !bodyNode) { try { body = JSON.parse(body) } catch { /* keep */ } }
    const fullPath = (basePath + path).replace(/\/{2,}/g, '/')
    const query: Record<string, string> = {}; if (qp) for (const [k, v] of Object.entries(qp)) query[k] = ser(v)
    const qs = Object.keys(query).length ? '?' + Object.entries(query).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&') : ''
    const url = `http://${host}:${port}${fullPath}${qs}`
    const mapErr = (e: MuleErr): MuleErr => { for (const m of n.children.filter((x) => x.name === 'error-mapping')) { const src = m.attrs.sourceType ? normType(m.attrs.sourceType) : 'ANY'; if (chain(e.type).includes(src)) return new MuleErr(normType(m.attrs.targetType), e.description, [e]) } return e }
    const svc = this.systems.find((s) => s.host === host && s.port === port)
    const fail = (e: MuleErr, status = 0, ms = 1): never => { c.net.push({ system: svc?.id ?? `${host}:${port}`, method, url, status, ms }); throw mapErr(e) }
    if (!svc || !svc.up) fail(new MuleErr('HTTP:CONNECTIVITY', `HTTP ${method} on resource '${url}' failed: Connection refused (${svc ? `${svc.name} is down` : `nothing is listening on ${host}:${port}`}).`), 0, 1)
    // docs (HTTP connector reference, Response Timeout): how long the request waits for the response; if it is not set the connector uses defaultResponseTimeout, 10000 ms unless the global configuration sets another value (the simulator has no global configuration and no responseTimeout on <http:request-config>)
    const waitMs = a.responseTimeout !== undefined ? Number(a.responseTimeout) : 10000
    if (svc!.slow) { c.ms += waitMs; fail(new MuleErr('HTTP:TIMEOUT', `HTTP ${method} on resource '${url}' failed: Response timeout of ${waitMs} ms exceeded.`), 0, waitMs) }
    svc!.calls++
    let res: { status: number; body: unknown; headers?: Record<string, string> }
    if (svc!.failNext > 0) { svc!.failNext--; res = { status: 503, body: { message: 'Service temporarily unavailable' } } }
    else res = svc!.handle({ method, path: fullPath, query, headers, body } as HttpReq, svc!)
    c.ms += 40
    svc!.log.push({ at: this.clock++, method, path: fullPath + qs, status: res.status })
    if (res.status >= 400) {
      const known = STATUS[res.status]
      // fail() records the call in net, so it is recorded here only once
      fail(known ? new MuleErr(`HTTP:${known[0]}`, `HTTP ${method} on resource '${url}' failed: ${known[1]} (${res.status}).`) : new MuleErr('MULE:UNKNOWN', `HTTP ${method} on resource '${url}' failed with status ${res.status}.`), res.status, 40)
    }
    c.net.push({ system: svc!.id, method, url, status: res.status, ms: 40 })
    const resp: Ev = { ...ev, payload: res.body, mediaType: 'application/json', attributes: { statusCode: res.status, reasonPhrase: REASON[res.status] ?? '', headers: { 'content-type': 'application/json', ...(res.headers ?? {}) } }, vars: ev.vars }
    if (a.target) ev.vars[a.target] = a.targetValue ? this.expr(a.targetValue, resp, c, n) : res.body // docs (Enrich Data with Target Variables): targetValue defaults to the payload; #[message] keeps the attributes too
    else { ev.payload = res.body; ev.mediaType = 'application/json'; ev.attributes = resp.attributes }
  }

  // ---- entry points
  private result(c: Ctx, ev: Ev, err?: MuleErr): RunResult {
    while (c.deferred.length) c.deferred.shift()!()
    return { steps: c.steps, logs: c.logs, net: c.net, ms: c.ms, flow: c.flow, ok: !err, error: err ? { type: err.type, description: err.description } : undefined }
  }

  /** Sends an HTTP request to the deployed application's listeners. */
  request(req: { method: string; path: string; query?: Record<string, string>; headers?: Record<string, string>; body?: string; port?: number }): HttpResult {
    const empty = (status: number, body: string): HttpResult => ({ status, headers: { 'content-type': 'application/json' }, body, steps: [], logs: [], net: [], ms: 0, flow: '', ok: status < 400 })
    const app = this.app
    if (this.state !== 'STARTED' || !app) return empty(0, 'curl: (7) Failed to connect to localhost port 8081: Connection refused. Deploy the application first.')
    const method = req.method.toUpperCase(), headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(req.headers ?? {})) headers[k.toLowerCase()] = v
    let hit: { f: FlowDef; params: Record<string, string>; cfg: Conn } | null = null, methodMismatch = false
    for (const f of app.flows.values()) {
      const s = f.source; if (s?.name !== 'http:listener') continue
      const cfg = app.listeners.get(s.attrs['config-ref']); if (!cfg || cfg.port !== (req.port ?? 8081)) continue
      const tpl = (cfg.basePath + s.attrs.path).replace(/\/{2,}/g, '/').split('/').filter(Boolean), got = req.path.split('/').filter(Boolean)
      const params: Record<string, string> = {}; let ok = true
      for (let i = 0; i < tpl.length; i++) {
        if (tpl[i] === '*') { ok = true; break }
        if (i >= got.length) { ok = false; break }
        if (/^\{.+\}$/.test(tpl[i])) params[tpl[i].slice(1, -1)] = decodeURIComponent(got[i]); else if (tpl[i] !== got[i]) { ok = false; break }
        if (i === tpl.length - 1 && got.length > tpl.length) ok = false
      }
      if (!ok) continue
      const allowed = (s.attrs.allowedMethods ?? '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean)
      if (allowed.length && !allowed.includes(method)) { methodMismatch = true; continue }
      hit = { f, params, cfg }; break
    }
    if (!hit) return empty(methodMismatch ? 405 : 404, JSON.stringify({ message: methodMismatch ? `Method ${method} is not allowed for ${req.path}` : `No listener for endpoint: ${req.path}` }))
    const { f, params } = hit
    const ct = headers['content-type'] ?? ''
    let payload: unknown = req.body ?? null
    if (typeof payload === 'string' && /json/.test(ct)) { try { payload = JSON.parse(payload) } catch { return empty(400, JSON.stringify({ message: 'The request body is not valid JSON' })) } }
    const query = req.query ?? {}
    const qs = Object.keys(query).length ? '?' + Object.entries(query).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&') : ''
    const ev: Ev = {
      payload, mediaType: ct || (payload === null ? 'application/java' : 'text/plain'), vars: {}, correlationId: headers['x-correlation-id'] ?? newId() + '-' + newId(),
      attributes: { method, requestPath: req.path, requestUri: req.path + qs, queryString: qs.slice(1), uriParams: params, queryParams: query, headers, version: 'HTTP/1.1', scheme: 'http', remoteAddress: '/127.0.0.1:52144', localAddress: `localhost/127.0.0.1:${hit.cfg.port}` },
    }
    const c = new Ctx(this, f.name)
    const src = this.begin(c, f.source!, ev, 0, f.file, 'http:listener', 'request received'); src.label = `http:listener ${method} ${req.path}`; this.end(c, src, ev)
    // API Manager policies run in front of the flow, exactly because the flow knows nothing about them
    let policyHeaders: Record<string, string> = {}
    if (this.pairedApi && app.autodiscovery?.flowRef === f.name) {
      const enf = this.apim.enforce(this.pairedApi, headers), api = this.apim.apis.get(this.pairedApi)
      const st = this.begin(c, f.source!, ev, 0, f.file, 'api-manager:policies', `${api?.policies.length ?? 0} policies applied`)
      st.label = enf.allowed ? 'API Manager policies: request allowed' : `API Manager policy ${enf.policy}: rejected with ${enf.status}`; this.end(c, st, ev)
      policyHeaders = enf.headers
      if (!enf.allowed) {
        this.log(c, ev, 'WARN', `API Manager policy '${enf.policy}' rejected the request: ${enf.reason}`, f.name)
        const r = this.result(c, ev)
        return { ...r, status: enf.status, headers: { 'content-type': 'text/plain', ...enf.headers }, body: enf.body, logs: c.logs, ok: false }
      }
    }
    let err: MuleErr | undefined
    try { this.runFlowBody(f, ev, c, 0) } catch (e) { if (e instanceof MuleErr) err = e; else throw e }
    const lst = f.source!
    const respNode = lst.children.find((x) => x.name === (err ? 'http:error-response' : 'http:response'))
    if (err) ev.error = err
    // docs (error-handling): with no custom response the listener's default error response returns error.description as the body
    let status = err ? 500 : 200, body: unknown = err ? err.description : ev.payload, hdrs: Record<string, unknown> = {}
    try {
      if (respNode) {
        if (respNode.attrs.statusCode !== undefined) status = Number(this.expr(respNode.attrs.statusCode, ev, c, respNode))
        const bn = respNode.children.find((x) => x.name === 'http:body'); if (bn) body = this.exprText(bn, ev, c)
        const hn = respNode.children.find((x) => x.name === 'http:headers'); if (hn) hdrs = (this.exprText(hn, ev, c) ?? {}) as Record<string, unknown>
      }
    } catch (e) { if (e instanceof MuleErr) { status = 500; body = { message: e.description } } else throw e }
    const text = !err && isJsonText(body, ev) ? JSON.stringify(body) : typeof body === 'string' ? body : body === null || body === undefined ? '' : JSON.stringify(body)
    const resHeaders: Record<string, string> = { 'content-type': typeof body === 'string' ? (ev.mediaType.startsWith('application/') || ev.mediaType.startsWith('text/') ? ev.mediaType : 'text/plain') : 'application/json', 'content-length': String(text.length), 'x-correlation-id': ev.correlationId }
    for (const [k, v] of Object.entries(hdrs)) resHeaders[k.toLowerCase()] = ser(v)
    Object.assign(resHeaders, policyHeaders)
    const r = this.result(c, ev, err)
    this.log(c, ev, err ? 'WARN' : 'INFO', `${method} ${req.path} → ${status} in ${c.ms} ms`, f.name)
    const out = { ...r, status, headers: resHeaders, body: text, logs: c.logs }
    this.pump()
    return out
  }

  /**
   * Database connector. Docs (db-connector reference): select -> Array of Object; insert/update -> Statement Result {affectedRows, generatedKeys};
   * bulk operations take a list of maps in <db:bulk-input-parameters> and return an Array of Number; a bulk failure throws one error. `target` stores the output in a variable.
   */
  /**
   * APIkit router (docs, APIkit 4: scaffolding reference, error handling reference, module reference). It checks the request against the API
   * definition BEFORE the implementation flow runs and sends it to the flow named `action:\resource:config-name` (or to an <apikit:flow-mapping>).
   * Errors: APIKIT:NOT_FOUND, METHOD_NOT_ALLOWED, UNSUPPORTED_MEDIA_TYPE, BAD_REQUEST and, when no flow exists for the resource, NOT_IMPLEMENTED.
   * The router raises the error; the HTTP status comes only from the main flow's error handler (the router sets none).
   */
  private apikitRoute(n: XNode, ev: Ev, c: Ctx, flow: FlowDef, depth: number, st: Step) {
    const cfg = this.app!.apikit.get(n.attrs['config-ref'])!
    if (!cfg.api) throw new MuleErr('MULE:UNKNOWN', `The API definition '${cfg.apiFile}' could not be loaded`)
    const att = ev.attributes as { method: string; requestPath: string; queryParams: Record<string, string>; headers: Record<string, string> }
    const lc = flow.source ? this.app!.listeners.get(flow.source.attrs['config-ref']) : undefined
    const prefix = ((lc?.basePath ?? '') + (flow.source?.attrs.path ?? '')).replace(/\/\*$/, '').replace(/\/{2,}/g, '/').replace(/\/$/, '')
    let rel = att.requestPath.replace(/\/{2,}/g, '/'); if (prefix && rel.startsWith(prefix)) rel = rel.slice(prefix.length)
    const segs = rel.split('/').filter(Boolean); rel = '/' + segs.join('/')
    const method = att.method.toLowerCase(), ct = (att.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
    const reject = (type: string, description: string, why: string): never => {
      st.note = `rejected: ${why}`; this.log(c, ev, 'WARN', `APIkit router: ${why}`, n.path ?? ''); throw new MuleErr(type, description)
    }
    const res = cfg.api.resources.get(rel)
    if (!res || res.methods.size === 0) reject('APIKIT:NOT_FOUND', 'Resource not found', `${rel} is not a resource of ${cfg.apiFile}`)
    const m = res!.methods.get(method)
    if (!m) reject('APIKIT:METHOD_NOT_ALLOWED', 'Method not allowed', `${method.toUpperCase()} ${rel} is not defined; the API defines ${[...res!.methods.keys()].map((x) => x.toUpperCase()).join(', ')}`)
    if (m!.bodyTypes.length && ct && !m!.bodyTypes.includes(ct)) reject('APIKIT:UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type', `${method.toUpperCase()} ${rel} accepts ${m!.bodyTypes.join(', ')}, not ${ct}`)
    for (const q of m!.query) if (q.required && !(q.name in att.queryParams)) reject('APIKIT:BAD_REQUEST', 'Bad request', `the required query parameter '${q.name}' is missing`)
    // the flow: an explicit mapping wins, then the naming convention action:\resource:config-name (docs: scaffolding reference)
    const mapped = cfg.mappings.find((x) => x.resource === rel && x.action === method && (!x.contentType || x.contentType === ct))
    const expected = `${method}:\\${segs.join('\\')}:${cfg.name}`
    const target = mapped ? this.app!.flows.get(mapped.flowRef) : this.app!.flows.get(expected)
    if (!target) reject('APIKIT:NOT_IMPLEMENTED', 'Not implemented', `no flow for ${method.toUpperCase()} ${rel}: looked for a flow named '${expected}'${cfg.mappings.length ? ' and an <apikit:flow-mapping>' : ''}`)
    if (!(cfg.outName in ev.vars)) ev.vars[cfg.outName] = {} // docs: the router creates the outbound headers map and the status variable
    st.note = `${method.toUpperCase()} ${rel} → flow ${target!.name}`
    this.runFlowBody(target!, ev, c, depth + 1)
  }

  private dbOp(n: XNode, ev: Ev, c: Ctx, st: Step) {
    const a = n.attrs, bulk = n.name.startsWith('db:bulk-'), isSelect = n.name === 'db:select'
    const sql = this.exprText(n.children.find((x) => x.name === 'db:sql'), ev, c)
    if (typeof sql !== 'string') throw new MuleErr('MULE:EXPRESSION', `The SQL of <${n.name}> must evaluate to a string, but it is ${sql === null || sql === undefined ? 'null' : typeof sql}`)
    const pn = n.children.find((x) => x.name === (bulk ? 'db:bulk-input-parameters' : 'db:input-parameters'))
    const given = pn ? this.exprText(pn, ev, c) : undefined
    const kind = (v: unknown) => (v === null || v === undefined ? 'null' : Array.isArray(v) ? 'a list' : typeof v === 'object' ? 'an object' : typeof v)
    const wrap = <T,>(f: () => T): T => { try { return f() } catch (e) { if (e instanceof DbError) throw new MuleErr(e.type, e.message); throw e } }
    // simplification: the docs do not say what a mismatched statement does, so the simulator names the mistake instead of guessing
    const verb = (/^\s*(\w+)/.exec(sql)?.[1] ?? '').toUpperCase()
    if (['SELECT', 'INSERT', 'UPDATE', 'DELETE'].includes(verb) && isSelect !== (verb === 'SELECT')) throw new MuleErr('DB:QUERY_EXECUTION', isSelect ? `<db:select> needs a SELECT statement. Use <db:insert>, <db:update> or <db:delete> for ${verb}.` : `<${n.name}> cannot run a SELECT statement. Use <db:select>.`)
    let out: unknown
    if (bulk) {
      if (!Array.isArray(given)) throw new MuleErr('MULE:EXPRESSION', `<${n.name}> needs <db:bulk-input-parameters> to be a list of objects, one per row, for example #[payload]; it received ${kind(given)}`)
      // docs: when one row fails the connector throws a single error, and it is up to the driver to stop or to carry on with the other rows.
      // simplification: the simulator stops at the first failing row and keeps the rows before it (the other driver behaviour is not modelled)
      out = wrap(() => given.map((r) => Number(this.db.run(sql, (r ?? {}) as DbRow))))
      const counts = out as number[]; st.note = `${counts.length} statement${counts.length === 1 ? '' : 's'}, ${counts.reduce((x, y) => x + y, 0)} row${counts.reduce((x, y) => x + y, 0) === 1 ? '' : 's'} affected`
    } else {
      if (given !== undefined && given !== null && (typeof given !== 'object' || Array.isArray(given))) throw new MuleErr('MULE:EXPRESSION', `<db:input-parameters> of <${n.name}> must be an object such as #[{ id: payload.id }]; it is ${kind(given)}`)
      const r = wrap(() => this.db.run(sql, (given ?? {}) as DbRow))
      if (isSelect && a.maxRows !== undefined) {
        // docs (Query a Database): Max rows limits how many rows the select returns. Simplification: whole numbers from 1 up (the docs do not say what 0 means)
        const m = Number(this.expr(a.maxRows, ev, c, n))
        if (!Number.isInteger(m) || m < 1) throw new MuleErr('MULE:EXPRESSION', `maxRows of <db:select> must be a whole number of at least 1, but it is ${a.maxRows}`)
        out = (r as DbRow[]).slice(0, m)
        st.note = `${(out as DbRow[]).length} of ${(r as DbRow[]).length} rows (maxRows ${m})`
      } else if (isSelect) { out = r; st.note = `${(r as DbRow[]).length} row${(r as DbRow[]).length === 1 ? '' : 's'}` }
      else { out = { affectedRows: r, generatedKeys: {} }; st.note = `${r} row${r === 1 ? '' : 's'} affected` }
    }
    if (a.target) ev.vars[a.target] = out; else { ev.payload = out; ev.mediaType = 'application/json' }
  }
  /**
   * Batch job. Docs (Batch Processing, Batch Job Phases, Batch Component Reference, Handling Errors During Batch Job): the job splits its input into records
   * (Load and Dispatch), runs them through the steps (Process), then reports (On Complete). The flow does not wait: it carries on with the variables it had.
   * Simplifications, all in the Guide: arrays only, one record at a time and one step after the other (the real engine works on blocks in parallel), a trace of the first records only.
   */
  private batchJob(n: XNode, ev: Ev, c: Ctx, flow: FlowDef, depth: number, st: Step) {
    const a = n.attrs, name = a.jobName ?? a.name ?? 'Batch_Job'
    const input = this.bindings(ev, c).payload
    if (!Array.isArray(input)) {
      const kind = input === null || input === undefined ? 'Null' : typeof input === 'string' ? 'String' : typeof input === 'number' ? 'Number' : typeof input === 'boolean' ? 'Boolean' : 'Object'
      throw new MuleErr('MULE:EXPRESSION', kind === 'Object'
        ? 'The simulator splits arrays only, and the payload of this <batch:job> is an object. Wrap it in a list (the real job also accepts other iterables and XML).'
        : `"Expecting Array or Object but got ${kind}." evaluating expression: "payload".`)
    }
    const raw = a.jobInstanceId !== undefined ? this.expr(a.jobInstanceId, ev, c, n) : undefined
    const id = raw !== undefined && raw !== null ? String(raw) : `00000000-0000-4000-8000-${String(++this.batchSeq).padStart(12, '0')}`
    if (this.batchIds.has(`${name}|${id}`)) throw new MuleErr('MULE:BATCH', `Batch Job '${name}' already has an instance with id '${id}'`)
    this.batchIds.add(`${name}|${id}`)
    const records: BatchRecord[] = input.map((p) => ({ payload: clone(p), vars: clone(ev.vars), failures: {}, counted: false, stepsDone: 0 }))
    const inputVars = clone(ev.vars), snapEv = this.copyEv(ev)
    c.deferred.push(() => this.batchInstance(n, name, id, records, inputVars, snapEv, c, flow, depth))
    // docs: only a target variable keeps the input; the flow goes on with the variables it had before the job
    if (a.target) ev.vars[a.target] = clone(input)
    ev.payload = null // unverified: the docs say the input payload is not available after the job without a target, not what the payload is
    st.note = `instance ${id.slice(0, 8)}…: ${records.length} record${records.length === 1 ? '' : 's'} queued; the flow does not wait`
  }
  private batchInstance(n: XNode, name: string, id: string, records: BatchRecord[], inputVars: Record<string, unknown>, ev: Ev, c: Ctx, flow: FlowDef, depth: number) {
    const a = n.attrs, maxFailed = a.maxFailedRecords === undefined ? 0 : Number(a.maxFailedRecords)
    const steps = n.children.find((x) => x.name === 'batch:process-records')?.children.filter((x) => x.name === 'batch:step') ?? []
    const onComplete = n.children.find((x) => x.name === 'batch:on-complete')
    const saved = c.thread; c.thread = 'batch'
    const mk = (payload: unknown, vars: Record<string, unknown>, batch?: BatchRecord): Ev => ({ payload, mediaType: 'application/json', attributes: null, vars, correlationId: ev.correlationId, batch })
    const instEv = mk(null, { ...clone(inputVars), batchJobInstanceId: id })
    const inst = this.begin(c, n, instEv, depth + 1, flow.file, 'batch-instance', `instance ${id}: ${records.length} record${records.length === 1 ? '' : 's'}, ${steps.length} step${steps.length === 1 ? '' : 's'}; runs after the response, on another thread`)
    inst.label = `batch instance ${id.slice(0, 8)}…`
    const ENGINE = 'com.mulesoft.mule.runtime.module.batch.internal.DefaultBatchEngine', STEPCLS = 'com.mulesoft.mule.runtime.module.batch.internal.DefaultBatchStep'
    let failed = 0, stopped = false
    const counts = new Map<string, number>(), logged = new Set<string>()
    const fail = (rec: BatchRecord, step: string, e: MuleErr, node: XNode) => {
      // docs (Batch Errors): a failed record keeps a BatchError per step it failed in
      rec.failures[step] = { ...(errObj(e) as object), failingComponent: node.path ?? node.name, dslSource: null, errorMessage: null, failureDuringHandling: null, stackTrace: '' }
      if (!rec.counted) { rec.counted = true; failed++ }
      const key = `${e.type}|${step}`; counts.set(key, (counts.get(key) ?? 0) + 1)
      if (!logged.has(key)) {
        logged.add(key)
        this.log(c, ev, 'INFO', `Found error processing record on step '${step}' for job instance '${id}' of job '${name}'.\n\nThis is the first record to show this error on this step for this job instance. Subsequent records with the same failures will not be logged for performance and log readability reasons:\n${e.type}: ${e.description}`, STEPCLS)
      }
      // docs: the default maxFailedRecords is 0 (stop at the first failed record); -1 never stops. The reference says "exceeds", the error-handling page says "ten failed records" with a limit of 10; the simulator stops when the limit is reached
      if (maxFailed >= 0 && !stopped && failed >= Math.max(maxFailed, 1)) {
        stopped = true
        this.log(c, ev, 'INFO', `instance '${id}' of job '${name}' has reached the max allowed number of failed records. Record will be added to failed list and the instance will be removed from execution pool.`, ENGINE)
        this.log(c, ev, 'INFO', `instance ${id} of job ${name} has been stopped. Instance status is FAILED_PROCESS_RECORDS`, ENGINE)
        inst.note = `stopped: reached maxFailedRecords, status FAILED_PROCESS_RECORDS`
      }
    }
    for (const [si, step] of steps.entries()) {
      if (stopped) break
      const sname = step.attrs.name ?? (si === 0 ? 'Batch_Step' : `Batch_Step${si}`), policy = step.attrs.acceptPolicy ?? 'NO_FAILURES'
      const ss = this.begin(c, step, instEv, depth + 2, flow.file, 'batch-step', undefined); ss.label = `batch step ${sname}`
      const agg = step.children.find((x) => x.name === 'batch:aggregator'), procs = step.children.filter((x) => x.name !== 'batch:aggregator')
      const passed: BatchRecord[] = [], reached: BatchRecord[] = []; let accepted = 0, shown = 0
      for (const rec of records) {
        if (stopped) break
        reached.push(rec)
        const hasFail = Object.keys(rec.failures).length > 0
        if ((policy === 'NO_FAILURES' && hasFail) || (policy === 'ONLY_FAILURES' && !hasFail)) continue // docs: acceptPolicy is checked before acceptExpression
        // the step works on a copy, so a record that fails keeps what it had when it entered the step (unverified: the docs do not say)
        const rev = mk(clone(rec.payload), clone(rec.vars), rec)
        if (step.attrs.acceptExpression !== undefined) {
          try {
            const ok = this.expr(step.attrs.acceptExpression, rev, c, step)
            if (typeof ok !== 'boolean') throw new MuleErr('MULE:EXPRESSION', `acceptExpression must return true or false, but it returned ${ok === null || ok === undefined ? 'null' : typeof ok}: ${step.attrs.acceptExpression}`)
            if (!ok) continue
          } catch (e) { if (e instanceof MuleErr) { fail(rec, sname, e, step); continue } throw e }
        }
        accepted++
        const keep = c.steps, show = shown < 2; if (show) shown++; else c.steps = [] // the trace shows the first two records of each step
        try { this.exec(procs, rev, c, flow, depth + 3); rec.payload = rev.payload; rec.vars = rev.vars; passed.push(rec) }
        catch (e) { if (!(e instanceof MuleErr)) throw e; fail(rec, sname, e, step) }
        finally { c.steps = keep }
      }
      if (agg && !stopped) {
        // docs: size pulls arrays of a fixed size (the last one may be smaller); streaming hands over every record of the instance. Changes made in an aggregator do not reach later steps
        const chunks: BatchRecord[][] = []
        if (agg.attrs.streaming === 'true') { if (passed.length) chunks.push(passed) } else { const sz = Number(agg.attrs.size ?? 1); for (let i = 0; i < passed.length; i += sz) chunks.push(passed.slice(i, i + sz)) }
        chunks.forEach((chunk, ci) => {
          if (stopped) return
          const aev = mk(chunk.map((r) => clone(r.payload)), clone(instEv.vars))
          const keep = c.steps, show = ci < 2; if (!show) c.steps = []
          const as = this.begin(c, agg, aev, depth + 3, flow.file, 'batch-aggregator', `${chunk.length} record${chunk.length === 1 ? '' : 's'} in one array`); as.label = 'batch aggregator'
          try { this.exec(agg.children, aev, c, flow, depth + 4); this.end(c, as, aev) }
          catch (e) { if (!(e instanceof MuleErr)) throw e; this.fail(c, as, aev, e); for (const r of chunk) { if (!stopped) fail(r, sname, e, agg) } } // simplification: a failing aggregator fails every record of its array
          finally { c.steps = keep }
        })
      }
      ss.note = `${accepted} of ${records.length} record${records.length === 1 ? '' : 's'} accepted (${policy}${step.attrs.acceptExpression !== undefined ? ' + acceptExpression' : ''})${shown < accepted ? `; the trace shows the first ${shown}` : ''}`
      this.end(c, ss, instEv)
      reached.forEach((r) => r.stepsDone++) // a record counts as done with a step once the step has handled it, accepted or not
    }
    // On Complete: the report object (docs: Batch Job Phases)
    const bad = records.filter((r) => r.counted).length, good = records.filter((r) => !r.counted && r.stepsDone > 0).length, total = records.length
    const report = { batchJobInstanceId: id, totalRecords: total, loadedRecords: total, processedRecords: good + bad, successfulRecords: good, failedRecords: bad, elapsedTimeInMillis: 1 + total, failedOnInputPhase: false, failedOnLoadingPhase: false, failedOnCompletePhase: false, inputPhaseException: null, loadingPhaseException: null, onCompletePhaseException: null, inputPhaseError: null, loadingPhaseError: null, onCompletePhaseError: null, batchStepResults: {} }
    if (counts.size) {
      const rows = [...counts.entries()].map(([k, v]) => { const [t, s] = k.split('|'); return `* ${t} * ${s} * ${v} *` })
      const bar = '*'.repeat(79)
      this.log(c, ev, 'INFO', `${bar}\n* - - + Error Type + - - * - - + Step + - - * - - + Count + - - *\n${bar}\n${rows.join('\n')}\n${bar}`, STEPCLS)
    }
    if (onComplete && onComplete.children.length) {
      const oev = mk(report, { ...clone(inputVars), batchJobInstanceId: id }), os = this.begin(c, onComplete, oev, depth + 2, flow.file, 'batch-on-complete', `${good} succeeded, ${bad} failed`); os.label = 'batch on-complete'
      try { this.exec(onComplete.children, oev, c, flow, depth + 3); this.end(c, os, oev) }
      catch (e) { if (!(e instanceof MuleErr)) throw e; this.fail(c, os, oev, e); this.log(c, oev, 'ERROR', `Error in the On Complete phase of instance '${id}': ${e.description}`, onComplete.path ?? '') }
    } else this.log(c, ev, 'INFO', `Finished execution for instance '${id}' of job '${name}'. Total Records processed: ${good + bad}. Successful records: ${good}. Failed Records: ${bad}`, ENGINE)
    this.end(c, inst, instEv)
    c.thread = saved
  }
  private mq<T>(fn: () => T): T { try { return fn() } catch (e) { if (e instanceof MqError) throw new MuleErr(e.type, e.message); throw e } }

  /** Moves the broker's clock (messages whose acknowledgement timeout passed go back to their queue) and lets the subscribers run. */
  advance(ms: number): MqRun[] { this.broker.advance(ms); this.apim.advance(ms); return this.pump() }

  /** Delivers ready messages to the subscriber flows until nothing more can be delivered. */
  pump(): MqRun[] {
    const app = this.app, runs: MqRun[] = []
    if (this.state !== 'STARTED' || !app) return runs
    let guard = 0
    for (let progressed = true; progressed && guard < 60;) {
      progressed = false
      for (const f of app.flows.values()) {
        const s = f.source; if (s?.name !== 'anypoint-mq:subscriber') continue
        const q = this.broker.queues.get(s.attrs.destination ?? ''); if (!q) continue
        const m = this.broker.next(q, this.ackTimeout(s, q)); if (!m) continue
        progressed = true; guard++; runs.push(this.deliver(f, s, q, m))
      }
    }
    if (guard >= 60) this.sys('WARN', 'Anypoint MQ: stopped after 60 deliveries in one pass. Press Deliver now to continue.')
    this.mqLog.push(...runs); if (this.mqLog.length > 40) this.mqLog.splice(0, this.mqLog.length - 40)
    return runs
  }
  private ackTimeout(s: XNode, q: MqQueue): number {
    const v = Number(s.attrs.acknowledgementTimeout); if (!s.attrs.acknowledgementTimeout || !isFinite(v)) return q.ackTimeoutMs
    const unit: Record<string, number> = { MILLISECONDS: 1, SECONDS: 1000, MINUTES: 60_000, HOURS: 3_600_000, DAYS: 86_400_000 }
    return v * (unit[(s.attrs.acknowledgementTimeoutUnit ?? 'MILLISECONDS').toUpperCase()] ?? 1)
  }
  private deliver(f: FlowDef, s: XNode, q: MqQueue, m: MqMsg): MqRun {
    const mode = (s.attrs.acknowledgementMode ?? 'AUTO').toUpperCase(), token = m.token!
    let payload: unknown = m.body
    if (/json/.test(m.contentType)) { try { payload = JSON.parse(m.body) } catch { /* keep the text */ } }
    const ev: Ev = {
      payload, mediaType: m.contentType, vars: {}, correlationId: newId() + '-' + newId(),
      attributes: { destination: q.name, headers: {}, properties: clone(m.props), messageId: m.id, deliveryCount: m.deliveries, contentType: m.contentType, ...(mode === 'MANUAL' ? { ackToken: token } : {}) },
    }
    const c = new Ctx(this, f.name)
    const src = this.begin(c, s, ev, 0, f.file, 'anypoint-mq:subscriber', `message ${m.id}, delivery ${m.deliveries}`); this.end(c, src, ev)
    const implicit = (kind: 'anypoint-mq:ack' | 'anypoint-mq:nack', label: string) => { const st = this.begin(c, s, ev, 0, f.file, kind, label); st.label = label; this.end(c, st, ev) }
    if (mode === 'IMMEDIATE') { this.broker.ack(token); implicit('anypoint-mq:ack', 'IMMEDIATE ack, before the flow runs') }
    let err: MuleErr | undefined
    try { this.runFlowBody(f, ev, c, 0) } catch (x) { if (x instanceof MuleErr) err = x; else throw x }
    if (mode === 'AUTO') {
      if (!err) { this.broker.ack(token); implicit('anypoint-mq:ack', 'AUTO ack, the flow finished without an error') }
      else { this.broker.nack(token); implicit('anypoint-mq:nack', `AUTO nack, the flow failed: ${err.type}`) }
    }
    const at = this.broker.where(m.id)
    const outcome = mode === 'IMMEDIATE' ? (err ? 'acked before processing: the failure LOST the message' : 'acked before processing')
      : !at ? 'acked'
      : at.queue !== q.name ? `moved to the dead-letter queue '${at.queue}'`
      : at.state === 'inflight' ? 'still in flight: waiting for an ack/nack or the timeout'
      : 'not acknowledged: back in the queue'
    const r = this.result(c, ev, err)
    this.log(c, ev, err ? 'ERROR' : 'INFO', `Message ${m.id} (delivery ${m.deliveries}) ${err ? 'failed: ' + err.description : 'processed'}: ${outcome}`, f.name)
    return { ...r, logs: c.logs, queue: q.name, messageId: m.id, delivery: m.deliveries, outcome }
  }

  /** Looks at the watched directories on the server and runs the file flows for new files. */
  poll(): FileRun[] {
    const app = this.app; const runs: FileRun[] = []
    if (this.state !== 'STARTED' || !app) return runs
    for (const f of app.flows.values()) {
      const s = f.source; if (s?.name !== 'file:listener') continue
      const wd = app.fileCfgs.get(s.attrs['config-ref'] ?? '') ?? '/', dir = norm(s.attrs.directory, wd)
      for (const e of this.server.list(dir)) {
        if (e.type !== 'file') continue
        const p = join(dir, e.name), key = `${p}@${this.server.mtime(p)}`
        if (this.processed.has(key)) continue
        this.processed.add(key)
        const content = this.server.read(p) ?? ''
        const ev: Ev = { payload: content, mediaType: mimeOf(p), vars: {}, correlationId: newId() + '-' + newId(), attributes: { fileName: e.name, path: p, size: e.size, directory: dir } }
        const c = new Ctx(this, f.name)
        const src = this.begin(c, s, ev, 0, f.file, 'file:listener', `new file ${e.name}`); src.label = `file:listener new file ${e.name}`; this.end(c, src, ev)
        let err: MuleErr | undefined
        try { this.runFlowBody(f, ev, c, 0) } catch (x) { if (x instanceof MuleErr) err = x; else throw x }
        if (!err && this.server.exists(p)) {
          if (s.attrs.moveToDirectory) this.server.mv(p, join(norm(s.attrs.moveToDirectory, wd), e.name))
          else if (s.attrs.autoDelete === 'true') this.server.rm(p)
        }
        const r = this.result(c, ev, err)
        this.log(c, ev, err ? 'ERROR' : 'INFO', `File ${e.name} ${err ? 'failed: ' + err.description : 'processed'}`, f.name)
        runs.push({ ...r, logs: c.logs, file: p })
      }
    }
    return runs
  }
}

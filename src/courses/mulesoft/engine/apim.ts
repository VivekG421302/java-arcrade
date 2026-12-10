// A small model of API Manager policy enforcement. Facts taken from docs.mulesoft.com (api-manager and mule-gateway policy pages):
//  - Client ID Enforcement: credentials come from the client_id and client_secret headers by default; an app needs an approved
//    contract with the API; invalid or unauthorized credentials answer 401.
//  - Rate Limiting SLA: needs a contract with an SLA tier; one limiter per contract; 401 for invalid credentials, 429 when the quota
//    of the current window is used up; the X-Ratelimit-Remaining/Limit/Reset headers are off unless Expose Headers is on.
//  - IP Allowlist: 403 "IP is rejected"; the IP comes from an expression (default: the x-forwarded-for header); entries can be an
//    address, a subnet such as 192.168.3.1/30 or a prefix such as 192.168.
//  - JWT Validation: the token is read from the Bearer header by default; 400 when there is no token; 401 when the signature, the
//    required claims or the token itself are invalid; exp, nbf and aud claims can be validated.
// Simplifications are listed in the lab Guide ("How faithful is this simulator?").

export type PolicyType = 'ip-allowlist' | 'jwt-validation' | 'client-id-enforcement' | 'rate-limiting-sla'
export interface Tier { name: string; limit: number; windowMs: number }
export interface PolicyDef { id: string; type: PolicyType; config: Record<string, unknown> }
export interface ClientApp { name: string; clientId: string; clientSecret: string }
export interface Contract { clientId: string; apiId: string; tier?: string }
export interface ApiInstance { id: string; name: string; tiers: Tier[]; policies: PolicyDef[] }
export interface ApimDef { apis?: { id: string; name: string; tiers?: Tier[]; policies?: { type: PolicyType; config?: Record<string, unknown> }[] }[]; apps?: ClientApp[]; contracts?: Contract[] }
export interface Enforcement { allowed: boolean; status: number; body: string; headers: Record<string, string>; policy?: string; reason?: string }

export const POLICY_LABEL: Record<PolicyType, string> = { 'ip-allowlist': 'IP Allowlist', 'jwt-validation': 'JWT Validation', 'client-id-enforcement': 'Client ID Enforcement', 'rate-limiting-sla': 'Rate Limiting SLA' }
/** The lab's wall clock starts here (seconds since 1970); it moves only with advance(). */
export const LAB_EPOCH_SEC = 1_800_000_000

const b64u = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64u = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))
// The lab signs tokens with a small checksum instead of HMAC, so that the engine can stay synchronous.
const sign = (data: string, key: string) => { let h = 0x811c9dc5; for (const ch of `${key}.${data}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0 } return h.toString(16).padStart(8, '0') }
export function makeJwt(claims: Record<string, unknown>, key: string): string {
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), body = b64u(JSON.stringify(claims))
  return `${head}.${body}.${sign(`${head}.${body}`, key)}`
}

const ipNum = (ip: string) => { const p = ip.split('.').map(Number); return p.length === 4 && p.every((n) => Number.isInteger(n) && n >= 0 && n < 256) ? ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3] : null }
export function ipMatches(ip: string, entry: string): boolean {
  const e = entry.trim(), n = ipNum(ip); if (!e || n === null) return false
  if (e.includes('/')) { const [base, bits] = e.split('/'), b = ipNum(base), k = Number(bits); if (b === null || !(k >= 0 && k <= 32)) return false; const mask = k === 0 ? 0 : (~0 << (32 - k)) >>> 0; return (n & mask) >>> 0 === (b & mask) >>> 0 }
  if (e.split('.').length < 4) return ip === e || ip.startsWith(e + '.')
  return ip === e
}

export class Apim {
  apis = new Map<string, ApiInstance>()
  apps: ClientApp[] = []
  contracts: Contract[] = []
  now = 0
  windows = new Map<string, { start: number; count: number }>()
  private seq = 1

  constructor(def: ApimDef = {}) {
    for (const a of def.apis ?? []) this.apis.set(a.id, { id: a.id, name: a.name, tiers: [...(a.tiers ?? [])], policies: (a.policies ?? []).map((p) => ({ id: `p${this.seq++}`, type: p.type, config: { ...(p.config ?? {}) } })) })
    this.apps = (def.apps ?? []).map((a) => ({ ...a })); this.contracts = (def.contracts ?? []).map((c) => ({ ...c }))
  }
  clone(): Apim { const a = new Apim(); a.apis = new Map([...this.apis].map(([k, v]) => [k, { ...v, tiers: v.tiers.map((t) => ({ ...t })), policies: v.policies.map((p) => ({ ...p, config: { ...p.config } })) }])); a.apps = this.apps.map((x) => ({ ...x })); a.contracts = this.contracts.map((x) => ({ ...x })); a.now = this.now; a.windows = new Map([...this.windows].map(([k, v]) => [k, { ...v }])); a.seq = this.seq; return a }
  advance(ms: number) { this.now += ms }
  /** What a learner configured, in the shape the constructor accepts, so it can be saved. */
  snapshot(): ApimDef { return { apis: [...this.apis.values()].map((a) => ({ id: a.id, name: a.name, tiers: a.tiers.map((t) => ({ ...t })), policies: a.policies.map((p) => ({ type: p.type, config: { ...p.config } })) })), apps: this.apps.map((a) => ({ ...a })), contracts: this.contracts.map((c) => ({ ...c })) } }
  nowSec() { return LAB_EPOCH_SEC + Math.floor(this.now / 1000) }

  registerApp(name: string): ClientApp {
    const n = this.seq++, a = { name, clientId: [0, 1, 2, 3].map((i) => sign(`id${n}-${i}`, 'lab')).join(''), clientSecret: [0, 1, 2, 3].map((i) => sign(`secret${n}-${i}`, 'lab')).join('') }
    this.apps.push(a); return a
  }
  requestAccess(clientId: string, apiId: string, tier?: string): Contract {
    this.contracts = this.contracts.filter((c) => !(c.clientId === clientId && c.apiId === apiId))
    const c = { clientId, apiId, tier }; this.contracts.push(c); return c
  }
  addPolicy(apiId: string, type: PolicyType, config: Record<string, unknown> = {}): PolicyDef | null {
    const api = this.apis.get(apiId); if (!api) return null
    api.policies = api.policies.filter((p) => p.type !== type)
    const p = { id: `p${this.seq++}`, type, config }; api.policies.push(p); return p
  }
  removePolicy(apiId: string, id: string) { const api = this.apis.get(apiId); if (api) api.policies = api.policies.filter((p) => p.id !== id) }
  addTier(apiId: string, tier: Tier) { const api = this.apis.get(apiId); if (api) api.tiers = [...api.tiers.filter((t) => t.name !== tier.name), tier] }

  /** Runs the API's policies, in the order they were applied, for one request. */
  enforce(apiId: string, headers: Record<string, string>): Enforcement {
    const api = this.apis.get(apiId), out: Enforcement = { allowed: true, status: 200, body: '', headers: {} }
    if (!api) return out
    const deny = (p: PolicyDef, status: number, reason: string): Enforcement => ({ allowed: false, status, body: reason, headers: out.headers, policy: POLICY_LABEL[p.type], reason })
    for (const p of api.policies) {
      const cfg = p.config
      if (p.type === 'ip-allowlist') {
        const ips = (cfg.ips as string[] | undefined) ?? [], ip = (headers[String(cfg.ipHeader ?? 'x-forwarded-for').toLowerCase()] ?? '').split(',')[0].trim()
        if (!ips.some((e) => ipMatches(ip, e))) return deny(p, 403, 'IP is rejected')
      } else if (p.type === 'jwt-validation') {
        const auth = headers.authorization ?? '', m = /^Bearer\s+(.+)$/i.exec(auth)
        if (!m) return deny(p, 400, 'Token was not provided in the request')
        const parts = m[1].split('.')
        let claims: Record<string, unknown>
        try { if (parts.length !== 3) throw new Error('parts'); JSON.parse(unb64u(parts[0])); claims = JSON.parse(unb64u(parts[1])) } catch { return deny(p, 401, 'Failed to parse the token') }
        if (parts[2] !== sign(`${parts[0]}.${parts[1]}`, String(cfg.key ?? ''))) return deny(p, 401, 'Signature was not validated, or is invalid')
        const now = this.nowSec()
        if (cfg.validateExp !== false && !(typeof claims.exp === 'number' && claims.exp > now)) return deny(p, 401, 'Some of the required claims are not present or their validation failed: the token has expired or has no exp claim')
        if (typeof claims.nbf === 'number' && claims.nbf > now) return deny(p, 401, 'Some of the required claims are not present or their validation failed: the token is not valid yet (nbf)')
        if (cfg.audience) { const aud = ([] as unknown[]).concat(claims.aud ?? []); if (!aud.includes(cfg.audience)) return deny(p, 401, `Some of the required claims are not present or their validation failed: aud must contain ${cfg.audience}`) }
      } else {
        const id = headers[String(cfg.clientIdHeader ?? 'client_id').toLowerCase()], secret = headers[String(cfg.clientSecretHeader ?? 'client_secret').toLowerCase()]
        const app = this.apps.find((a) => a.clientId === id && (cfg.requireSecret === false || a.clientSecret === secret))
        const contract = app && this.contracts.find((c) => c.clientId === app.clientId && c.apiId === apiId)
        if (!app || !contract) return deny(p, 401, id ? 'Invalid client application credentials, or the application has no approved contract with this API' : 'Client ID Enforcement: the client_id and client_secret headers are missing')
        if (p.type === 'rate-limiting-sla') {
          const tier = api.tiers.find((t) => t.name === contract.tier)
          if (!tier) return deny(p, 401, 'The contract has no SLA tier, so there is no limit to apply')
          const key = `${apiId}:${app.clientId}`; let w = this.windows.get(key)
          if (!w || this.now - w.start >= tier.windowMs) { w = { start: this.now, count: 0 }; this.windows.set(key, w) }
          const expose = cfg.exposeHeaders === true, reset = String(tier.windowMs - (this.now - w.start))
          if (w.count >= tier.limit) { if (expose) Object.assign(out.headers, { 'x-ratelimit-remaining': '0', 'x-ratelimit-limit': String(tier.limit), 'x-ratelimit-reset': reset }); return deny(p, 429, `Quota exceeded: ${tier.limit} requests per ${tier.windowMs / 1000} s for the tier ${tier.name}`) }
          w.count++
          if (expose) Object.assign(out.headers, { 'x-ratelimit-remaining': String(tier.limit - w.count), 'x-ratelimit-limit': String(tier.limit), 'x-ratelimit-reset': reset })
        }
      }
    }
    return out
  }
}

import { Clock, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { POLICY_LABEL, type ApiInstance, type PolicyType } from '../engine'
import type { Session } from './session'

const b = 'inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-slate-300 px-3 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10'
const primary = `${b} bg-sky-600 text-white hover:bg-sky-700 dark:border-transparent`
const field = 'min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-white/15 dark:bg-black/20'
const card = 'rounded-lg border border-slate-200 p-2.5 dark:border-white/10'
const head = 'mb-1 text-xs font-bold text-slate-500'

const describe = (type: PolicyType, c: Record<string, unknown>) =>
  type === 'ip-allowlist' ? `allowed: ${((c.ips as string[]) ?? []).join(', ') || 'nobody'}`
  : type === 'jwt-validation' ? `Bearer token, key ${c.key || '(empty)'}${c.audience ? `, aud ${c.audience}` : ''}`
  : type === 'rate-limiting-sla' ? `limits come from the SLA tier of each contract${c.exposeHeaders ? ', X-Ratelimit headers exposed' : ''}`
  : 'client_id and client_secret headers'

function PolicyForm({ api, s, bump }: { api: ApiInstance; s: Session; bump: () => void }) {
  const [type, setType] = useState<PolicyType>('client-id-enforcement')
  const [ips, setIps] = useState('10.0.0.0/24'), [key, setKey] = useState('lab-key'), [aud, setAud] = useState(''), [expose, setExpose] = useState(false)
  const apply = () => {
    const config: Record<string, unknown> = type === 'ip-allowlist' ? { ips: ips.split(/[\s,]+/).filter(Boolean) } : type === 'jwt-validation' ? { key, audience: aud || undefined } : type === 'rate-limiting-sla' ? { exposeHeaders: expose } : {}
    s.apim.addPolicy(api.id, type, config); bump()
  }
  return (
    <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2 dark:border-white/10">
      <label className="block text-[11px] text-slate-500">Apply a policy
        <select value={type} onChange={(e) => setType(e.target.value as PolicyType)} aria-label={`Policy for ${api.name}`} className={`${field} mt-0.5`}>
          {(Object.keys(POLICY_LABEL) as PolicyType[]).map((t) => <option key={t} value={t}>{POLICY_LABEL[t]}</option>)}
        </select></label>
      {type === 'ip-allowlist' && <label className="block text-[11px] text-slate-500">Allowlist: addresses, subnets (192.168.3.1/30) or prefixes (192.168), separated by commas<input value={ips} onChange={(e) => setIps(e.target.value)} aria-label="Allowlist" className={`${field} mt-0.5`} /></label>}
      {type === 'jwt-validation' && <>
        <label className="block text-[11px] text-slate-500">Signing key<input value={key} onChange={(e) => setKey(e.target.value)} aria-label="Signing key" className={`${field} mt-0.5`} /></label>
        <label className="block text-[11px] text-slate-500">Required audience (optional)<input value={aud} onChange={(e) => setAud(e.target.value)} aria-label="Required audience" className={`${field} mt-0.5`} /></label></>}
      {type === 'rate-limiting-sla' && <label className="flex min-h-[44px] items-center gap-2 text-xs"><input type="checkbox" checked={expose} onChange={(e) => setExpose(e.target.checked)} className="h-5 w-5" /> Expose the X-Ratelimit headers</label>}
      <button type="button" className={primary} onClick={apply}>Apply policy</button>
    </div>
  )
}

function Tiers({ api, s, bump }: { api: ApiInstance; s: Session; bump: () => void }) {
  const [name, setName] = useState('Silver'), [limit, setLimit] = useState('3'), [win, setWin] = useState('10')
  return (
    <div className="mt-2 border-t border-slate-200 pt-2 dark:border-white/10">
      <div className={head}>SLA tiers</div>
      {api.tiers.length === 0 ? <div className="text-xs text-slate-400">No tiers yet.</div> : <ul className="text-xs">{api.tiers.map((t) => <li key={t.name} className="py-0.5"><b>{t.name}</b>: {t.limit} requests per {t.windowMs / 1000} s</li>)}</ul>}
      <div className="mt-1 flex flex-wrap items-end gap-1.5">
        <label className="text-[11px] text-slate-500">Name<input value={name} onChange={(e) => setName(e.target.value)} aria-label="Tier name" className={`${field} mt-0.5 w-24`} /></label>
        <label className="text-[11px] text-slate-500">Requests<input value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="numeric" aria-label="Tier requests" className={`${field} mt-0.5 w-16`} /></label>
        <label className="text-[11px] text-slate-500">Per (s)<input value={win} onChange={(e) => setWin(e.target.value)} inputMode="numeric" aria-label="Tier window in seconds" className={`${field} mt-0.5 w-16`} /></label>
        <button type="button" className={b} onClick={() => { const l = Number(limit), w = Number(win); if (name && l > 0 && w > 0) { s.apim.addTier(api.id, { name, limit: l, windowMs: w * 1000 }); bump() } }}>Add tier</button>
      </div>
    </div>
  )
}

export function ApiManager({ s, bump }: { s: Session; bump: () => void }) {
  const ap = s.apim, apis = [...ap.apis.values()]
  const [appName, setAppName] = useState('Mobile app'), [accApp, setAccApp] = useState(''), [accApi, setAccApi] = useState(apis[0]?.id ?? ''), [accTier, setAccTier] = useState('')
  const tiers = ap.apis.get(accApi)?.tiers ?? []
  const wait = (ms: number) => { s.rt.advance(ms); bump() }
  return (
    <div className="space-y-2.5 p-3 text-sm">
      <p className="text-xs text-slate-500">API Manager applies policies <b>in front of</b> your flow. The flow stays exactly as it is: the application only tells API Manager which API it is, with <code>api-gateway:autodiscovery</code> and the <code>apiId</code>.</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={b} onClick={() => wait(10_000)}><Clock size={13} aria-hidden /> Wait 10 s</button>
        <span className="text-[11px] text-slate-500">Rate limit windows follow this clock (+{Math.floor(ap.now / 1000)} s)</span>
      </div>
      {apis.map((a) => {
        const paired = s.rt.state === 'STARTED' && s.rt.pairedApi === a.id
        return (
          <section key={a.id} aria-label={a.name} className={card}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold">{a.name}</span>
              <span className="font-mono text-[11.5px] text-slate-500">API ID {a.id}</span>
              <span className={`rounded px-1.5 text-[11px] font-medium ${paired ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200' : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'}`}>{paired ? 'Active: an application is paired' : 'Unregistered: no application is paired'}</span>
            </div>
            <div className={`${head} mt-1.5`}>Policies, applied in this order</div>
            {a.policies.length === 0 ? <div className="text-xs text-slate-400">No policies: the API is open to everyone.</div> : (
              <ul className="space-y-1">{a.policies.map((p) => (
                <li key={p.id} className="flex items-center gap-2 rounded border border-slate-200 px-2 dark:border-white/10">
                  <span className="min-w-0 flex-1 py-1 text-xs"><b>{POLICY_LABEL[p.type]}</b><span className="block text-[11px] text-slate-500">{describe(p.type, p.config)}</span></span>
                  <button type="button" aria-label={`Remove ${POLICY_LABEL[p.type]}`} data-tip="Remove policy" data-tip-end="" className="grid min-h-[44px] min-w-[44px] place-items-center text-slate-400 hover:text-red-500" onClick={() => { ap.removePolicy(a.id, p.id); bump() }}><Trash2 size={15} aria-hidden /></button>
                </li>))}</ul>
            )}
            <PolicyForm api={a} s={s} bump={bump} />
            <Tiers api={a} s={s} bump={bump} />
          </section>
        )
      })}
      <section aria-label="Client applications" className={card}>
        <div className={head}>Client applications (Exchange)</div>
        {ap.apps.length === 0 ? <div className="text-xs text-slate-400">No client applications yet.</div> : (
          <ul className="space-y-1.5">{ap.apps.map((c) => (
            <li key={c.clientId} className="rounded border border-slate-200 px-2 py-1 text-xs dark:border-white/10"><b>{c.name}</b>
              <div className="break-all font-mono text-[11px] text-slate-500">client_id {c.clientId}</div><div className="break-all font-mono text-[11px] text-slate-500">client_secret {c.clientSecret}</div>
              {ap.contracts.filter((k) => k.clientId === c.clientId).map((k) => <div key={k.apiId} className="text-[11px] text-slate-500">Contract with {ap.apis.get(k.apiId)?.name ?? k.apiId}{k.tier ? `, tier ${k.tier}` : ', no tier'}</div>)}
            </li>))}</ul>
        )}
        <div className="mt-1.5 flex flex-wrap items-end gap-1.5">
          <label className="min-w-0 flex-1 text-[11px] text-slate-500">New application<input value={appName} onChange={(e) => setAppName(e.target.value)} aria-label="Application name" className={`${field} mt-0.5`} /></label>
          <button type="button" className={b} onClick={() => { if (appName.trim()) { const a = ap.registerApp(appName.trim()); setAccApp(a.clientId); bump() } }}>Register</button>
        </div>
        {ap.apps.length > 0 && apis.length > 0 && (
          <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2 dark:border-white/10">
            <div className={head}>Request access (creates a contract)</div>
            <select value={accApp || ap.apps[0].clientId} onChange={(e) => setAccApp(e.target.value)} aria-label="Application" className={field}>{ap.apps.map((c) => <option key={c.clientId} value={c.clientId}>{c.name}</option>)}</select>
            <div className="flex gap-1.5">
              <select value={accApi} onChange={(e) => { setAccApi(e.target.value); setAccTier('') }} aria-label="API" className={field}>{apis.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
              <select value={accTier} onChange={(e) => setAccTier(e.target.value)} aria-label="SLA tier" className={field}><option value="">No tier</option>{tiers.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}</select>
            </div>
            <button type="button" className={primary} onClick={() => { ap.requestAccess(accApp || ap.apps[0].clientId, accApi, accTier || undefined); bump() }}>Request access</button>
          </div>
        )}
      </section>
    </div>
  )
}

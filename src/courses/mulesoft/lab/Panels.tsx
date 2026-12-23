import { CheckCircle2, ChevronDown, Lightbulb, Play, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { SUPPORTED, makeJwt } from '../engine'
import { LABS } from '../labs'
import { PRESETS } from './presets'
import { applySolution, runChecks, save, type Session } from './session'

const btn = 'inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold'
const md = { code: ({ children }: { children?: React.ReactNode }) => <code className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[0.85em] dark:bg-white/10">{children}</code>, p: ({ children }: { children?: React.ReactNode }) => <span>{children}</span> }
const Md = ({ t }: { t: string }) => <ReactMarkdown components={md}>{t}</ReactMarkdown>

export function Guide({ s, bump, pick }: { s: Session; bump: () => void; pick: (id: string) => void }) {
  const lab = s.lab, [busy, setBusy] = useState(false), [confirm, setConfirm] = useState(false)
  const done = s.checks.filter((c) => c?.ok).length
  const check = () => { setBusy(true); const r = runChecks(s); s.checks = r; save(s); setBusy(false); bump() }
  return (
    <div className="space-y-4 p-3 text-sm">
      <label className="block"><span className="text-[11px] font-bold text-slate-500">Lab</span>
        <select value={lab.id} onChange={(e) => pick(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm dark:border-white/15 dark:bg-[#12151b]">
          {LABS.map((l, i) => <option key={l.id} value={l.id}>{i + 1}. {l.title}</option>)}
        </select></label>
      <div><span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">{lab.level}</span><span className="ml-2 text-xs text-slate-500">Modules {lab.modules.join(', ')}</span>
        <h2 className="mt-1 text-lg font-bold leading-snug">{lab.title}</h2><p className="mt-1 text-slate-600 dark:text-slate-300">{lab.summary}</p></div>
      <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/[0.07] p-2.5"><div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">Your goal</div><div className="mt-0.5"><Md t={lab.goal} /></div></div>
      <div><div className="mb-1 text-[11px] font-bold text-slate-500">What you will see</div>
        <ul className="list-disc space-y-1 pl-5 text-slate-700 dark:text-slate-300">{lab.learn.map((l, i) => <li key={i}><Md t={l} /></li>)}</ul></div>
      <div className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-white/10"><b>Trace tip.</b> <Md t={lab.trace} /></div>
      <div>
        <div className="mb-1 flex items-center justify-between"><span className="text-[11px] font-bold text-slate-500">Checks ({done}/{lab.steps.length})</span>
          <button type="button" onClick={check} disabled={busy} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-500`}><Play size={13} aria-hidden /> Check my work</button></div>
        <ol className="space-y-1.5">
          {lab.steps.map((st, i) => {
            const c = s.checks[i]
            return (
              <li key={i} className="flex gap-2 rounded-md border border-slate-200 p-2 dark:border-white/10">
                {c === null || c === undefined ? <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full border border-slate-400" aria-label="not checked yet" /> : c.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-500" aria-label="passed" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-red-500" aria-label="failed" />}
                <div className="min-w-0"><div>{st.title}</div>{c && !c.ok && <div className="mt-0.5 text-xs text-red-600 dark:text-red-300">{c.msg}</div>}</div>
              </li>
            )
          })}
        </ol>
        {done === lab.steps.length && lab.steps.length > 0 && <p role="status" className="mt-2 rounded-md bg-emerald-500/15 p-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">Lab complete. Try breaking something on purpose in the Systems tab and watch the trace.</p>}
      </div>
      <details className="rounded-lg border border-slate-200 dark:border-white/10"><summary className="flex cursor-pointer items-center gap-1.5 p-2.5 text-xs font-semibold"><Lightbulb size={14} aria-hidden /> Hints</summary>
        <ol className="list-decimal space-y-1.5 px-7 pb-2.5 text-xs text-slate-600 dark:text-slate-300">{lab.hints.map((h, i) => <li key={i}><Md t={h} /></li>)}</ol></details>
      <details className="rounded-lg border border-slate-200 text-xs dark:border-white/10"><summary className="cursor-pointer p-2.5 font-semibold">How faithful is this simulator?</summary>
        <div className="space-y-2 px-3 pb-3 text-slate-600 dark:text-slate-300">
          <p>It runs your real Mule XML, but it is a <b>teaching simulator, not Mule</b>. Timings are simulated, thread pools are simplified, and the systems are mocks. The replay on the Flow tab compresses simulated time (a 5000 ms timeout plays in about 2.2 s) and shows steps one after another in the order they started. The Queues tab animates what changed since you last saw it, so a message that was delivered at once shows only as leaving its queue. The Database tab marks rows inserted, updated or deleted since you last saw it. A String from Transform Message with <code>output application/json</code> leaves quoted; it loses that mark if a later step copies it into a new payload or variable, which real Mule would not.</p>
          <p><b>Supported:</b> {SUPPORTED.join(', ')}. Expressions and transforms run on a DataWeave interpreter that covers the core language.</p>
          <p><b>Simplified:</b> scatter-gather routes run one after the other (in Mule they run in parallel) and its result is an array of messages, where the docs describe an object keyed 0, 1, ...; when every <code>first-successful</code> route fails we rethrow the last route's error, because the docs only say that it throws an error; a slow system makes <code>http:request</code> time out after its <code>responseTimeout</code> (10000 ms when it is not set, as the HTTP connector reference says), and there is no global <code>defaultResponseTimeout</code> and no <code>responseTimeout</code> on <code>http:request-config</code>; <b>Anypoint MQ</b> is a small model of the broker: the queues exist from the start (in the real service you create them in the MQ console), a message is delivered right after it is published, the acknowledgement timeout runs on a clock you move with the Wait buttons, standard queues deliver in order, a FIFO queue holds back a message group while one of its messages is in flight (the real limit is 10 in flight per group), and the move to the dead-letter queue after a number of deliveries is called max deliveries here. The subscriber type (polling or prefetch), <code>redelivery-policy</code>, delivery delay, exchanges and the circuit breaker are not modelled; the error types <code>ANYPOINT-MQ:*</code> sit directly under <code>ANY</code>; <b>API Manager</b> is a small model too: four policies (Client ID Enforcement, Rate Limiting SLA, IP Allowlist, JWT Validation) run in the order you applied them, only in front of the flow that autodiscovery names, and the status codes come from the docs but the wording of the rejection messages is ours; client ids are made up, contracts need no approval, JWT signatures use a simple checksum instead of HMAC or RSA and there is no JWKS, rate limit windows follow the lab clock that moves with Wait, an SLA tier has a single limit (real ones can have several), and the other policies (Spike Control, OAuth, Basic authentication, CORS and so on) are not modelled; the <b>Database</b> connector runs against one small in-memory database: SELECT, INSERT, UPDATE and DELETE with <code>WHERE</code> (<code>=</code> <code>&lt;&gt;</code> <code>&lt;</code> <code>&gt;</code> <code>&lt;=</code> <code>&gt;=</code>, <code>AND</code>, <code>OR</code>), <code>ORDER BY</code> one column and <code>LIMIT</code>; no joins, functions or DDL. Any <code>db:*-connection</code> is accepted and its host and password are not used, a table has a single primary key and no auto-generated columns (so <code>generatedKeys</code> is always empty), a bulk operation stops at the first row that fails and keeps the rows before it (the docs say the driver decides whether to stop or carry on, and the second behaviour is not modelled), <code>DB:RETRY_EXHAUSTED</code> is not modelled (there are no reconnection strategies), <code>db:execute-script</code>, stored procedures, transactions and <code>queryTimeout</code> are not supported, and <code>maxRows</code> is honoured (whole numbers from 1), while <code>fetchSize</code>, <code>queryTimeout</code> and <code>queryTimeoutUnit</code> are accepted and have no effect, a <code>db:select</code> given a DELETE (or the reverse) is reported as <code>DB:QUERY_EXECUTION</code> because the docs do not say what happens; the <b>Batch</b> job accepts an array (not other iterables, XML or a single object), runs one record at a time and one step after the other where the real engine works on blocks in parallel (so the order of log lines can differ from Studio), keeps the first two records of each step in the trace, and runs after the response like the real, asynchronous job. A record that fails keeps the value it had when it entered the step, a failing aggregator fails every record of its array, and the job stops when the number of failed records reaches <code>maxFailedRecords</code> (the docs say both "exceeds" and "reaches"). <code>blockSize</code>, <code>maxConcurrency</code>, <code>schedulingStrategy</code> and <code>batch:history</code> are accepted and have no effect, and the payload after a <code>batch:job</code> is null unless you set <code>target</code> (the docs only say the input is gone). The <code>Batch::</code> functions work inside a step; the error-type hierarchy is only modelled where it is documented (security, connectivity and routing chains, everything else sits under <code>ANY</code>); http:request raises errors only for the common status codes. A DataWeave script in an <code>ee:</code> element may have no header (the APIkit scaffold writes just <code>400</code> in <code>ee:set-variable</code>); we then use <code>output application/json</code>, a default the docs read do not state.</p>
          <p><b>APIkit</b> is a small model: <code>apikit:config</code> and <code>apikit:router</code> read a RAML 1.0 file with static resources, methods, query parameters (each with an explicit <code>required</code>) and body media types, and RAML the model does not read is reported as a problem, never ignored. The router raises <code>APIKIT:NOT_FOUND</code>, <code>METHOD_NOT_ALLOWED</code>, <code>UNSUPPORTED_MEDIA_TYPE</code>, <code>BAD_REQUEST</code> (a required query parameter is missing) or <code>NOT_IMPLEMENTED</code> (no flow for the resource), and the HTTP status comes only from your error handler, as in the scaffold. The order of the checks, the log wording and the cases a request without a Content-Type header falls into are ours. URI parameters, types, traits, body validation, <code>NOT_ACCEPTABLE</code> (406), the API console and the flow-name form with a content type are not modelled, and the APIKIT error types sit directly under <code>ANY</code>. The other attributes of <code>apikit:config</code> are read but have no effect, for example <code>queryParamsStrictValidation</code>, which in Mule also rejects query parameters the RAML does not define.</p>
          <p><b>CloudHub 2.0 and anypoint-cli-v4</b> are a model of the platform in labs that give you an Anypoint organization; it deploys Exchange assets, not your project. From the docs: the command names and arguments (a colon or a space separates the words), the flags and their defaults (1 replica, 0.1 vCores, <code>rolling</code>), no environment means Production, flags override environment variables and those override the credentials file, <code>--replicas</code> must be above 0, clustered mode needs two replicas, a replica is at most 4 vCores, <code>--property</code> and <code>--propertiesFile</code> replace all existing properties, <code>delete</code> asks for no confirmation, every deployment makes a versioned configuration (the last 10 are kept), a failed update rolls back to the last good configuration and a failed first deployment stays failed, and a rolling update keeps the app running with two versions side by side while recreate terminates the replicas first. Ours: the tables and messages, one replica at a time in a rolling update, the rollout steps, a failure always being a missing property, the configuration hash standing in for the <code>specID</code>, and what <code>deploy</code> does for a name that exists (we refuse) or with no <code>--assetVersion</code> (we use the latest and say so). The docs' <code>modify &lt;appID&gt; &lt;certificateName&gt;</code> usage line, which looks copied from another command, is not accepted. Not modelled: instance types, private spaces, ingress, schedules and the other command groups.</p>
          <p><b>Not here yet:</b> CloudHub 1.0, Runtime Fabric, and running your own Mule project on the platform.</p>
        </div></details>
      <div className="text-xs">
        {!confirm ? <button type="button" onClick={() => setConfirm(true)} className="inline-flex min-h-[44px] items-center text-slate-500 underline">Stuck? Show the solution</button>
          : <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2">This replaces your code with the solution. Try the hints first.
            <div className="mt-2 flex gap-2"><button type="button" onClick={() => { applySolution(s); setConfirm(false); bump() }} className={`${btn} bg-amber-600 text-white`}>Replace my code</button><button type="button" onClick={() => setConfirm(false)} className={`${btn} border border-slate-300 dark:border-white/20`}>Cancel</button></div></div>}
      </div>
    </div>
  )
}

export function RequestPanel({ s, bump, open }: { s: Session; bump: () => void; open: () => void }) {
  const presets = PRESETS[s.lab.id] ?? []
  const first = presets[0] ?? { method: 'GET', path: '/hello' }
  const [method, setMethod] = useState(first.method), [path, setPath] = useState(first.path), [query, setQuery] = useState(first.query ?? ''), [headers, setHeaders] = useState(first.headers ?? ''), [body, setBody] = useState(first.body ?? '')
  const helpers: { label: string; lines: string }[] = []
  for (const a of s.apim.apps) helpers.push({ label: `Client app ${a.name}: client_id and client_secret`, lines: `client_id: ${a.clientId}\nclient_secret: ${a.clientSecret}` })
  for (const api of s.apim.apis.values()) for (const p of api.policies) {
    if (p.type === 'jwt-validation') {
      const claims = (exp: number) => ({ sub: 'learner', exp, ...(p.config.audience ? { aud: p.config.audience } : {}) }), now = s.apim.nowSec()
      helpers.push({ label: 'JWT: a valid token', lines: `Authorization: Bearer ${makeJwt(claims(now + 3600), String(p.config.key ?? ''))}` }, { label: 'JWT: an expired token', lines: `Authorization: Bearer ${makeJwt(claims(now - 60), String(p.config.key ?? ''))}` }, { label: 'JWT: a token with a wrong signature', lines: `Authorization: Bearer ${makeJwt(claims(now + 3600), 'some-other-key')}` })
    }
    if (p.type === 'ip-allowlist') helpers.push({ label: 'Client address 10.0.0.1 (x-forwarded-for)', lines: 'x-forwarded-for: 10.0.0.1' }, { label: 'Client address 8.8.8.8 (x-forwarded-for)', lines: 'x-forwarded-for: 8.8.8.8' })
  }
  const apply = (i: number) => { const p = presets[i]; if (!p) return; setMethod(p.method); setPath(p.path); setQuery(p.query ?? ''); setHeaders(p.headers ?? ''); setBody(p.body ?? '') }
  const send = () => {
    const q: Record<string, string> = {}; for (const kv of query.split('&').filter(Boolean)) { const [k, v = ''] = kv.split('='); q[decodeURIComponent(k)] = decodeURIComponent(v) }
    const h: Record<string, string> = {}; for (const l of headers.split('\n')) { const i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim()] = l.slice(i + 1).trim() }
    const r = s.rt.request({ method, path, query: q, headers: h, body: ['GET', 'HEAD'].includes(method) ? undefined : body })
    s.last = { kind: 'http', label: `${method} ${path}${query ? '?' + query : ''}`, res: r }; if (s.lab.db) save(s); bump(); if (r.steps.length) open()
  }
  const last = s.last?.kind === 'http' ? s.last : null, res = last?.res as import('../engine').HttpResult | undefined
  const field = 'min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-[12.5px] dark:border-white/15 dark:bg-[#12151b]'
  const fieldNW = field.replace('w-full ', '')
  const ok = res && res.status >= 200 && res.status < 400
  let bodyText = res?.body ?? ''; try { bodyText = JSON.stringify(JSON.parse(bodyText), null, 2) } catch { /* not JSON */ }
  return (
    <div className="space-y-2.5 p-3 text-sm">
      {s.rt.state !== 'STARTED' && <p role="status" className="rounded-md bg-amber-500/15 p-2 text-xs text-amber-800 dark:text-amber-200">The application is not running. Press <b>Deploy</b> first.</p>}
      {presets.length > 0 && <label className="block text-xs"><span className="font-bold text-slate-500">Example requests</span>
        <select onChange={(e) => apply(Number(e.target.value))} className={`${field} mt-1`}>{presets.map((p, i) => <option key={i} value={i}>{p.name}</option>)}</select></label>}
      {helpers.length > 0 && <label className="block text-xs"><span className="font-bold text-slate-500">Add to the headers</span>
        <select value="" onChange={(e) => { const h = helpers[Number(e.target.value)]; if (h) setHeaders((cur) => (cur.trim() ? cur.replace(/\n+$/, '') + '\n' : '') + h.lines) }} className={`${field} mt-1`}>
          <option value="">Choose credentials or a token...</option>{helpers.map((h, i) => <option key={i} value={i}>{h.label}</option>)}</select></label>}
      <div className="flex gap-2"><select aria-label="HTTP method" value={method} onChange={(e) => setMethod(e.target.value)} className={`${fieldNW} w-24 shrink-0`}>{['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].map((m) => <option key={m}>{m}</option>)}</select>
        <input aria-label="Path" value={path} onChange={(e) => setPath(e.target.value)} className={`${fieldNW} min-w-0 flex-1`} placeholder="/hello" /></div>
      <input aria-label="Query string" value={query} onChange={(e) => setQuery(e.target.value)} className={field} placeholder="query string, for example lang=hi" />
      <textarea aria-label="Headers" value={headers} onChange={(e) => setHeaders(e.target.value)} rows={2} className={field} placeholder={'Headers, one per line\nContent-Type: application/json'} />
      <textarea aria-label="Body" value={body} onChange={(e) => setBody(e.target.value)} rows={4} className={field} placeholder="Request body (JSON)" />
      <button type="button" onClick={send} className={`${btn} bg-sky-600 text-white hover:bg-sky-500`}><Play size={13} aria-hidden /> Send to http://localhost:8081</button>
      {res && (
        <div className="space-y-1.5" aria-live="polite">
          <div className="flex items-center gap-2 text-xs"><span className={`rounded px-1.5 py-0.5 font-bold ${ok ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/20 text-red-700 dark:text-red-300'}`}>{res.status || 'no connection'}</span><span className="text-slate-500">{last!.label} · {res.ms} ms simulated</span></div>
          <pre className="max-h-64 overflow-auto rounded-md bg-slate-100 p-2 font-mono text-[12px] dark:bg-black/30">{bodyText || '(empty body)'}</pre>
          {res.steps.length > 0 && <button type="button" onClick={open} className="inline-flex min-h-[44px] items-center text-xs text-sky-600 underline dark:text-sky-400">See how Mule handled it in the Trace tab</button>}
        </div>
      )}
    </div>
  )
}

/** Log lines already shown once, so only new ones slide in. */
const shownLogs = new WeakSet<object>()

export function Logs({ s }: { s: Session }) {
  useEffect(() => {
    // wait for the slide to finish: an immediate re-render must not cut it off
    const t = window.setTimeout(() => s.rt.logs.forEach((l) => shownLogs.add(l)), 500)
    return () => window.clearTimeout(t)
  })
  const color = (l: string) => (l === 'ERROR' ? 'text-red-400' : l === 'WARN' ? 'text-amber-400' : 'text-emerald-400')
  return (
    <div role="log" aria-label="Application log" className="h-full overflow-auto bg-[#0b0d11] p-2.5 font-mono text-[12px] text-slate-300">
      {s.rt.logs.length === 0 && <span className="text-slate-500">Deploy the application to see its log.</span>}
      {s.rt.logs.map((l, i) => <div key={i} className={`whitespace-pre-wrap break-words ${shownLogs.has(l) ? '' : 'lab-log-in'}`}><span className={color(l.level)}>{l.level.padEnd(5)}</span> {l.event && <span className="text-slate-500">[{l.event}] </span>}{l.where && l.where !== 'runtime' && <span className="text-sky-300">{l.where}: </span>}{l.msg}</div>)}
    </div>
  )
}

export function Systems({ s, bump }: { s: Session; bump: () => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const b = 'inline-flex min-h-[44px] items-center rounded-md border border-slate-300 px-3 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10'
  return (
    <div className="space-y-2.5 p-3 text-sm">
      <p className="text-xs text-slate-500">These are the systems your flows call. Break them on purpose and watch how your error handling reacts.</p>
      {s.rt.systems.map((x) => (
        <section key={x.id} className="rounded-lg border border-slate-200 p-2.5 dark:border-white/10" aria-label={x.name}>
          <div className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${!x.up ? 'lab-dot-down bg-red-500' : x.slow || x.failNext ? 'lab-dot-slow bg-amber-500' : 'lab-dot-up bg-emerald-500'}`} aria-hidden />
            <div className="min-w-0 flex-1"><div className="font-semibold">{x.name}</div><div className="font-mono text-[11px] text-slate-500">localhost:{x.port} · {!x.up ? 'DOWN' : x.slow ? 'UP, slow (times out)' : x.failNext ? `UP, next ${x.failNext} call(s) fail` : 'UP'} · {x.calls} call(s)</div></div></div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" className={b} onClick={() => { x.up = !x.up; bump() }}>{x.up ? 'Take down' : 'Bring up'}</button>
            <button type="button" className={b} onClick={() => { x.slow = !x.slow; bump() }}>{x.slow ? 'Make fast' : 'Make slow'}</button>
            <button type="button" className={b} onClick={() => { x.failNext = x.failNext ? 0 : 2; bump() }}>{x.failNext ? 'Stop failing' : 'Fail next 2 calls'}</button>
            <button type="button" className={`${b} inline-flex items-center gap-1`} aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)}>Calls <ChevronDown size={12} aria-hidden /></button>
          </div>
          {open === x.id && <ul className="mt-2 max-h-32 overflow-auto rounded bg-slate-100 p-1.5 font-mono text-[11.5px] dark:bg-black/30">{x.log.length === 0 ? <li className="text-slate-400">No calls yet.</li> : x.log.slice(-12).map((c, i) => <li key={i}>{c.method} {c.path} → {c.status}</li>)}</ul>}
        </section>
      ))}
      <section className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-white/10"><div className="mb-1 font-bold text-slate-500">Object Store</div>
        {s.rt.os.size === 0 ? <span className="text-slate-400">Empty. Flows that use os:store put their keys here.</span> : <ul className="font-mono">{[...s.rt.os.entries()].map(([k, v]) => <li key={k}>{k} → {JSON.stringify(v)}</li>)}</ul>}</section>
    </div>
  )
}

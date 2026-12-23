// Headless check of the Mule Lab runtime (src/courses/mulesoft/engine) and of every lab (solutions pass, starters do not).
// Run: npm run verify:mule
import { build } from 'esbuild'
import { pathToFileURL } from 'node:url'

const out = '/tmp/mulelab.bundle.mjs'
await build({ entryPoints: ['src/courses/mulesoft/engine/index.ts'], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error' })
const E = await import(pathToFileURL(out).href)
const { Runtime, Vfs, chain } = E

let checks = 0, bad = 0
const ok = (cond, msg) => { checks++; if (!cond) { bad++; console.log('FAIL:', msg) } }
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`)

const LISTEN = '<http:listener-config name="L"><http:listen-connection host="0.0.0.0" port="8081"/></http:listener-config>'
const REQ = (n, port) => `<http:request-config name="${n}"><http:request-connection host="localhost" port="${port}"/></http:request-config>`
const wrap = (body, extra = '') => `<?xml version="1.0" encoding="UTF-8"?>\n<mule xmlns="http://www.mulesoft.org/schema/mule/core" xmlns:http="http://www.mulesoft.org/schema/mule/http" xmlns:ee="http://www.mulesoft.org/schema/mule/ee/core" xmlns:os="http://www.mulesoft.org/schema/mule/os" xmlns:file="http://www.mulesoft.org/schema/mule/file">\n${LISTEN}\n${extra}\n${body}\n</mule>`
function boot(xml, { res = {}, server, queues, apim, db } = {}) {
  const p = new Vfs({ '/p/pom.xml': '<project><artifactId>t-app</artifactId></project>', '/p/src/main/mule/app.xml': xml, ...res })
  const rt = new Runtime(queues, apim, db)
  const d = rt.deploy(p, '/p', server ?? new Vfs())
  return { rt, d, p }
}
const get = (rt, path, query, headers) => rt.request({ method: 'GET', path, query, headers })
const post = (rt, path, body, headers = { 'content-type': 'application/json' }) => rt.request({ method: 'POST', path, body: typeof body === 'string' ? body : JSON.stringify(body), headers })

// ---- 1. hello
{
  const { rt, d } = boot(wrap('<flow name="hello"><http:listener config-ref="L" path="/hello"/><set-payload value="Hello Mule!"/></flow>'))
  ok(d.ok, 'hello deploys'); const r = get(rt, '/hello')
  eq([r.status, r.body], [200, 'Hello Mule!'], 'hello response')
  eq(r.steps.map((s) => s.kind), ['http:listener', 'set-payload'], 'hello trace kinds')
  eq(r.steps[1].before.payload, null, 'payload before set-payload'); eq(r.steps[1].after.payload, 'Hello Mule!', 'payload after set-payload')
  eq(get(rt, '/nope').status, 404, 'unknown path is 404'); ok(get(rt, '/nope').body.includes('No listener'), '404 message')
}
// ---- 2. greeting: choice, query params, custom error, error-response
const GREET = wrap(`<flow name="greet"><http:listener config-ref="L" path="/greetings/{name}" allowedMethods="GET"><http:error-response statusCode="#[vars.httpStatus default 500]"><http:body>#[payload]</http:body></http:error-response></http:listener>
  <set-variable variableName="lang" value="#[attributes.queryParams.lang default 'en']"/>
  <choice><when expression="#[vars.lang == 'en']"><set-payload value="#['Hello ' ++ attributes.uriParams.name]"/></when>
  <when expression="#[vars.lang == 'hi']"><set-payload value="#['Namaste ' ++ attributes.uriParams.name]"/></when>
  <otherwise><raise-error type="APP:UNSUPPORTED_LANGUAGE" description="#['Unsupported language: $(vars.lang)']"/></otherwise></choice>
  <error-handler><on-error-propagate type="APP:UNSUPPORTED_LANGUAGE"><set-variable variableName="httpStatus" value="#[400]"/><set-payload value="#[{ error: error.description }]"/></on-error-propagate></error-handler></flow>`)
{
  const { rt, d } = boot(GREET); ok(d.ok, 'greet deploys: ' + JSON.stringify(d.problems))
  eq(get(rt, '/greetings/Asha').body, 'Hello Asha', 'default language is en')
  eq(get(rt, '/greetings/Asha', { lang: 'hi' }).body, 'Namaste Asha', 'hindi')
  const bad = get(rt, '/greetings/Asha', { lang: 'xx' })
  eq([bad.status, bad.body], [400, '{"error":"Unsupported language: xx"}'], 'unsupported language maps to 400 through on-error-propagate + error-response')
  eq(post(rt, '/greetings/Asha', {}).status, 405, 'method not allowed')
  const ch = get(rt, '/greetings/Asha', { lang: 'hi' }).steps.filter((s) => s.kind === 'when').map((s) => s.note)
  eq(ch, ['false', 'true: this branch runs'], 'trace shows each when being evaluated in order')
}
// ---- 3. transform
{
  const { rt, d } = boot(wrap(`<flow name="sum"><http:listener config-ref="L" path="/sum" allowedMethods="POST"/>
   <ee:transform><ee:message><ee:set-payload><![CDATA[%dw 2.0
output application/json
---
{ count: sizeOf(payload.items), total: sum(payload.items map ($.qty * $.price)), note: "Order $(payload.id)" }]]></ee:set-payload></ee:message>
   <ee:variables><ee:set-variable variableName="orderId"><![CDATA[%dw 2.0
output application/json
---
payload.id]]></ee:set-variable></ee:variables></ee:transform></flow>`))
  ok(d.ok, 'transform deploys'); const r = post(rt, '/sum', { id: 'O-9', items: [{ qty: 2, price: 10 }, { qty: 1, price: 5.5 }] })
  eq(JSON.parse(r.body), { count: 2, total: 25.5, note: 'Order O-9' }, 'transform computes'); eq(r.steps[1].after.vars.orderId, 'O-9', 'transform sets variable')
  ok(r.steps[1].thread === 'cpuIntensive', 'transform runs on the CPU intensive pool')
  const badj = post(rt, '/sum', '{nope'); eq(badj.status, 400, 'invalid JSON body is rejected')
  const e = post(rt, '/sum', { id: 'x', items: [{ qty: 'a', price: 1 }] }); ok(e.status === 500, 'a script error with no handler is a 500'); ok(e.steps.some((s) => s.status === 'error' && s.error.type === 'MULE:EXPRESSION'), 'script errors are MULE:EXPRESSION')
}
// ---- 4. http:request to a system, errors, error mapping
const CUST = (handlers) => wrap(`<flow name="profile"><http:listener config-ref="L" path="/customers/{id}"/>
  <http:request config-ref="C" method="GET" path="/customers/{id}"><http:uri-params>#[{ id: attributes.uriParams.id }]</http:uri-params></http:request>
  <set-payload value="#[{ id: payload.id, name: payload.name, tier: payload.tier }]"/>${handlers}</flow>`, REQ('C', 8082))
{
  const { rt, d } = boot(CUST('')); ok(d.ok, 'customer flow deploys: ' + JSON.stringify(d.problems))
  const r = get(rt, '/customers/C-1001'); eq(JSON.parse(r.body), { id: 'C-1001', name: 'Ada Lovelace', tier: 'gold' }, 'profile through the Customers System API')
  eq(r.net.length, 1, 'one network call recorded'); eq(r.steps[1].after.attributes.statusCode, 200, 'response attributes carry the status code')
  const nf = get(rt, '/customers/C-9'); eq(nf.status, 500, '404 from the system is an error, unhandled -> 500'); ok(nf.steps.some((s) => s.error?.type === 'HTTP:NOT_FOUND'), 'HTTP:NOT_FOUND raised'); eq(nf.net.map((n) => n.status), [404], 'a call that the system answers with an error status is recorded once in the network list')
  rt.systems.find((s) => s.id === 'customers-api').up = false
  ok(get(rt, '/customers/C-1001').steps.some((s) => s.error?.type === 'HTTP:CONNECTIVITY'), 'a system that is down raises HTTP:CONNECTIVITY')
  rt.systems.find((s) => s.id === 'customers-api').up = true; rt.systems.find((s) => s.id === 'customers-api').slow = true
  const sl = get(rt, '/customers/C-1001'); ok(sl.steps.some((s) => s.error?.type === 'HTTP:TIMEOUT'), 'a slow system raises HTTP:TIMEOUT'); ok(sl.ms >= 10000, 'a timeout costs simulated time (the documented default response timeout is 10000 ms)')
}
// ---- 4c. http:request responseTimeout (docs: HTTP connector reference, Response Timeout; default 10000 ms)
{
  const T = (attrs) => wrap(`<flow name="t"><http:listener config-ref="L" path="/t"/><http:request config-ref="C" method="GET" path="/customers/C-1001" ${attrs}/></flow>`, REQ('C', 8082))
  const slow = (attrs) => { const { rt, d } = boot(T(attrs)); ok(d.ok, 'responseTimeout app deploys: ' + JSON.stringify(d.problems)); rt.systems.find((x) => x.id === 'customers-api').slow = true; return get(rt, '/t') }
  const dflt = slow(''); ok(dflt.body.includes('Response timeout of 10000 ms exceeded') && dflt.ms >= 10000 && dflt.ms < 10100, 'a slow system times out after the default 10000 ms')
  const own = slow('responseTimeout="3000"'); ok(own.body.includes('Response timeout of 3000 ms exceeded') && own.ms >= 3000 && own.ms < 3100, 'responseTimeout changes how long the request waits')
  for (const bad of ['soon', '0', '-5']) { const { d } = boot(T(`responseTimeout="${bad}"`)); ok(!d.ok && d.problems.some((q) => q.message.includes('responseTimeout must be a number of milliseconds')), `responseTimeout="${bad}" is a deploy problem, not silently ignored`) }
}
// ---- 4b. http:request target variable (docs: Enrich Data with Target Variables)
{
  const T = (attrs) => wrap(`<flow name="t"><http:listener config-ref="L" path="/t" allowedMethods="POST"/>
  <http:request config-ref="C" method="GET" path="/customers/{id}" ${attrs}><http:uri-params>#[{ id: payload.customerId }]</http:uri-params></http:request>
  <set-payload value="#[{ payload: payload, vars: vars }]"/></flow>`, REQ('C', 8082))
  const out = (attrs, body = { id: 'O-1', customerId: 'C-1001' }) => { const { rt, d } = boot(T(attrs)); ok(d.ok, 'target app deploys: ' + JSON.stringify(d.problems)); return post(rt, '/t', body) }
  const plain = JSON.parse(out('').body); eq(plain.payload.id, 'C-1001', 'without target the response replaces the payload')
  const byDefault = JSON.parse(out('target="customer"').body)
  eq(byDefault.payload, { id: 'O-1', customerId: 'C-1001' }, 'with a target variable the payload stays what it was')
  eq(byDefault.vars.customer, { id: 'C-1001', name: 'Ada Lovelace', email: 'ada@example.com', tier: 'gold' }, 'the target variable holds the payload of the response by default')
  eq(JSON.parse(out('target="name" targetValue="#[payload.name]"').body).vars.name, 'Ada Lovelace', 'targetValue stores only what its expression returns')
  const msg = JSON.parse(out('target="m" targetValue="#[message]"').body).vars.m
  eq([msg.payload.name, msg.attributes.statusCode], ['Ada Lovelace', 200], 'targetValue #[message] keeps the payload and the attributes')
  const failed = out('target="customer"', { id: 'O-1', customerId: 'C-9' })
  ok(failed.status === 500 && failed.steps.some((s) => s.error?.type === 'HTTP:NOT_FOUND') && !failed.steps.some((s) => s.kind === 'set-payload'), 'when the operation fails the flow stops at it, so the target variable is never set or read')
}
// ---- 5. handler order and the real error chain
{
  eq(chain('HTTP:UNAUTHORIZED'), ['HTTP:UNAUTHORIZED', 'MULE:CLIENT_SECURITY', 'MULE:SECURITY', 'ANY'], 'real parent chain of HTTP:UNAUTHORIZED')
  eq(chain('APP:X'), ['APP:X', 'ANY'], 'custom errors sit directly under ANY')
  const mk = (first, second) => wrap(`<flow name="f"><http:listener config-ref="L" path="/f"/><raise-error type="MULE:CLIENT_SECURITY" description="nope"/><error-handler>
     ${first}${second}</error-handler></flow>`)
  const any = '<on-error-continue type="ANY"><set-payload value="ANY handler"/></on-error-continue>'
  const spec = '<on-error-continue type="MULE:CLIENT_SECURITY"><set-payload value="specific handler"/></on-error-continue>'
  const parent = '<on-error-continue type="MULE:SECURITY"><set-payload value="parent handler"/></on-error-continue>'
  eq(get(boot(mk(any, spec)).rt, '/f').body, 'ANY handler', 'ANY written first wins: first match in written order')
  eq(get(boot(mk(spec, any)).rt, '/f').body, 'specific handler', 'specific handler written first wins')
  eq(get(boot(mk(parent, any)).rt, '/f').body, 'parent handler', 'a handler for a parent type matches its child')
  const by = wrap(`<flow name="f"><http:listener config-ref="L" path="/f"/><raise-error type="APP:A" description="a"/><error-handler>
     <on-error-continue type="APP:B, APP:A"><set-payload value="listed"/></on-error-continue></error-handler></flow>`)
  eq(get(boot(by).rt, '/f').body, 'listed', 'a type list matches any listed type')
  const wh = wrap(`<flow name="f"><http:listener config-ref="L" path="/f"/><raise-error type="APP:A" description="boom"/><error-handler>
     <on-error-continue type="ANY" when="#[error.description == 'other']"><set-payload value="when-no"/></on-error-continue>
     <on-error-continue type="ANY" when="#[error.errorType.namespace == 'APP']"><set-payload value="when-yes"/></on-error-continue></error-handler></flow>`)
  eq(get(boot(wh).rt, '/f').body, 'when-yes', 'when expressions can read the error')
  const unmatched = wrap(`<flow name="f"><http:listener config-ref="L" path="/f"/><raise-error type="APP:A" description="x"/><error-handler><on-error-continue type="APP:B"><set-payload value="no"/></on-error-continue></error-handler></flow>`)
  eq(get(boot(unmatched).rt, '/f').status, 500, 'no matching handler: the error propagates')
  // continue vs propagate at the listener
  const cont = wrap(`<flow name="f"><http:listener config-ref="L" path="/f"><http:response statusCode="201"/><http:error-response statusCode="502"/></http:listener><raise-error type="APP:A" description="x"/><error-handler><on-error-continue type="APP:A"><set-payload value="recovered"/></on-error-continue></error-handler></flow>`)
  eq([get(boot(cont).rt, '/f').status], [201], 'on-error-continue returns the success response')
  const prop = cont.replace('on-error-continue', 'on-error-propagate').replace('</on-error-continue>', '</on-error-propagate>')
  eq([get(boot(prop).rt, '/f').status], [502], 'on-error-propagate returns the error response')
}
// ---- 6. validation problems, like Studio
{
  const prob = (xml, res) => boot(xml, { res }).d.problems.map((p) => p.message)
  ok(prob(wrap('<flow name="f"><http:listener config-ref="L" path="/f"/><raise-error type="HTTP:BAD" description="x"/></flow>')).some((m) => m.includes('belongs to a connector')), 'raise-error with the HTTP namespace is rejected')
  ok(prob(wrap('<flow name="f"><flow-ref name="ghost"/></flow>')).some((m) => m.includes("'ghost'")), 'flow-ref to a missing flow')
  ok(prob(wrap('<flow name="f"><frobnicate/></flow>')).some((m) => m.includes('not supported')), 'unknown element')
  ok(prob(wrap('<flow name="f"><http:listener config-ref="NOPE" path="/f"/></flow>')).some((m) => m.includes('config-ref')), 'listener with a missing config')
  ok(prob(wrap('<flow name="f"><logger message="x"/></flow><flow name="f"><logger message="y"/></flow>')).some((m) => m.includes('unique')), 'duplicate flow name')
  ok(prob(wrap('<flow name="f"><http:listener config-ref="L" path="${missing.path}"/></flow>')).some((m) => m.includes('placeholder')), 'unresolved placeholder')
  ok(prob('<mule><flow name="a"></mule>').some((m) => m.includes('XML error')), 'malformed XML is reported')
  const props = boot(wrap('<flow name="f"><http:listener config-ref="L" path="${api.path}"/><set-payload value="${api.greeting}"/></flow>', '<configuration-properties file="config.yaml"/>'),
    { res: { '/p/src/main/resources/config.yaml': 'api:\n  path: "/cfg"\n  greeting: hi # comment\n' } })
  ok(props.d.ok, 'properties resolve: ' + JSON.stringify(props.d.problems)); eq(get(props.rt, '/cfg').body, 'hi', 'placeholders come from config.yaml')
}
// ---- 7. scatter-gather
const SG = (r2) => wrap(`<flow name="s"><http:listener config-ref="L" path="/s"/>
  <scatter-gather><route><http:request config-ref="C" method="GET" path="/customers/C-1001"/></route>
  <route>${r2}</route></scatter-gather>
  <set-payload value="#[{ customer: payload[0].payload.name, orders: sizeOf(payload[1].payload) }]"/></flow>`, REQ('C', 8082) + REQ('O', 8083))
const ORD = '<http:request config-ref="O" method="GET" path="/orders"><http:query-params>#[{ customerId: \'C-1001\' }]</http:query-params></http:request>'
{
  const { rt, d } = boot(SG(ORD)); ok(d.ok, 'scatter-gather deploys: ' + JSON.stringify(d.problems))
  eq(JSON.parse(get(rt, '/s').body), { customer: 'Ada Lovelace', orders: 2 }, 'payload is an array of messages in route order')
  rt.systems.find((s) => s.id === 'orders-api').up = false
  const r = get(rt, '/s'); eq(r.status, 500, 'one failing route fails the whole router'); ok(r.steps.some((s) => s.error?.type === 'MULE:COMPOSITE_ROUTING'), 'MULE:COMPOSITE_ROUTING')
  const safe = boot(SG(`<try>${ORD}<error-handler><on-error-continue type="ANY"><set-payload value="#[[]]"/></on-error-continue></error-handler></try>`))
  safe.rt.systems.find((s) => s.id === 'orders-api').up = false
  eq(JSON.parse(get(safe.rt, '/s').body), { customer: 'Ada Lovelace', orders: 0 }, 'a try with on-error-continue gives a fallback so the router succeeds')
}
// ---- 7b. scatter-gather variable propagation and the ROUTING parent (docs: scatter-gather-concept, mule-error-concept)
{
  const V = wrap(`<flow name="v"><http:listener config-ref="L" path="/v"/>
  <set-variable variableName="keep" value="same"/><set-variable variableName="one" value="before"/>
  <scatter-gather><route><set-variable variableName="one" value="newValue"/><set-variable variableName="many" value="apple"/></route>
  <route><set-variable variableName="many" value="banana"/></route><route><logger message="nothing"/></route></scatter-gather>
  <set-payload value="#[{ keep: vars.keep, one: vars.one, many: vars.many }]"/></flow>`, '')
  const { rt, d } = boot(V); ok(d.ok, 'variable propagation app deploys: ' + JSON.stringify(d.problems))
  eq(JSON.parse(get(rt, '/v').body), { keep: 'same', one: 'newValue', many: ['apple', 'banana'] }, 'scatter-gather: unchanged variable stays, one changing route wins, several routes give a list')
  const R = wrap(`<flow name="r"><http:listener config-ref="L" path="/r"/>
  <try><scatter-gather><route><raise-error type="APP:BOOM"/></route><route><logger message="ok"/></route></scatter-gather>
  <error-handler><on-error-continue type="MULE:ROUTING"><set-payload value="caught by ROUTING"/></on-error-continue></error-handler></try></flow>`, '')
  const rr = boot(R); ok(rr.d.ok, 'ROUTING handler app deploys: ' + JSON.stringify(rr.d.problems))
  eq(get(rr.rt, '/r').body, 'caught by ROUTING', 'MULE:COMPOSITE_ROUTING is matched by its parent MULE:ROUTING')
}
// ---- 7c. Object Store errors (docs: object-store-to-store-and-retrieve, object-store-connector-reference)
{
  const OSF = (body) => wrap(`<flow name="o"><http:listener config-ref="L" path="/o"/><try>${body}<error-handler><on-error-continue type="ANY"><set-payload value="#[error.errorType.namespace ++ ':' ++ error.errorType.identifier]"/></on-error-continue></error-handler></try></flow>`, '')
  const run = (body) => { const b = boot(OSF(body)); ok(b.d.ok, 'os app deploys: ' + JSON.stringify(b.d.problems)); return get(b.rt, '/o').body }
  eq(run('<os:remove key="nope"/><set-payload value="removed"/>'), 'OS:KEY_NOT_FOUND', 'os:remove of a missing key raises OS:KEY_NOT_FOUND')
  eq(run('<set-payload value="#[null]"/><os:store key="k"/><set-payload value="stored"/>'), 'OS:NULL_VALUE', 'os:store of a null value raises OS:NULL_VALUE')
  eq(run('<set-payload value="#[null]"/><os:store key="k" failOnNullValue="false"/><set-payload value="skipped"/>'), 'skipped', 'failOnNullValue=false makes a null store do nothing')
}
// ---- 7d. File connector: a missing file raises FILE:ILLEGAL_PATH (docs: file-read)
{
  const F = wrap(`<flow name="f"><http:listener config-ref="L" path="/f"/><try><file:read path="/nope/missing.txt"/>
  <error-handler><on-error-continue type="FILE:ILLEGAL_PATH"><set-payload value="illegal path"/></on-error-continue></error-handler></try></flow>`, '')
  const b = boot(F); ok(b.d.ok, 'file app deploys: ' + JSON.stringify(b.d.problems))
  eq(get(b.rt, '/f').body, 'illegal path', 'file:read of a missing file raises FILE:ILLEGAL_PATH')
}
// ---- 7e. until-successful (docs: until-successful-scope)
{
  const U = wrap(`<flow name="u"><http:listener config-ref="L" path="/u"/><try><until-successful maxRetries="2" millisBetweenRetries="10"><raise-error type="APP:NOPE"/></until-successful>
  <error-handler><on-error-continue type="MULE:RETRY_EXHAUSTED"><set-payload value="#[error.description]"/></on-error-continue></error-handler></try></flow>`, '')
  const b = boot(U); ok(b.d.ok, 'until-successful app deploys: ' + JSON.stringify(b.d.problems))
  const r = get(b.rt, '/u'); eq(r.body, "'until-successful' retries exhausted", 'MULE:RETRY_EXHAUSTED carries the documented message')
  eq(r.steps.filter((s) => s.kind === 'attempt').length, 3, 'maxRetries=2 means 1 try plus 2 retries')
}
// ---- 7f. Anypoint MQ: ack modes, in flight, redelivery, DLQ, FIFO (docs: anypoint-mq-connector reference, anypoint-mq-ack)
{
  const MQ = '<anypoint-mq:config name="MQ"><anypoint-mq:connection url="https://mq-us-east-1.anypoint.mulesoft.com/api/v1" clientId="id" clientSecret="secret"/></anypoint-mq:config>'
  const PUB = '<flow name="in"><http:listener config-ref="L" path="/pub" allowedMethods="POST"/><anypoint-mq:publish config-ref="MQ" destination="orders"/><set-payload value="queued"/></flow>'
  const Q = [{ name: 'orders', dlq: 'orders-dlq', maxDeliveries: 3 }, { name: 'orders-dlq' }]
  const sub = (mode, body, extra = '') => wrap(`${PUB}<flow name="sub"><anypoint-mq:subscriber config-ref="MQ" destination="orders" acknowledgementMode="${mode}"${extra}/>${body}</flow>`, MQ)
  const cnt = (rt, n) => rt.broker.count(n)

  // AUTO: success acks, message gone
  let b = boot(sub('AUTO', '<os:store key="#[attributes.messageId]"><os:value>#[payload]</os:value></os:store>'), { queues: Q }); ok(b.d.ok, 'MQ app deploys: ' + JSON.stringify(b.d.problems))
  post(b.rt, '/pub', { id: 1 })
  eq([cnt(b.rt, 'orders'), cnt(b.rt, 'orders-dlq'), b.rt.os.size], [{ ready: 0, inflight: 0 }, { ready: 0, inflight: 0 }, 1], 'AUTO: a successful flow acks and the message is gone')
  eq(b.rt.mqLog.map((r) => r.outcome), ['acked'], 'AUTO: one delivery, acked')
  ok(b.rt.mqLog[0].steps.some((x) => x.kind === 'anypoint-mq:ack'), 'AUTO: the trace shows the implicit ack')

  // AUTO + poison message: nack, redelivered, DLQ after maxDeliveries
  b = boot(sub('AUTO', '<raise-error type="APP:POISON"/>'), { queues: Q })
  post(b.rt, '/pub', { id: 2 })
  eq([cnt(b.rt, 'orders'), cnt(b.rt, 'orders-dlq')], [{ ready: 0, inflight: 0 }, { ready: 1, inflight: 0 }], 'a poison message ends in the DLQ')
  eq(b.rt.mqLog.map((r) => r.delivery), [1, 2, 3], 'the poison message was delivered maxDeliveries (3) times')
  ok(b.rt.mqLog[0].steps.some((x) => x.kind === 'anypoint-mq:nack'), 'the trace shows the implicit nack')
  ok(b.rt.mqLog[2].outcome.includes('dead-letter'), 'the last delivery reports the move to the DLQ')

  // IMMEDIATE: acked before processing, a failure loses the message
  b = boot(sub('IMMEDIATE', '<raise-error type="APP:POISON"/>'), { queues: Q })
  post(b.rt, '/pub', { id: 3 })
  eq([cnt(b.rt, 'orders'), cnt(b.rt, 'orders-dlq')], [{ ready: 0, inflight: 0 }, { ready: 0, inflight: 0 }], 'IMMEDIATE: a failing flow loses the message (no DLQ either)')

  // MANUAL: stays in flight until the timeout, then is redelivered; ack with the ackToken removes it
  b = boot(sub('MANUAL', '<logger message="seen"/>'), { queues: Q })
  post(b.rt, '/pub', { id: 4 })
  eq(cnt(b.rt, 'orders'), { ready: 0, inflight: 1 }, 'MANUAL without ack: the message stays in flight')
  b.rt.advance(119_999); eq([cnt(b.rt, 'orders'), b.rt.mqLog.length], [{ ready: 0, inflight: 1 }, 1], 'still in flight just before the default 2 minute timeout')
  b.rt.advance(1); eq([cnt(b.rt, 'orders'), b.rt.mqLog.map((r) => r.delivery)], [{ ready: 0, inflight: 1 }, [1, 2]], 'after the timeout the message is redelivered (delivery 2)')
  b = boot(sub('MANUAL', '<anypoint-mq:ack config-ref="MQ" ackToken="#[attributes.ackToken]"/>'), { queues: Q })
  post(b.rt, '/pub', { id: 5 })
  eq([cnt(b.rt, 'orders'), b.rt.mqLog[0].outcome], [{ ready: 0, inflight: 0 }, 'acked'], 'MANUAL: anypoint-mq:ack with the ackToken removes the message')
  b = boot(sub('MANUAL', '<anypoint-mq:nack config-ref="MQ" ackToken="#[attributes.ackToken]"/>'), { queues: Q })
  post(b.rt, '/pub', { id: 6 })
  eq([cnt(b.rt, 'orders-dlq'), b.rt.mqLog.length], [{ ready: 1, inflight: 0 }, 3], 'MANUAL: a consumer that always nacks also ends in the DLQ after 3 deliveries')
  b = boot(sub('AUTO', '<try><anypoint-mq:ack config-ref="MQ" ackToken="nope"/><error-handler><on-error-continue type="ANYPOINT-MQ:ACKING"><logger message="bad token"/></on-error-continue></error-handler></try>'), { queues: Q })
  post(b.rt, '/pub', { id: 7 }); eq(b.rt.mqLog.map((r) => r.outcome), ['acked'], 'ack with an unknown token raises ANYPOINT-MQ:ACKING, which a handler can catch')
  b = boot(sub('MANUAL', '<logger message="x"/>', ' acknowledgementTimeout="10" acknowledgementTimeoutUnit="SECONDS"'), { queues: Q })
  post(b.rt, '/pub', { id: 8 }); b.rt.advance(10_000); eq(b.rt.mqLog.map((r) => r.delivery), [1, 2], 'acknowledgementTimeout on the subscriber overrides the queue default')

  // errors and deployment
  b = boot(wrap('<flow name="p"><http:listener config-ref="L" path="/p"/><try><anypoint-mq:publish config-ref="MQ" destination="missing"/><error-handler><on-error-continue type="ANYPOINT-MQ:DESTINATION_NOT_FOUND"><set-payload value="no queue"/></on-error-continue></error-handler></try></flow>', MQ), { queues: Q })
  eq(get(b.rt, '/p').body, 'no queue', 'publishing to a missing queue raises ANYPOINT-MQ:DESTINATION_NOT_FOUND')
  b = boot(wrap('<flow name="s"><anypoint-mq:subscriber config-ref="MQ" destination="missing"/><logger message="x"/></flow>', MQ), { queues: Q })
  ok(!b.d.ok && b.d.problems.some((x) => x.message.includes('does not exist in Anypoint MQ')), 'a subscriber on a missing queue fails the deployment')
  b = boot(wrap('<flow name="s"><anypoint-mq:subscriber destination="orders" acknowledgementMode="SOMETIMES"/><anypoint-mq:ack/></flow>', MQ), { queues: Q })
  ok(!b.d.ok && b.d.problems.length >= 3, 'missing config-ref, bad acknowledgementMode and missing ackToken are reported')

  // FIFO: order inside a message group, one in flight per group
  const F = [{ name: 'orders', type: 'fifo' }]
  const pub2 = '<flow name="in"><http:listener config-ref="L" path="/pub" allowedMethods="POST"/><anypoint-mq:publish config-ref="MQ" destination="orders" messageGroupId="#[attributes.queryParams.g]"/><set-payload value="queued"/></flow>'
  b = boot(wrap(`${pub2}<flow name="sub"><anypoint-mq:subscriber config-ref="MQ" destination="orders" acknowledgementMode="MANUAL"/><logger message="#[payload.n]"/></flow>`, MQ), { queues: F })
  for (const [g, n] of [['a', 1], ['a', 2], ['b', 3]]) b.rt.request({ method: 'POST', path: '/pub', query: { g }, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ n }) })
  eq(b.rt.mqLog.map((r) => r.messageId), ['msg-0001', 'msg-0003'], 'FIFO: one message in flight per group, the next of group a waits')
}
// ---- 7g. API Manager policies, autodiscovery (docs: client-id-based-policies, rate-limiting-and-throttling-sla-based-policies, policies-included-ip-allowlist, policies-included-jwt-validation)
{
  const { Apim, makeJwt } = E
  const def = () => new Apim({
    apis: [{ id: '5001', name: 'orders-api', tiers: [{ name: 'Free', limit: 2, windowMs: 10000 }, { name: 'Gold', limit: 5, windowMs: 10000 }] }],
    apps: [{ name: 'Mobile', clientId: 'abc', clientSecret: 's3' }, { name: 'Web', clientId: 'def', clientSecret: 's4' }, { name: 'Lonely', clientId: 'xyz', clientSecret: 's5' }],
    contracts: [{ clientId: 'abc', apiId: '5001', tier: 'Free' }, { clientId: 'def', apiId: '5001', tier: 'Gold' }],
  })
  const APP = (id = '5001', flowRef = 'orders') => wrap('<flow name="orders"><http:listener config-ref="L" path="/orders"/><set-payload value="ok"/></flow>', `<api-gateway:autodiscovery apiId="${id}" flowRef="${flowRef}"/>`)
  const cred = (id, secret) => ({ client_id: id, client_secret: secret })
  let apim = def(), b = boot(APP(), { apim }); ok(b.d.ok, 'autodiscovery app deploys: ' + JSON.stringify(b.d.problems))
  ok(b.rt.logs.some((l) => /paired with the API instance 'orders-api'/.test(l.msg)), 'autodiscovery logs the pairing')
  eq(get(b.rt, '/orders').status, 200, 'without policies the API is open')

  apim.addPolicy('5001', 'client-id-enforcement')
  eq([get(b.rt, '/orders').status, get(b.rt, '/orders', undefined, cred('abc', 'wrong')).status, get(b.rt, '/orders', undefined, cred('nobody', 's3')).status, get(b.rt, '/orders', undefined, cred('xyz', 's5')).status, get(b.rt, '/orders', undefined, cred('abc', 's3')).status], [401, 401, 401, 401, 200], 'Client ID Enforcement: missing, wrong, unknown and contract-less credentials get 401, a contract holder gets 200 (the flow is unchanged)')
  const rej = get(b.rt, '/orders'); ok(rej.steps.some((x) => x.kind === 'api-manager:policies' && /rejected with 401/.test(x.label)), 'the trace shows the policy decision before the flow runs'); eq(rej.steps.some((x) => x.kind === 'set-payload'), false, 'a rejected request never reaches the flow')

  apim.addPolicy('5001', 'rate-limiting-sla', { exposeHeaders: true })
  const m = () => get(b.rt, '/orders', undefined, cred('abc', 's3'))
  const r1 = m(), r2 = m(), r3 = m()
  eq([r1.status, r1.headers['x-ratelimit-remaining'], r1.headers['x-ratelimit-limit'], r2.status, r2.headers['x-ratelimit-remaining'], r3.status, r3.headers['x-ratelimit-remaining']], [200, '1', '2', 200, '0', 429, '0'], 'Rate Limiting SLA: Free tier allows 2 per window, then 429, with the X-Ratelimit headers when exposed')
  eq([1, 2, 3, 4, 5, 6].map(() => get(b.rt, '/orders', undefined, cred('def', 's4')).status), [200, 200, 200, 200, 200, 429], 'each contract has its own limiter and tier (Gold allows 5)')
  b.rt.advance(10000); eq(m().status, 200, 'a new window starts after the window length')
  apim.addPolicy('5001', 'rate-limiting-sla', {}); ok(m().headers['x-ratelimit-remaining'] === undefined, 'the X-Ratelimit headers are off unless Expose Headers is set')

  apim = def(); apim.addPolicy('5001', 'ip-allowlist', { ips: ['10.0.0.0/30', '192.168', '172.16.5.9'] }); b = boot(APP(), { apim })
  const ip = (x) => get(b.rt, '/orders', undefined, x ? { 'x-forwarded-for': x } : {})
  eq([ip('10.0.0.2').status, ip('10.0.0.9').status, ip('192.168.7.7').status, ip('192.169.0.1').status, ip('172.16.5.9').status, ip('172.16.5.10').status, ip().status], [200, 403, 200, 403, 200, 403, 403], 'IP Allowlist: subnet, prefix and exact entries; everything else (or no address) gets 403')
  eq(ip('8.8.8.8').body, 'IP is rejected', 'IP Allowlist answers "IP is rejected"')
  eq(ip('10.0.0.1, 8.8.8.8').status, 200, 'the first address of x-forwarded-for is the client')

  apim = def(); apim.addPolicy('5001', 'jwt-validation', { key: 'lab-key', audience: 'orders' }); b = boot(APP(), { apim })
  const tok = (claims, key = 'lab-key') => makeJwt(claims, key), exp = apim.nowSec() + 3600
  const jwt = (t) => get(b.rt, '/orders', undefined, t ? { authorization: 'Bearer ' + t } : {})
  eq([jwt(tok({ exp, aud: 'orders' })).status, jwt().status, jwt('not-a-token').status, jwt(tok({ exp, aud: 'orders' }, 'other-key')).status, jwt(tok({ exp: apim.nowSec() - 5, aud: 'orders' })).status, jwt(tok({ exp, aud: 'billing' })).status, jwt(tok({ exp, nbf: exp, aud: 'orders' })).status], [200, 400, 401, 401, 401, 401, 401], 'JWT Validation: valid 200, no token 400, garbage / bad signature / expired / wrong audience / not yet valid 401')

  // the quiet failure: a wrong apiId deploys fine and no policy applies
  apim = def(); apim.addPolicy('5001', 'client-id-enforcement'); b = boot(APP('9999'), { apim }); ok(b.d.ok, 'a wrong apiId does not stop the deployment')
  ok(b.rt.logs.some((l) => l.level === 'ERROR' && /no API with the id '9999'/.test(l.msg)), 'the wrong apiId is only visible as an error in the logs')
  eq(get(b.rt, '/orders').status, 200, 'with a wrong apiId the policies silently do not apply')
  b = boot(APP('5001', 'nope'), { apim: def() }); ok(!b.d.ok && b.d.problems.some((x) => /does not match any flow/.test(x.message)), 'autodiscovery flowRef must name a flow')
  b = boot(wrap('<flow name="orders"><scheduler><fixed-frequency frequency="1000"/></scheduler><logger message="x"/></flow>', '<api-gateway:autodiscovery apiId="5001" flowRef="orders"/>'), { apim: def() }); ok(!b.d.ok, 'autodiscovery flowRef must be a flow with an HTTP listener')
}
// ---- 7h. Database connector (docs: db-connector reference 1.14/1.16, database-insert-update-delete, db-connector-query, database-connector-troubleshooting)
{
  const USERS = () => new E.Database({ users: { columns: ['id', 'name', 'city'], pk: 'id', rows: [{ id: 1, name: 'Asha', city: 'Pune' }, { id: 2, name: 'Ben', city: 'Delhi' }, { id: 3, name: 'Chen', city: 'Pune' }] } })
  const CFG = '<db:config name="DB"><db:my-sql-connection host="localhost" port="3306" user="root" password="root" database="dev"/></db:config>'
  const flow = (name, path, body, extra = '') => `<flow name="${name}"><http:listener config-ref="L" path="${path}"/>${body}${extra}</flow>`
  const app = (flows) => wrap(flows, CFG)
  const db = USERS()
  const { rt, d } = boot(app([
    flow('byCity', '/city', '<db:select config-ref="DB"><db:sql>SELECT id, name FROM users WHERE city = :city ORDER BY id</db:sql><db:input-parameters>#[{ city: attributes.queryParams.city }]</db:input-parameters></db:select>'),
    flow('byName', '/by-name', '<db:select config-ref="DB"><db:sql>#["SELECT * FROM users WHERE name = \'$(attributes.queryParams.name)\'"]</db:sql></db:select>'),
    flow('safe', '/safe', '<db:select config-ref="DB"><db:sql>SELECT * FROM users WHERE name = :name</db:sql><db:input-parameters>#[{ name: attributes.queryParams.name }]</db:input-parameters></db:select>'),
    flow('add', '/add', '<db:insert config-ref="DB"><db:sql>INSERT INTO users (id, name, city) VALUES (:id, :name, :city)</db:sql><db:input-parameters>#[payload]</db:input-parameters></db:insert>', '<error-handler><on-error-continue type="DB:QUERY_EXECUTION"><set-payload value="#[{ duplicate: true, why: error.description }]"/></on-error-continue></error-handler>'),
    flow('move', '/move', '<db:update config-ref="DB"><db:sql>UPDATE users SET city = :city WHERE id = :id</db:sql><db:input-parameters>#[payload]</db:input-parameters></db:update>'),
    flow('drop', '/drop', '<db:delete config-ref="DB"><db:sql>DELETE FROM users WHERE id = :id</db:sql><db:input-parameters>#[{ id: attributes.queryParams.id }]</db:input-parameters></db:delete>'),
    flow('bulk', '/bulk', '<db:bulk-insert config-ref="DB" target="counts"><db:sql>INSERT INTO users (id, name, city) VALUES (:id, :name, :city)</db:sql><db:bulk-input-parameters>#[payload]</db:bulk-input-parameters></db:bulk-insert><set-payload value="#[{ counts: vars.counts }]"/>'),
    flow('bulkUp', '/bulk-up', '<db:bulk-update config-ref="DB"><db:sql>UPDATE users SET city = :city WHERE id = :id</db:sql><db:bulk-input-parameters>#[payload]</db:bulk-input-parameters></db:bulk-update>'),
    flow('capped', '/capped', '<db:select config-ref="DB" maxRows="2"><db:sql>SELECT id FROM users ORDER BY id</db:sql></db:select>'),
    flow('cappedBad', '/capped-bad', '<db:select config-ref="DB" maxRows="lots"><db:sql>SELECT id FROM users</db:sql></db:select>'),
    flow('badSql', '/bad', '<db:select config-ref="DB"><db:sql>SELEC * FROM users</db:sql></db:select>'),
    flow('mismatch', '/mismatch', '<db:select config-ref="DB"><db:sql>DELETE FROM users</db:sql></db:select>'),
    flow('missingParam', '/missing', '<db:select config-ref="DB"><db:sql>SELECT * FROM users WHERE id = :id</db:sql></db:select>'),
    flow('safeConn', '/conn', '<db:select config-ref="DB"><db:sql>SELECT * FROM users</db:sql></db:select>', '<error-handler><on-error-continue type="DB:CONNECTIVITY"><set-payload value="#[\'down: \' ++ error.errorType.identifier]"/></on-error-continue></error-handler>'),
  ].join('\n')), { db })
  ok(d.ok, 'db app deploys: ' + JSON.stringify(d.problems))
  const names = (r) => JSON.parse(r.body)
  // select: Array of Object; named parameters bound from input-parameters
  eq(names(get(rt, '/city', { city: 'Pune' })), [{ id: 1, name: 'Asha' }, { id: 3, name: 'Chen' }], 'db:select returns an array of objects, filtered by a bound parameter')
  const sel = get(rt, '/city', { city: 'Pune' }).steps.find((x) => x.kind === 'db:select')
  eq([sel.note, sel.thread], ['2 rows', 'io'], 'trace: select step note and io thread')
  // maxRows (docs: Query a Database, Fetch size and Max rows)
  eq(names(get(rt, '/capped')), [{ id: 1 }, { id: 2 }], 'maxRows="2" returns only the first two rows')
  eq(get(rt, '/capped').steps.find((x) => x.kind === 'db:select').note, '2 of 3 rows (maxRows 2)', 'the trace says how many rows maxRows cut')
  eq(get(rt, '/capped-bad').steps.find((x) => x.status === 'error').error.type, 'MULE:EXPRESSION', 'a maxRows that is not a number fails loudly')
  // injection: concatenation vs parameters (docs: do not write SELECT ... = #[payload]; input parameters protect against SQL injection)
  const evil = "x' OR '1'='1"
  eq(names(get(rt, '/by-name', { name: evil })).length, 3, 'concatenated input changes the query and returns every row')
  eq(names(get(rt, '/safe', { name: evil })), [], 'a bound parameter stays a value and matches nothing')
  const last = db.log[db.log.length - 1], inj = db.log[db.log.length - 2]
  ok(inj.sql.includes("OR '1'='1") && Object.keys(inj.params).length === 0, 'the log shows the attack inside the executed SQL')
  eq([last.sql, last.params], ['SELECT * FROM users WHERE name = :name', { name: evil }], 'the log shows the SQL unchanged and the value beside it')
  // insert: Statement Result with affectedRows and an empty generatedKeys map
  eq(names(post(rt, '/add', { id: 4, name: 'Dev', city: 'Goa' })), { affectedRows: 1, generatedKeys: {} }, 'db:insert outputs a Statement Result')
  eq(db.tables.users.rows.length, 4, 'the inserted row is in the table')
  const dup = names(post(rt, '/add', { id: 4, name: 'Dev again', city: 'Goa' }))
  eq(dup.duplicate, true, 'a duplicate primary key raises DB:QUERY_EXECUTION, caught by type'); ok(db.log[db.log.length - 1].error?.startsWith('DB:QUERY_EXECUTION'), 'the failed statement is marked in the statement log'); ok(db.log[db.log.length - 2].error === undefined, 'a statement that worked has no error mark'); eq(db.tables.users.rows.length, 4, 'the duplicate was not inserted')
  eq(names(post(rt, '/move', { id: 4, city: 'Pune' })), { affectedRows: 1, generatedKeys: {} }, 'db:update outputs a Statement Result')
  eq(db.tables.users.rows.find((x) => x.id === 4).city, 'Pune', 'the update changed the row')
  eq(names(get(rt, '/drop', { id: 4 })).affectedRows, 1, 'db:delete reports the affected rows'); eq(names(get(rt, '/drop', { id: 99 })).affectedRows, 0, 'deleting nothing is not an error')
  // bulk: list of maps in, Array of Number out, one error for the whole batch
  eq(names(post(rt, '/bulk', [{ id: 10, name: 'A', city: 'X' }, { id: 11, name: 'B', city: 'X' }])), { counts: [1, 1] }, 'db:bulk-insert returns an array of numbers (kept in the target variable)')
  eq(db.tables.users.rows.length, 5, 'both bulk rows are in the table')
  const bad = post(rt, '/bulk', [{ id: 20, name: 'C', city: 'X' }, { id: 10, name: 'dup', city: 'X' }, { id: 21, name: 'D', city: 'X' }])
  eq([bad.status, bad.steps.find((x) => x.status === 'error').error.type], [500, 'DB:QUERY_EXECUTION'], 'one failing row throws a single DB:QUERY_EXECUTION')
  eq(db.tables.users.rows.map((x) => x.id).filter((i) => i >= 20), [20], 'the batch stopped at the failing row and kept the row before it (docs: the driver decides; simplification labelled in the Guide)')
  eq(names(post(rt, '/bulk-up', [{ id: 1, city: 'Mumbai' }, { id: 2, city: 'Mumbai' }])), [1, 1], 'db:bulk-update returns an array of numbers')
  const notList = post(rt, '/bulk', { id: 30, name: 'E', city: 'X' })
  eq(notList.steps.find((x) => x.status === 'error').error.type, 'MULE:EXPRESSION', 'a bulk operation given an object instead of a list fails loudly')
  // errors
  eq(get(rt, '/bad').steps.find((x) => x.status === 'error').error.type, 'DB:BAD_SQL_SYNTAX', 'bad SQL raises DB:BAD_SQL_SYNTAX')
  eq(get(rt, '/mismatch').steps.find((x) => x.status === 'error').error.type, 'DB:QUERY_EXECUTION', 'db:select with a DELETE statement is named as a mistake')
  eq(get(rt, '/missing').steps.find((x) => x.status === 'error').error.type, 'DB:QUERY_EXECUTION', 'a :parameter without a value raises DB:QUERY_EXECUTION')
  ok(db.tables.users.rows.length === 6 && get(rt, '/mismatch').status === 500, 'the mismatched DELETE did not run')
  db.up = false
  eq(get(rt, '/conn').body, 'down: CONNECTIVITY', 'database down raises DB:CONNECTIVITY, caught by type and readable as error.errorType')
  eq(get(rt, '/city', { city: 'Pune' }).steps.find((x) => x.status === 'error').error.type, 'DB:CONNECTIVITY', 'select with the database down')
  db.up = true
  // the database belongs to the session: a redeploy keeps the data
  const before = db.tables.users.rows.length; rt.deploy(rt.project, '/p', rt.server)
  eq(db.tables.users.rows.length, before, 'redeploying the app does not reset the database')
  // clone is independent
  const copy = db.clone(); copy.run('DELETE FROM users'); eq(db.tables.users.rows.length, before, 'a cloned database does not touch the original')
  // validation, like Studio
  const probs = (xml) => boot(app(xml), { db: USERS() }).d.problems.map((x) => x.message)
  ok(probs(flow('f', '/x', '<db:select config-ref="NOPE"><db:sql>SELECT * FROM users</db:sql></db:select>')).some((m) => m.includes("no config named 'NOPE'")), 'unknown db config-ref is a problem')
  ok(probs(flow('f', '/x', '<db:select config-ref="DB"/>')).some((m) => m.includes('exactly one <db:sql>')), 'a missing <db:sql> is a problem')
  ok(probs(flow('f', '/x', '<db:bulk-insert config-ref="DB"><db:sql>INSERT INTO users (id, name, city) VALUES (:id, :name, :city)</db:sql><db:input-parameters>#[payload]</db:input-parameters></db:bulk-insert>')).some((m) => m.includes('<db:bulk-input-parameters>, not in <db:input-parameters>')), 'a bulk operation given <db:input-parameters> is a problem that names the right element')
  ok(probs(flow('f', '/x', '<db:insert config-ref="DB"><db:sql>INSERT INTO users (id, name, city) VALUES (:id, :name, :city)</db:sql><db:bulk-input-parameters>#[payload]</db:bulk-input-parameters></db:insert>')).some((m) => m.includes('belongs to the bulk operations')), 'a single operation given <db:bulk-input-parameters> is a problem')
  ok(boot(wrap(flow('f', '/x', '<logger message="x"/>'), '<db:config name="DB"/>')).d.problems.some((m) => m.message.includes('needs a connection element')), 'a <db:config> without a connection is a problem')
}
// ---- 7j. Batch (docs: Batch Processing, Batch Job Phases, Batch Component Reference, Handling Errors During Batch Job, Batch Errors)
{
  const L = (n, m) => `<logger level="INFO" message="${m}" category="${n}"/>`
  const flow = (name, path, job, after = '') => `<flow name="${name}"><http:listener config-ref="L" path="${path}"/>${job}${after}</flow>`
  const BAD3 = '<choice><when expression="#[payload == 3]"><raise-error type="APP:BAD" description="bad record 3"/></when></choice>'
  const DONE = `<batch:on-complete>${L('DONE', "#['done ' ++ (payload.successfulRecords as String) ++ '/' ++ (payload.failedRecords as String) ++ '/' ++ (payload.totalRecords as String)]")}</batch:on-complete>`
  const job = (attrs, steps, oc = DONE) => `<batch:job jobName="J" ${attrs}><batch:process-records>${steps}</batch:process-records>${oc}</batch:job>`
  const bt = boot(wrap([
    flow('ok', '/ok', job('maxFailedRecords="-1"', `<batch:step name="s1"><set-payload value="#[payload * 10]"/></batch:step><batch:step name="s2" acceptExpression="#[payload > 20]">${L('BIG', "#['big ' ++ (payload as String)]")}</batch:step>`), '<set-payload value="accepted"/>'),
    flow('stop', '/stop', job('', `<batch:step name="s1">${BAD3}</batch:step><batch:step name="s2">${L('S2', 'step 2 ran')}</batch:step>`)),
    flow('carry', '/carry', job('maxFailedRecords="-1"', `<batch:step name="s1">${BAD3}</batch:step><batch:step name="s2">${L('S2', "#['s2 ' ++ (payload as String)]")}</batch:step><batch:step name="fails" acceptPolicy="ONLY_FAILURES">${L('F', "#['failed ' ++ (payload as String) ++ ': ' ++ Batch::getLastError().description]")}</batch:step><batch:step name="every" acceptPolicy="ALL">${L('A', "#['all ' ++ (payload as String) ++ ' ' ++ (Batch::isFailedRecord() as String)]")}</batch:step>`)),
    flow('limit', '/limit', job('maxFailedRecords="2"', `<batch:step name="s1"><choice><when expression="#[payload > 2]"><raise-error type="APP:BAD" description="bad"/></when></choice></batch:step><batch:step name="s2">${L('S2', 'step 2 ran')}</batch:step>`)),
    flow('vars', '/vars', `<set-variable variableName="v" value="before"/>` + job('', `<batch:step name="s1"><set-variable variableName="v" value="#['rec' ++ (payload as String)]"/></batch:step><batch:step name="s2">${L('S2V', "#['S2V ' ++ vars.v]")}</batch:step>`, `<batch:on-complete>${L('OCV', "#['v=' ++ vars.v ++ ' id=' ++ (vars.batchJobInstanceId != null as String)]")}</batch:on-complete>`), L('AFTER', "#['after v=' ++ vars.v]")),
    flow('agg', '/agg', job('', `<batch:step name="s1"><batch:aggregator size="2">${L('AGG', "#['size ' ++ (sizeOf(payload) as String)]")}</batch:aggregator></batch:step>`)),
    flow('stream', '/stream', job('', `<batch:step name="s1"><batch:aggregator streaming="true">${L('STR', "#['stream ' ++ (sizeOf(payload) as String)]")}</batch:aggregator></batch:step><batch:step name="s2">${L('S2', "#['kept ' ++ (payload as String)]")}</batch:step>`)),
    flow('target', '/target', job('target="orig"', `<batch:step name="s1">${L('X', 'x')}</batch:step>`), '<set-payload value="#[{ orig: vars.orig, payload: payload }]"/>'),
    flow('dup', '/dup', job('jobInstanceId="#[\'same\']"', `<batch:step name="s1">${L('X', 'x')}</batch:step>`, '')),
    flow('noOc', '/no-oc', job('maxFailedRecords="-1"', `<batch:step name="s1">${BAD3}</batch:step>`, '')),
  ].join('\n')))
  ok(bt.d.ok, 'batch app deploys: ' + JSON.stringify(bt.d.problems))
  const msgs = (r, cat) => r.logs.filter((l) => l.where === cat || l.msg.startsWith(cat)).map((l) => l.msg)
  // the flow does not wait, and the report is the payload of on-complete
  const r1 = post(bt.rt, '/ok', [1, 2, 3, 4, 5])
  eq([r1.status, r1.body], [200, 'accepted'], 'the flow answers without waiting for the batch job')
  eq(r1.logs.filter((l) => l.msg.startsWith('big')).map((l) => l.msg), ['big 30', 'big 40', 'big 50'], 'step 2 only accepts records that pass its acceptExpression, on the values step 1 produced')
  ok(r1.logs.some((l) => l.msg === 'done 5/0/5'), 'on-complete receives the report: successfulRecords, failedRecords, totalRecords')
  const inst = r1.steps.find((s) => s.kind === 'batch-instance')
  eq(inst.thread, 'batch', 'the instance runs on its own thread, after the response'); ok(r1.steps.findIndex((s) => s.kind === 'batch-instance') > r1.steps.findIndex((s) => s.label.startsWith('set-payload')), 'the trace shows the instance after the flow finished')
  eq(r1.steps.filter((s) => s.kind === 'batch-step').map((s) => s.label), ['batch step s1', 'batch step s2'], 'one trace step per batch step')
  ok(r1.steps.find((s) => s.kind === 'batch-step').note.includes('5 of 5 records accepted'), 'the step note says how many records it accepted')
  ok(r1.steps.filter((s) => s.kind === 'set-payload' && s.depth >= 3).length <= 2, 'the trace shows only the first two records of a step')
  // default maxFailedRecords is 0: the first failed record stops the instance, on-complete still runs
  const r2 = post(bt.rt, '/stop', [1, 2, 3, 4, 5])
  ok(!r2.logs.some((l) => l.msg === 'step 2 ran'), 'maxFailedRecords defaults to 0: step 2 never runs after the first failure')
  ok(r2.logs.some((l) => /has reached the max allowed number of failed records/.test(l.msg)) && r2.logs.some((l) => /Instance status is FAILED_PROCESS_RECORDS/.test(l.msg)), 'the engine logs the stop and the status FAILED_PROCESS_RECORDS (messages from the docs)')
  ok(r2.logs.some((l) => l.msg === 'done 2/1/5'), 'on-complete runs after a job stopped by maxFailedRecords (docs: it skips straight to On Complete)')
  ok(r2.steps.find((s) => s.kind === 'batch-instance').note.includes('FAILED_PROCESS_RECORDS'), 'the trace names the status')
  // -1: every record goes on; policies and Batch:: functions
  const r3 = post(bt.rt, '/carry', [1, 2, 3, 4])
  eq(r3.logs.filter((l) => l.msg.startsWith('s2 ')).map((l) => l.msg), ['s2 1', 's2 2', 's2 4'], 'NO_FAILURES (the default) skips the record that failed in an earlier step')
  eq(r3.logs.filter((l) => l.msg.startsWith('failed ')).map((l) => l.msg), ['failed 3: bad record 3'], 'ONLY_FAILURES accepts only the failed record, and Batch::getLastError() describes the error')
  eq(r3.logs.filter((l) => l.msg.startsWith('all ')).map((l) => l.msg), ['all 1 false', 'all 2 false', 'all 3 true', 'all 4 false'], 'ALL accepts every record; Batch::isFailedRecord() tells them apart')
  ok(r3.logs.some((l) => l.msg === 'done 3/1/4'), 'the report counts three successes and one failure')
  eq(r3.logs.filter((l) => l.msg.startsWith('Found error processing record on step')).length, 1, 'the first failure of an error is logged once per step (docs wording)')
  ok(r3.logs.some((l) => l.msg.includes('* APP:BAD * s1 * 1 *')), 'the error summary lists type, step and count')
  // limit: reached (see CLAUDE.md: the docs disagree about "exceeds" and "reaches")
  const r4 = post(bt.rt, '/limit', [1, 2, 3, 4, 5, 6])
  ok(!r4.logs.some((l) => l.msg === 'step 2 ran') && r4.logs.some((l) => l.msg === 'done 2/2/6'), 'a limit of 2 stops the instance when the second record has failed')
  // variables: per record through the steps, not back to on-complete or the flow
  const r5 = post(bt.rt, '/vars', [1, 2])
  eq(r5.logs.filter((l) => l.msg.startsWith('S2V ')).map((l) => l.msg), ['S2V rec1', 'S2V rec2'], 'a variable set in one step reaches the same record in the next step')
  ok(r5.logs.some((l) => l.msg === 'v=before id=true'), 'on-complete sees the variables the job started with plus batchJobInstanceId, not the changes made while processing')
  ok(r5.logs.some((l) => l.msg === 'after v=before'), 'the flow after the job keeps the variables it had before the job')
  // aggregators
  eq(post(bt.rt, '/agg', [1, 2, 3, 4, 5]).logs.filter((l) => l.msg.startsWith('size ')).map((l) => l.msg), ['size 2', 'size 2', 'size 1'], 'an aggregator with size=2 gets arrays of 2, the last one smaller')
  const r6 = post(bt.rt, '/stream', [1, 2, 3, 4, 5])
  eq(r6.logs.filter((l) => l.msg.startsWith('stream ')).map((l) => l.msg), ['stream 5'], 'a streaming aggregator gets every record in one array')
  eq(r6.logs.filter((l) => l.msg.startsWith('kept ')).length, 5, 'records still reach the next step after an aggregator')
  // target keeps the input; the payload after the job is not the input
  const r7 = post(bt.rt, '/target', [1, 2])
  eq(JSON.parse(r7.body).orig, [1, 2], 'target stores the job input in a variable'); eq(JSON.parse(r7.body).payload, null, 'without it the input is gone after the job (what the payload is instead is unverified)')
  // input and ids
  const r8 = post(bt.rt, '/ok', '"abc"'); eq(r8.steps.find((s) => s.status === 'error').error.type, 'MULE:EXPRESSION', 'a payload that cannot be split fails the whole event with MULE:EXPRESSION'); ok(r8.steps.find((s) => s.status === 'error').error.description.includes('Expecting Array or Object but got String'), 'with the docs wording')
  post(bt.rt, '/dup', [1]); const r9 = post(bt.rt, '/dup', [1])
  ok(r9.steps.find((s) => s.status === 'error').error.description.includes("already has an instance with id 'same'"), 'a repeated jobInstanceId is an error (docs wording)')
  // no on-complete: the engine writes its own summary
  ok(post(bt.rt, '/no-oc', [1, 2, 3]).logs.some((l) => l.msg === "Finished execution for instance '00000000-0000-4000-8000-000000000012' of job 'J'. Total Records processed: 3. Successful records: 2. Failed Records: 1" || /^Finished execution for instance '.*' of job 'J'\. Total Records processed: 3\. Successful records: 2\. Failed Records: 1$/.test(l.msg)), 'with an empty On Complete the engine logs the standard summary (docs wording)')
  // Studio-style validation
  const bp = (xml) => boot(wrap(xml)).d.problems.map((x) => x.message)
  const f1 = (j) => flow('f', '/x', j)
  ok(bp(f1('<batch:job jobName="J"><batch:process-records/></batch:job>')).some((m) => m.includes('at least one <batch:step>')), 'a job without a step is a problem')
  ok(bp(f1('<batch:job jobName="J"><batch:process-records><batch:step name="s"><batch:aggregator size="2" streaming="true"/></batch:step></batch:process-records></batch:job>')).some((m) => m.includes('size or streaming, but not both')), 'an aggregator with both size and streaming is a problem')
  ok(bp(f1('<batch:job jobName="J"><batch:process-records><batch:step name="s"><batch:aggregator/></batch:step></batch:process-records></batch:job>')).some((m) => m.includes('size or streaming')), 'an aggregator with neither is a problem')
  ok(bp(f1('<batch:job jobName="J"><batch:process-records><batch:step name="s" acceptPolicy="SOME"/></batch:process-records></batch:job>')).some((m) => m.includes('acceptPolicy must be')), 'an unknown acceptPolicy is a problem')
  ok(bp(f1('<batch:job jobName="J"><batch:process-records><batch:step name="s" accept-policy="ALL"/></batch:process-records></batch:job>')).some((m) => m.includes('The attribute is acceptPolicy')), 'the accept-policy spelling is named')
  ok(bp(f1('<batch:job><batch:process-records><batch:step name="s"/></batch:process-records></batch:job>')).some((m) => m.includes('needs a jobName')), 'a job without a name is a problem')
  ok(bp(f1('<batch:job jobName="J"><batch:process-records><batch:step name="s"/><batch:step name="s"/></batch:process-records></batch:job>')).some((m) => m.includes("Two batch steps are called 's'")), 'duplicate step names are a problem')
  ok(bp(f1('<batch:job jobName="J" maxFailedRecords="-5"><batch:process-records><batch:step name="s"/></batch:process-records></batch:job>')).some((m) => m.includes('maxFailedRecords must be')), 'maxFailedRecords below -1 is a problem')
}
// ---- 7l. CloudHub 2.0 / Runtime Manager and anypoint-cli-v4 (docs: Anypoint CLI 4.x CLI for Cloudhub 2.0, Authentication; CloudHub 2.0 Updating Apps)
{
  const DEF = { credentials: { clientId: 'ci', clientSecret: 'sec' }, environments: ['Sandbox', 'Production'], targets: [{ id: 't1', runtimeVersions: ['4.6.0', '4.9.0'] }],
    assets: [{ artifactId: 'orders', versions: [{ version: '1.0.0', requires: ['db'] }, { version: '1.1.0', requires: ['db'] }, { version: '1.2.0', requires: ['db', 'batch'] }] }],
    apps: [{ name: 'orders', env: 'Sandbox', target: 't1', runtimeVersion: '4.6.0', artifactId: 'orders', assetVersion: '1.1.0', replicas: 2, updateStrategy: 'recreate', properties: { db: 'x' } },
           { name: 'orders', env: 'Production', target: 't1', runtimeVersion: '4.6.0', artifactId: 'orders', assetVersion: '1.0.0', replicas: 1, properties: { db: 'p' } }] }
  const mk = (env = {}) => { const fs = new Vfs({ '/h/a.properties': '# sandbox\ndb: x\nbatch: 5\n' }); fs.mkdirp('/h/logs'); const c = new E.CloudHub(DEF); const sh = (...a) => c.cli(a, { env, fs, cwd: '/h' }); return { c, fs, sh } }
  const login = (sh) => { sh('conf', 'client_id', 'ci'); sh('conf', 'client_secret', 'sec') }
  const has = (s, re, msg) => ok(re.test(s), msg + ' | got: ' + s.slice(0, 160).replace(/\n/g, ' / '))
  // credentials: flags beat environment variables, which beat the credentials file (docs: Authentication)
  { const { sh } = mk(); has(sh('runtime-mgr:application:list'), /not logged in/, 'no credentials is an error')
    sh('conf', 'client_id', 'ci'); sh('conf', 'client_secret', 'nope'); has(sh('runtime-mgr:application:list'), /Unauthorized/, 'wrong secret is rejected')
    has(sh('conf', 'client_secret'), /\*{4}/, 'the secret is not printed'); has(sh('conf', 'colour', 'red'), /not a setting/, 'conf knows only the documented keys')
    sh('conf', 'client_secret', 'sec'); has(sh('runtime-mgr:application:list'), /orders/, 'right credentials from conf work') }
  { const { sh } = mk({ ANYPOINT_CLIENT_ID: 'ci', ANYPOINT_CLIENT_SECRET: 'bad' }); sh('conf', 'client_id', 'ci'); sh('conf', 'client_secret', 'sec')
    has(sh('runtime-mgr:application:list'), /Unauthorized/, 'environment variables override the credentials file')
    has(sh('runtime-mgr:application:list', '--client_id', 'ci', '--client_secret', 'sec'), /orders/, 'command-line flags override environment variables') }
  // default environment is Production (docs); both command spellings (colon or space) are the same command
  { const { sh } = mk(); login(sh)
    const prod = sh('runtime-mgr:application:list'), sbx = sh('runtime-mgr', 'application', 'list', '--environment', 'Sandbox')
    has(prod, /orders\s+Running\s+t1\s+4\.6\.0\s+1 x 0\.1/, 'with no --environment the CLI reads Production'); has(sbx, /orders\s+Running\s+t1\s+4\.6\.0\s+2 x 0\.1/, 'a space separates command words as well as a colon')
    has(sh('runtime-mgr:application:list', '--environment', 'Nowhere'), /no environment named 'Nowhere'/, 'an unknown environment is an error')
    has(sh('runtime-mgr:application:describe', 'orders', '--environment', 'Sandbox', '--bogus', '1'), /Nonexistent flag: --bogus/, 'an unknown flag fails loudly')
    has(sh('runtime-mgr:application:explode'), /not a command this simulator knows/, 'an unknown command fails loudly') }
  // deploy: positional and flag forms, defaults and the documented rules
  { const { c, sh } = mk(); login(sh)
    has(sh('runtime-mgr:application:deploy', 'n1', 't1', '4.6.0', 'orders', '--assetVersion', '1.1.0', '--property', 'db:1'), /configuration \w+ applied \(rolling\)/, 'positional deploy works and defaults to rolling')
    const a = c.get('n1', 'Production'); eq([a.configs[0].replicas, a.configs[0].replicaSize], [1, 0.1], 'defaults: 1 replica of 0.1 vCores (docs)')
    has(sh('runtime-mgr:application:deploy', '--name', 'n2', '--deploymentTargetId', 't1', '--runtimeVersion', '4.6.0', '--artifactId', 'orders', '--assetVersion', '1.1.0', '--property', 'db:1', '--environment', 'Sandbox'), /applied/, 'the same four values as flags work')
    const d = (...x) => sh('runtime-mgr:application:deploy', 'z', 't1', '4.6.0', 'orders', '--assetVersion', '1.1.0', '--property', 'db:1', '--environment', 'Sandbox', ...x)
    has(d('--replicas', '0'), /above 0/, '--replicas must be above 0 (docs)'); has(d('--clustered'), /at least two replicas/, '--clustered needs two replicas (docs)')
    has(d('--clustered', '--replicas', '2'), /applied/, 'clustered with two replicas is fine'); has(sh('runtime-mgr:application:deploy', 'z2', 't1', '4.6.0', 'orders', '--assetVersion', '1.1.0', '--property', 'db:1', '--replicaSize', '5', '--environment', 'Sandbox'), /four vCores/, 'a replica is at most 4 vCores (docs)')
    const bad = (target, rv, art, ver) => sh('runtime-mgr:application:deploy', 'q', target, rv, art, '--assetVersion', ver, '--environment', 'Sandbox')
    has(bad('t9', '4.6.0', 'orders', '1.1.0'), /no deployment target 't9'/, 'unknown target'); has(bad('t1', '3.9.0', 'orders', '1.1.0'), /Mule 3\.9\.0 is not available/, 'unknown runtime version')
    has(bad('t1', '4.6.0', 'ghost', '1.1.0'), /no asset 'ghost'/, 'unknown Exchange asset'); has(bad('t1', '4.6.0', 'orders', '9.9.9'), /no version '9\.9\.9'/, 'unknown asset version')
    has(sh('runtime-mgr:application:deploy', 'n1', 't1', '4.6.0', 'orders', '--assetVersion', '1.1.0'), /already exists/, 'deploying an existing name points at modify')
    has(sh('runtime-mgr:application:deploy', 'y', 't1', '4.6.0', 'orders', '--property', 'db:1', '--environment', 'Sandbox'), /No --assetVersion given: using the latest/, 'a missing --assetVersion uses the latest and says so')
    has(sh('runtime-mgr:application:deploy', 'x', 't1', '4.6.0', 'orders', '--assetVersion', '1.1.0', '--javaVersion', '11'), /8 or 17/, '--javaVersion is 8 or 17 (docs)')
    has(sh('runtime-mgr:application:deploy', 'x', 't1', '4.6.0', 'orders', '--assetVersion', '1.1.0', '--releaseChannel', 'BETA'), /NONE, EDGE or LTS/, '--releaseChannel is NONE, EDGE or LTS (docs)') }
  // modify: a failing update rolls back; --property replaces ALL properties (docs); rolling keeps the app running, recreate does not
  { const { c, fs, sh } = mk(); login(sh); const M = (...x) => sh('runtime-mgr:application:modify', 'orders', '--environment', 'Sandbox', ...x)
    const before = c.get('orders', 'Sandbox').current
    const f = M('--assetVersion', '1.2.0'); has(f, /FAILED.*'Update failed'.*Rolled back to \w+/, 'a version that cannot start is Update failed and rolled back')
    const sb = c.get('orders', 'Sandbox'); eq([sb.current, c.status(sb), sb.configs[0].status], [before, 'Running', 'Update failed'], 'after the rollback the old configuration still runs and the failed one is kept in the history')
    const failedSpec = sb.configs[0].hash; has(sh('runtime-mgr:application:logs', 'orders', failedSpec, '--environment', 'Sandbox'), /property 'batch' is not set/, 'the failed configuration log says what is missing')
    has(M('--assetVersion', '1.2.0', '--property', 'batch:5'), /FAILED/, '--property alone replaces every existing property, so db is gone and the update fails')
    has(sh('runtime-mgr:application:logs', 'orders', c.get('orders', 'Sandbox').configs[0].hash, '--environment', 'Sandbox'), /property 'db' is not set/, '...and the log names the property that was wiped')
    has(M('--assetVersion', '1.2.0', '--propertiesFile', '/h/a.properties'), /applied \(recreate\)/, '--propertiesFile replaces them with the file (name: value lines) and a modify keeps the old strategy')
    const rc = c.get('orders', 'Sandbox').configs[0]; ok(rc.rollout.some((s) => s.appStatus === 'Not running'), 'recreate stops the app during the update'); eq(Object.keys(rc.properties).sort(), ['batch', 'db'], 'the file gave both properties')
    has(M('--assetVersion', '1.1.0', '--updateStrategy', 'rolling'), /applied \(rolling\)/, 'the strategy can be changed'); const rl = c.get('orders', 'Sandbox').configs[0]
    ok(rl.rollout.every((s) => s.appStatus === 'Running'), 'a rolling update keeps the app running at every step'); ok(rl.rollout.some((s) => s.replicas.some((r) => r.includes('1.2.0 -> 1.1.0'))), 'two versions run side by side during a rolling update (docs)')
    has(M('--replicas', '3', '--updateStrategy', 'oops'), /rolling or recreate/, 'a bad strategy is refused'); has(M('extra'), /certificateName/, 'the docs\' stray <certificateName> argument is explained, not silently accepted')
    ok(c.get('orders', 'Sandbox').configs.length <= 10, 'only the last 10 configurations are kept (docs)')
    // logs saved into a project folder
    const spec = c.get('orders', 'Sandbox').current; has(sh('runtime-mgr:application:download-logs', 'orders', '/h/logs', spec, '--environment', 'Sandbox'), /Saved \/h\/logs\/orders-\w+\.log/, 'download-logs writes a file'); ok(fs.read('/h/logs/orders-' + spec + '.log').includes('Application started'), 'the file holds the log')
    has(sh('runtime-mgr:application:download:logs', 'orders', '/h/logs', spec, '--environment', 'Sandbox'), /Saved/, 'the docs table spells it download:logs, and that works too')
    has(sh('runtime-mgr:application:logs', 'orders', 'ffffff', '--environment', 'Sandbox'), /no specification 'ffffff'/, 'a wrong spec ID is explained') }
  // first deployment that fails stays failed; stop / start / delete
  { const { c, sh } = mk(); login(sh)
    has(sh('runtime-mgr:application:deploy', 'f1', 't1', '4.6.0', 'orders', '--assetVersion', '1.2.0', '--property', 'db:1', '--environment', 'Sandbox'), /stays failed/, 'a failed first deployment has nothing to roll back to (docs)')
    eq(c.status(c.get('f1', 'Sandbox')), 'Not running', 'a failed first deployment is Not running'); has(sh('runtime-mgr:application:start', 'f1', '--environment', 'Sandbox'), /no successfully deployed configuration/, 'it cannot be started')
    has(sh('runtime-mgr:application:stop', 'orders', '--environment', 'Sandbox'), /Status: Not running/, 'stop: Not running'); has(sh('runtime-mgr:application:start', 'orders', '--environment', 'Sandbox'), /Status: Running/, 'start: Running')
    has(sh('runtime-mgr:application:stop', 'orders'), /Not running/, 'stop acts on Production when no environment is named')
    eq(c.status(c.get('orders', 'Sandbox')), 'Running', '...and leaves Sandbox alone')
    has(sh('runtime-mgr:application:delete', 'orders', '--environment', 'Sandbox'), /Deleted orders/, 'delete does not ask for confirmation (docs)'); has(sh('runtime-mgr:application:describe', 'orders', '--environment', 'Sandbox'), /no application named 'orders'.*Production/, 'a deleted app is gone and the other environment is mentioned') }
  // --output json (docs: list and describe) and describe's content
  { const { sh } = mk(); login(sh)
    const l = JSON.parse(sh('runtime-mgr:application:list', '--output', 'json', '--environment', 'Sandbox')); eq([l.length, l[0].name, l[0].status], [1, 'orders', 'Running'], 'list --output json')
    const d = JSON.parse(sh('runtime-mgr:application:describe', 'orders', '--output', 'json', '--environment', 'Sandbox')); eq([d.replicas, d.updateStrategy, d.properties], [2, 'recreate', ['db']], 'describe --output json shows property names, never values')
    has(sh('runtime-mgr:application:describe', 'orders', '--environment', 'Sandbox'), /Update strategy:\s+recreate[\s\S]*Applied spec ID:\s+\w+[\s\S]*Last rollout/, 'describe (table) shows the strategy, the spec ID and the last rollout')
    has(sh('runtime-mgr:application:list', '--output', 'xml'), /table or json/, 'only table and json are accepted') }
  // the shell: export, $VARIABLE, and ANYPOINT_* variables
  { const rt = new Runtime(undefined, undefined, undefined, new E.CloudHub(DEF)), fs = new Vfs({ '/h/x': '' })
    const sh = new E.Shell({ local: fs, server: new Vfs({}), rt, openEditor() {}, deploy: () => ({ ok: true, problems: [] }), stop() {}, changed() {} }, '/h')
    eq(sh.run('echo $ANYPOINT_ENV').out, '$ANYPOINT_ENV', 'a variable that is not set is left alone')
    sh.run('export ANYPOINT_CLIENT_ID=ci ANYPOINT_CLIENT_SECRET=sec ANYPOINT_ENV=Sandbox'); eq(sh.run('echo $ANYPOINT_ENV and ${ANYPOINT_CLIENT_ID}').out, 'Sandbox and ci', 'export sets variables and $NAME / ${NAME} expand')
    has(sh.run('anypoint-cli-v4 runtime-mgr:application:list').out, /orders\s+Running\s+t1\s+4\.6\.0\s+2 x 0\.1/, 'the CLI reads ANYPOINT_CLIENT_ID, ANYPOINT_CLIENT_SECRET and ANYPOINT_ENV from the shell')
    has(sh.run('export oops').out, /use NAME=value/, 'export needs NAME=value')
    const none = new E.Shell({ local: fs, server: new Vfs({}), rt: new Runtime(), openEditor() {}, deploy: () => ({ ok: true, problems: [] }), stop() {}, changed() {} }, '/h')
    has(none.run('anypoint-cli-v4 conf client_id x').out, /no Anypoint Platform organization/, 'a lab without a platform says so') }
}
// ---- 7j. ee:transform scripts without a header (docs: the APIkit scaffold writes <ee:set-variable variableName="httpStatus">400</ee:set-variable>)
{
  const { rt, d } = boot(wrap(`<flow name="hl"><http:listener config-ref="L" path="/hl"/>
  <ee:transform><ee:message><ee:set-payload>payload.name ++ "!"</ee:set-payload></ee:message><ee:variables><ee:set-variable variableName="httpStatus">400</ee:set-variable></ee:variables></ee:transform>
  <set-payload value="#[{ status: vars.httpStatus, kind: typeOf(vars.httpStatus), body: payload }]"/></flow>`))
  ok(d.ok, 'header-less ee:transform app deploys: ' + JSON.stringify(d.problems))
  const r = rt.request({ method: 'POST', path: '/hl', body: JSON.stringify({ name: 'Asha' }), headers: { 'content-type': 'application/json' } })
  eq(JSON.parse(r.body || '{}'), { status: 400, kind: 'Number', body: 'Asha!' }, 'a script with no header works in ee:set-variable and ee:set-payload, and 400 is a number')
  const bad = boot(wrap(`<flow name="h2"><http:listener config-ref="L" path="/h2"/><ee:transform><ee:message><ee:set-payload><![CDATA[%dw 2.0
output application/json
payload]]></ee:set-payload></ee:message></ee:transform></flow>`))
  const br = get(bad.rt, '/h2')
  ok(br.status === 500 && br.error && br.error.type === 'MULE:EXPRESSION' && /--- line/.test(br.error.description), 'a script with a header but no --- line still fails, as in DataWeave: ' + JSON.stringify(br.error))
}

// ---- 7k. APIkit-lite router (docs: APIkit 4 scaffolding reference, error handling reference, module reference, apikit-workflow-convert-existing)
{
  const RAML = `#%RAML 1.0
title: Orders
version: v1
/orders:
  get:
    queryParameters:
      status:
        required: true
        type: string
    responses:
      200:
        body:
          application/json:
            example: |
              [ { "id": 1 } ]
  post:
    body:
      application/json:
    responses:
      201:
  /search:
    get:
/ping:
  get:
  put:
`
  const handlers = (extra = '') => `<error-handler>
    <on-error-propagate type="APIKIT:BAD_REQUEST"><set-variable variableName="httpStatus" value="#[400]"/><set-payload value="#[{ message: 'Bad request' }]"/></on-error-propagate>
    <on-error-propagate type="APIKIT:NOT_FOUND"><set-variable variableName="httpStatus" value="#[404]"/><set-payload value="#[{ message: 'Resource not found' }]"/></on-error-propagate>
    <on-error-propagate type="APIKIT:METHOD_NOT_ALLOWED"><set-variable variableName="httpStatus" value="#[405]"/><set-payload value="#[{ message: 'Method not allowed' }]"/></on-error-propagate>
    <on-error-propagate type="APIKIT:UNSUPPORTED_MEDIA_TYPE"><set-variable variableName="httpStatus" value="#[415]"/><set-payload value="#[{ message: 'Unsupported media type' }]"/></on-error-propagate>
    <on-error-propagate type="APIKIT:NOT_IMPLEMENTED"><set-variable variableName="httpStatus" value="#[501]"/><set-payload value="#[{ message: 'Not implemented' }]"/></on-error-propagate>${extra}
  </error-handler>`
  const MAIN = (h) => `<flow name="api-main"><http:listener config-ref="L" path="/api/*"><http:response statusCode="#[vars.httpStatus default 200]"/><http:error-response statusCode="#[vars.httpStatus default 500]"><http:body>#[payload]</http:body></http:error-response></http:listener>
  <apikit:router config-ref="api-config"/>${h}</flow>`
  const IMPL = `<flow name="get:\\orders:api-config"><set-payload value="#[[{ id: 1 }, { id: 2 }]]"/></flow>
  <flow name="post:\\orders:api-config"><set-payload value="#[{ created: payload.item }]"/></flow>
  <flow name="get:\\ping:api-config"><set-payload value="pong"/></flow>`
  const CFG = '<apikit:config name="api-config" api="api.raml" outboundHeadersMapName="outboundHeaders" httpStatusVarName="httpStatus"/>'
  const RES = { '/p/src/main/resources/api/api.raml': RAML }
  const { rt, d } = boot(wrap(MAIN(handlers()) + IMPL, CFG), { res: RES })
  ok(d.ok, 'apikit app deploys: ' + JSON.stringify(d.problems))
  const good = get(rt, '/api/orders', { status: 'open' })
  eq([good.status, good.body], [200, '[{"id":1},{"id":2}]'], 'a valid request reaches the implementation flow')
  const rstep = good.steps.find((x) => x.kind === 'apikit:router')
  ok(rstep && rstep.note.includes('GET /orders') && rstep.note.includes('get:\\orders:api-config'), 'the trace names the flow the router chose: ' + (rstep && rstep.note))
  ok(good.steps.some((x) => x.flow === 'get:\\orders:api-config'), 'the implementation flow ran')
  ok('outboundHeaders' in good.steps.find((x) => x.flow === 'get:\\orders:api-config').before.vars, 'the router creates the outbound headers variable (docs: it creates both variables)')
  // each documented error type, through the main flow's handler (the router sets no status itself)
  const bad = get(rt, '/api/orders')
  eq([bad.status, bad.body], [400, '{"message":"Bad request"}'], 'missing required query parameter -> APIKIT:BAD_REQUEST -> 400 through the handler')
  eq(bad.error && bad.error.type, 'APIKIT:BAD_REQUEST', 'the error type is APIKIT:BAD_REQUEST')
  ok(!bad.steps.some((x) => x.flow === 'get:\\orders:api-config'), 'a rejected request never reaches the implementation flow')
  ok(bad.logs.some((l) => l.msg.includes("required query parameter 'status'")), 'the router logs why it rejected the request')
  eq(get(rt, '/api/nope').status, 404, 'unknown resource -> APIKIT:NOT_FOUND -> 404')
  eq(rt.request({ method: 'DELETE', path: '/api/orders' }).status, 405, 'method not in the API -> APIKIT:METHOD_NOT_ALLOWED -> 405')
  eq(post(rt, '/api/orders', 'item=1', { 'content-type': 'text/plain' }).status, 415, 'a body type the API does not list -> APIKIT:UNSUPPORTED_MEDIA_TYPE -> 415')
  eq(post(rt, '/api/orders', { item: 'pen' }).body, '{"created":"pen"}', 'a JSON body is accepted for a method whose body is application/json')
  const ni = get(rt, '/api/orders/search')
  eq([ni.status, ni.body], [501, '{"message":"Not implemented"}'], 'a resource without a flow -> APIKIT:NOT_IMPLEMENTED -> 501')
  ok(ni.logs.some((l) => l.msg.includes("looked for a flow named 'get:\\orders\\search:api-config'")), 'the log names the flow name the router looked for')
  eq(get(rt, '/api').status, 404, 'the listener path itself is not a resource')
  // the router raises errors, it does not choose statuses: with no handler the listener answers 500 with error.description
  const none = boot(wrap(MAIN('') + IMPL, CFG), { res: RES })
  const un = get(none.rt, '/api/orders')
  eq([un.status, un.body], [500, ''], 'without an error handler a router error is a 500 and #[payload] is still empty (the handler is what makes it a 400)')
  const plain = boot(wrap('<flow name="api-main"><http:listener config-ref="L" path="/api/*"/><apikit:router config-ref="api-config"/></flow>' + IMPL, CFG), { res: RES })
  const pl = get(plain.rt, '/api/orders')
  eq([pl.status, pl.body], [500, 'Bad request'], "with the listener's default error response the body is error.description (docs: error-handling)")
  // spec drift: the config name is part of the flow name
  const drift = boot(wrap(MAIN(handlers()) + IMPL.replace(/get:\\orders:api-config/, 'get:\\orders:orders-config'), CFG), { res: RES })
  eq(get(drift.rt, '/api/orders', { status: 'open' }).status, 501, 'a flow named for a different config is not found: 501')
  // flow-mappings override the naming convention (docs: apikit-workflow-convert-existing)
  const mapped = boot(wrap(MAIN(handlers()) + IMPL + '<flow name="ping-update"><set-payload value="updated"/></flow>', '<apikit:config name="api-config" api="api.raml"><apikit:flow-mappings><apikit:flow-mapping resource="/ping" action="put" flow-ref="ping-update"/></apikit:flow-mappings></apikit:config>'), { res: RES })
  ok(mapped.d.ok, 'flow-mappings app deploys: ' + JSON.stringify(mapped.d.problems))
  eq(rt.request({ method: 'PUT', path: '/api/ping' }).status, 501, 'without a mapping a PUT with no flow is 501')
  eq(mapped.rt.request({ method: 'PUT', path: '/api/ping' }).body, 'updated', 'an apikit:flow-mapping routes the resource and action to any flow')
  // Studio-style problems
  const problems = (xml, res) => boot(wrap(xml, CFG), { res }).d.problems.map((x) => x.message)
  ok(problems(MAIN(handlers()) + IMPL, {}).some((m) => m.includes("Cannot find the API definition 'api.raml'")), 'a missing API file is a problem')
  ok(problems(MAIN(handlers()) + IMPL, { '/p/src/main/resources/api/api.raml': '#%RAML 1.0\ntitle: t\n/orders/{id}:\n  get:\n' }).some((m) => m.includes('URI parameter')), 'a URI parameter in a resource is a problem (APIkit-lite: static paths only)')
  ok(problems(MAIN(handlers()) + IMPL, { '/p/src/main/resources/api/api.raml': '#%RAML 1.0\ntitle: t\n/orders:\n  get:\n    queryParameters:\n      status:\n        type: string\n' }).some((m) => m.includes("'status' must say 'required: true'")), 'a query parameter must say whether it is required')
  ok(problems(MAIN(handlers()) + IMPL, { '/p/src/main/resources/api/api.raml': '#%RAML 1.0\ntitle: t\ntraits:\n  paged:\n    description: x\n/orders:\n  get:\n' }).some((m) => m.includes("'traits'") && m.includes('not supported')), 'RAML that APIkit-lite does not read is reported, not ignored')
  ok(problems(wrap('') && '<flow name="x"><http:listener config-ref="L" path="/x"/><apikit:router config-ref="nope"/></flow>', RES).some((m) => m.includes("no config named 'nope'")), 'an unknown apikit config-ref is a problem')
  ok(problems('<flow name="x"><scheduler/><apikit:router config-ref="api-config"/></flow>', RES).some((m) => m.includes('must run in a flow that starts with an <http:listener>')), 'the router needs an HTTP listener in front of it')
  ok(boot(wrap(MAIN(handlers()) + IMPL, '<apikit:config name="api-config" api="api.raml"><apikit:flow-mappings><apikit:flow-mapping resource="/ping" action="put" flow-ref="ghost"/></apikit:flow-mappings></apikit:config>'), { res: RES }).d.problems.some((x) => x.message.includes("no flow has that name")), 'a flow-mapping to a missing flow is a problem')
}
// ---- 8. foreach, flow-ref, async, until-successful, object store
{
  const fe = boot(wrap(`<flow name="f"><http:listener config-ref="L" path="/f" allowedMethods="POST"/><foreach><set-variable variableName="last" value="#[payload.id]"/><logger message="#['item $(vars.counter): $(payload.id)']"/></foreach>
     <set-payload value="#[{ n: sizeOf(payload), last: vars.last }]"/></flow>`))
  const r = post(fe.rt, '/f', [{ id: 'a' }, { id: 'b' }, { id: 'c' }]); eq(JSON.parse(r.body), { n: 3, last: 'c' }, 'foreach restores the payload'); eq(r.steps.filter((s) => s.kind === 'foreach-item').length, 3, 'one trace item per iteration')
  ok(r.logs.some((l) => l.msg === 'item 2: b'), 'logger sees the counter variable')
  const sub = boot(wrap(`<flow name="m"><http:listener config-ref="L" path="/m"/><set-variable variableName="a" value="1"/><flow-ref name="s"/><set-payload value="#[vars.a ++ '-' ++ vars.b]"/></flow>
     <sub-flow name="s"><set-variable variableName="b" value="2"/><set-variable variableName="a" value="9"/></sub-flow>`))
  eq(get(sub.rt, '/m').body, '9-2', 'changes made in a flow-ref persist in the caller')
  const as = boot(wrap(`<flow name="m"><http:listener config-ref="L" path="/m"/><async><logger message="in async"/><raise-error type="APP:LATE" description="late failure"/></async><set-payload value="done"/></flow>`))
  const ar = get(as.rt, '/m'); eq([ar.status, ar.body], [200, 'done'], 'an error inside async never reaches the caller'); ok(ar.steps.some((s) => s.kind === 'async-run' && s.status === 'error' && s.thread === 'async'), 'the async run is traced on its own thread')
  const US = (n) => wrap(`<flow name="u"><http:listener config-ref="L" path="/u" allowedMethods="POST"/><until-successful maxRetries="${n}" millisBetweenRetries="1000"><http:request config-ref="P" method="POST" path="/payments"/></until-successful></flow>`, REQ('P', 8085))
  const u = boot(US(3)); u.rt.systems.find((s) => s.id === 'payments-api').failNext = 2
  const ur = post(u.rt, '/u', { amount: 10 }); eq(ur.status, 200, 'until-successful succeeds on attempt 3'); eq(ur.steps.filter((s) => s.kind === 'attempt').length, 3, 'three attempts traced'); ok(ur.ms >= 2000, 'retry delays cost simulated time')
  const u2 = boot(US(1)); u2.rt.systems.find((s) => s.id === 'payments-api').failNext = 5
  ok(post(u2.rt, '/u', { amount: 10 }).steps.some((s) => s.error?.type === 'MULE:RETRY_EXHAUSTED'), 'MULE:RETRY_EXHAUSTED when attempts run out')
  const OS = boot(wrap(`<flow name="o"><http:listener config-ref="L" path="/o" allowedMethods="POST"/>
     <try><os:store key="#[attributes.headers.'idempotency-key']" failIfPresent="true"><os:value>#[payload]</os:value></os:store><set-payload value="first time"/>
     <error-handler><on-error-continue type="OS:KEY_ALREADY_EXISTS"><set-payload value="duplicate"/></on-error-continue></error-handler></try></flow>`))
  const h = { 'content-type': 'application/json', 'idempotency-key': 'k1' }
  eq([post(OS.rt, '/o', { a: 1 }, h).body, post(OS.rt, '/o', { a: 1 }, h).body, post(OS.rt, '/o', { a: 1 }, { ...h, 'idempotency-key': 'k2' }).body], ['first time', 'duplicate', 'first time'], 'object store failIfPresent makes the receiver idempotent')
}
// ---- 9. file listener: CSV in, orders out
{
  const server = new Vfs({ '/srv/inbox/.keep': '' })
  server.rm('/srv/inbox/.keep')
  const xml = wrap(`<flow name="import"><file:listener config-ref="F" directory="inbox" moveToDirectory="processed"/>
     <ee:transform><ee:message><ee:set-payload><![CDATA[%dw 2.0
output application/json
---
payload map { customerId: $.customerId, total: $.total as Number }]]></ee:set-payload></ee:message></ee:transform>
     <foreach><http:request config-ref="O" method="POST" path="/orders"/></foreach></flow>`, '<file:config name="F"><file:connection workingDir="/srv"/></file:config>' + REQ('O', 8083))
  const { rt, d } = boot(xml, { server }); ok(d.ok, 'importer deploys: ' + JSON.stringify(d.problems))
  eq(rt.poll(), [], 'nothing to do on an empty inbox')
  server.write('/srv/inbox/orders.csv', 'customerId,total\nC-1001,10\nC-1002,20.5\nC-1003,7\n')
  const runs = rt.poll(); eq(runs.length, 1, 'the new file is picked up'); ok(runs[0].ok, 'import flow succeeded: ' + JSON.stringify(runs[0].error))
  eq([server.exists('/srv/inbox/orders.csv'), server.exists('/srv/processed/orders.csv')], [false, true], 'the file is moved to processed')
  eq(rt.systems.find((s) => s.id === 'orders-api').calls, 3, 'one POST per CSV row'); eq(rt.poll(), [], 'a processed file is not read again')
}
// ---- 10. unhandled error body, default handler, stopped runtime
{
  const { rt } = boot(wrap('<flow name="f"><http:listener config-ref="L" path="/f"/><set-payload value="partial"/><raise-error type="APP:BOOM" description="boom"/></flow>'))
  const r = get(rt, '/f'); eq([r.status, r.body], [500, 'boom'], 'an unhandled error answers with the error description as the body (docs: default error response)')
  rt.stop(); ok(get(rt, '/f').status === 0, 'a stopped app refuses connections')
  const g = boot(wrap(`<configuration defaultErrorHandler-ref="G"/><error-handler name="G"><on-error-continue type="ANY"><set-payload value="global"/></on-error-continue></error-handler>
     <flow name="f"><http:listener config-ref="L" path="/f"/><raise-error type="APP:X" description="x"/></flow>`))
  eq(get(g.rt, '/f').body, 'global', 'the global default error handler catches flows without their own')
}

// ---- labs (added once labs exist)
let labCount = 0
if (E.LABS) {
  for (const lab of E.LABS) {
    labCount++
    const run = async (files, server, solved) => {
      const apim = new E.Apim(lab.apim); if (solved) lab.solveApim?.(apim)
      const rt = new Runtime(lab.queues, apim, new E.Database(new E.Database(lab.db ?? {}).snapshot()), new E.CloudHub(lab.cloud)); const p = new Vfs(files); const s = server ? server.clone() : E.makeServer(lab)
      const d = rt.deploy(p, lab.root, s)
      if (solved && lab.solveCli) { const sh = new E.Shell({ local: p, server: s, rt, openEditor() {}, deploy: () => ({ ok: true, problems: [] }), stop() {}, changed() {} }, lab.root); lab.solveCli((line) => sh.run(line).out) }
      return { rt, d, p, s }
    }
    const sol = await run({ ...lab.files, ...lab.solution }, undefined, true)
    ok(sol.d.ok, `lab ${lab.id}: the solution deploys: ${JSON.stringify(sol.d.problems)}`)
    let allPass = true
    for (const st of lab.steps) { const r = await st.check({ rt: sol.rt, server: sol.s, project: sol.p, deployed: sol.d.ok }); if (!r.ok) { allPass = false; ok(false, `lab ${lab.id}: solution fails step "${st.title}": ${r.msg}`) } }
    ok(allPass, `lab ${lab.id}: every step passes with the solution`)
    const start = await run(lab.files)
    let anyFail = false
    for (const st of lab.steps) { const r = await st.check({ rt: start.rt, server: start.s, project: start.p, deployed: start.d.ok }); if (!r.ok) anyFail = true }
    ok(anyFail, `lab ${lab.id}: the starter does not already pass every step`)
  }
}
// ---- database engine
{
  const db = new E.Database({ users: { columns: ['id', 'name'], pk: 'id', rows: [{ id: 1, name: 'Asha' }, { id: 2, name: 'Ben' }] } })
  const evil = "x' OR '1'='1"
  eq(db.run(`SELECT * FROM users WHERE name = '${evil}'`).length, 2, 'db: concatenated input changes the query')
  eq(db.run('SELECT * FROM users WHERE name = :n', { n: evil }), [], 'db: a bound parameter stays a value')
  eq(db.run('SELECT name FROM users ORDER BY id DESC LIMIT 1'), [{ name: 'Ben' }], 'db: order and limit')
  const fails = (sql, type) => { try { db.run(sql); ok(false, 'db should fail: ' + sql) } catch (e) { eq(e.type, type, sql) } }
  fails("INSERT INTO users (id, name) VALUES (1, 'Dup')", 'DB:QUERY_EXECUTION')
  fails('UPDATE users SET id = 1', 'DB:QUERY_EXECUTION')
  fails('SELEC * FROM users', 'DB:BAD_SQL_SYNTAX')
  fails('DELETE FROM users WHERE nope = 1', 'DB:BAD_SQL_SYNTAX')
  eq(db.run("UPDATE users SET name = 'Bo' WHERE id = 2"), 1, 'db: update count')
  eq(db.run('DELETE FROM users WHERE id = :id', { id: 1 }), 1, 'db: delete count')
  db.up = false; fails('SELECT * FROM users', 'DB:CONNECTIVITY')
}

// ---- 12. Part 3 of the course (code review anti-patterns): every block is deployed and what the text claims is run
{
  const fs = await import('node:fs')
  const part3 = (fs.readFileSync('content/mulesoft/roadmap.md', 'utf8').split(/^# PART 3:.*$/m)[1] ?? '').split(/^# PART 4:.*$/m)[0]
  const items = part3.split(/^### (?=\d+\. )/m).slice(1).map((blk) => ({
    n: +blk.match(/^(\d+)\./)[1], title: blk.match(/^\d+\. (.*)$/m)[1],
    bad: blk.match(/\*\*Problematic Code:\*\*\s*```xml\n([\s\S]*?)```/)?.[1], good: blk.match(/\*\*Remediated Code:\*\*\s*```xml\n([\s\S]*?)```/)?.[1],
    lab: blk.match(/\*\*Try it in the lab:\*\*[^*]*\*\*([^*]+)\*\*/)?.[1],
  }))
  eq(items.map((i) => i.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'part 3 has the detailed anti-patterns 1 to 10')
  const P3CFG = `<http:listener-config name="HTTP_Listener_config"><http:listen-connection host="0.0.0.0" port="8081"/></http:listener-config>${REQ('Customers', 8082)}${REQ('Orders', 8083)}${REQ('Payments', 8085)}<db:config name="Database_Config"><db:my-sql-connection host="localhost" port="3306" user="root" password="root" database="dev"/></db:config>`
  const p3wrap = (code) => wrap(code, P3CFG).replace(LISTEN, '')
  const CUSTOMERS_DB = () => new E.Database(JSON.parse(JSON.stringify(E.LABS.find((l) => l.id === 'sql-injection').db)))
  const sysOf = (rt, id) => rt.systems.find((s) => s.id === id)
  const refs = (code) => [...code.matchAll(/config-ref="([^"]+)"/g)].map((m) => m[1])
  const declared = (lab) => new Set([...Object.values(lab.files).join('\n').matchAll(/<(?:http:listener-config|http:request-config|db:config)[^>]*name="([^"]+)"/g)].map((m) => m[1]))

  for (const it of items) {
    const tag = `part 3 #${it.n}`
    ok(it.bad && it.good, `${tag} has a Problematic Code and a Remediated Code block in xml`)
    const lab = E.LABS.find((l) => l.title === it.lab)
    ok(!!lab, `${tag}: "Try it in the lab" names a lab that exists (${it.lab})`)
    if (lab) { const have = declared(lab); for (const r of new Set([...refs(it.bad ?? ''), ...refs(it.good ?? '')])) ok(have.has(r), `${tag}: the lab "${lab.title}" already has the ${r} configuration that the code uses`) }
    for (const [k, code] of [['bad', it.bad], ['good', it.good]]) if (code) { const { d } = boot(p3wrap(code), { db: CUSTOMERS_DB() }); ok(d.ok, `${tag} ${k} code deploys without problems: ${JSON.stringify(d.problems)}`) }
  }
  const by = Object.fromEntries(items.map((i) => [i.n, i]))
  const run = (n, which, fn) => { const { rt, d } = boot(p3wrap(by[n][which]), { db: CUSTOMERS_DB() }); if (!d.ok) return; fn(rt) }
  const pair = (n, fn) => { for (const which of ['bad', 'good']) run(n, which, (rt) => fn(rt, which)) }
  const body = (r) => { try { return JSON.parse(r.body) } catch { return r.body } }

  // 1. a catch-all on-error-continue turns every failure into a success
  pair(1, (rt, w) => {
    const rej = post(rt, '/orders', {}); const made = () => (sysOf(rt, 'orders-api').state.orders ?? []).length
    eq(made(), 3, `#1 ${w}: a rejected order creates nothing`)
    if (w === 'bad') { eq([rej.status, body(rej)], [200, { status: 'received' }], '#1 bad: the caller is told 200 received for an order that was rejected'); ok(rej.logs.some((l) => l.level === 'ERROR'), '#1 bad: the only trace is an ERROR log line') }
    else eq([rej.status, body(rej)], [400, { error: 'The order was rejected' }], '#1 good: a rejected order is a 400')
    eq(body(post(rt, '/orders', { customerId: 'C-1001' })).id ?? null, w === 'good' ? 'O-4' : null, `#1 ${w}: an accepted order`)
    sysOf(rt, 'orders-api').up = false; const down = post(rt, '/orders', { customerId: 'C-1001' })
    eq(down.status, w === 'bad' ? 200 : 503, `#1 ${w}: with the Orders system down the answer is ${w === 'bad' ? '200' : '503'}`)
  })
  // 2. ANY first makes every later handler dead code
  pair(2, (rt, w) => {
    eq(get(rt, '/customers/C-9').status, w === 'bad' ? 500 : 404, `#2 ${w}: an unknown customer answers ${w === 'bad' ? '500, the NOT_FOUND handler never runs' : '404'}`)
    eq(get(rt, '/customers/C-1001').status, 200, `#2 ${w}: a known customer is 200`)
  })
  // 3. SQL pasted together from the caller's text
  pair(3, (rt, w) => {
    const q = (name) => get(rt, '/customers', { name })
    eq(body(q('Asha')).map((r) => r.id), [1], `#3 ${w}: a normal name finds one customer`)
    if (w === 'bad') { eq(body(q("x' OR '1'='1")).length, 4, '#3 bad: the attack returns all four customers'); eq(q("O'Brien").status, 500, "#3 bad: an honest name with an apostrophe breaks the statement") }
    else { eq(body(q("x' OR '1'='1")), [], '#3 good: the attack finds nothing'); eq(body(q("O'Brien")).map((r) => r.id), [4], "#3 good: O'Brien is found") }
  })
  // 4. one call per item inside for-each
  const calls = {}
  pair(4, (rt, w) => {
    const r = get(rt, '/orders/enriched'); calls[w] = r
    eq(body(r).map((x) => [x.order, x.customer]), [['O-1', 'Ada Lovelace'], ['O-2', 'Ada Lovelace'], ['O-3', 'Bo Chen']], `#4 ${w}: the answer`)
    eq(r.net.length, w === 'bad' ? 4 : 2, `#4 ${w}: ${w === 'bad' ? 'four' : 'two'} network calls`)
    if (w === 'bad') { const u = r.net.filter((n) => n.system === 'customers-api').map((n) => n.url); eq([u.length, new Set(u).size], [3, 2], '#4 bad: three customer calls for only two different customers') }
  })
  ok(calls.bad && calls.good && calls.bad.ms > calls.good.ms * 1.8, `#4: the for-each version takes about twice as long (${calls.bad?.ms} ms against ${calls.good?.ms} ms)`)
  // 5. until-successful re-runs a call that already worked
  pair(5, (rt, w) => {
    sysOf(rt, 'payments-api').failNext = 2
    const r = post(rt, '/place-order', { customerId: 'C-1001', total: 25 })
    eq([r.status, body(r)], [200, { status: 'placed' }], `#5 ${w}: the caller is told placed`)
    eq((sysOf(rt, 'orders-api').state.orders).map((o) => o.id).slice(3), w === 'bad' ? ['O-4', 'O-5', 'O-6'] : ['O-4'], `#5 ${w}: ${w === 'bad' ? 'three orders were created for one request' : 'one order was created'}`)
    eq(sysOf(rt, 'payments-api').state.n, 1, `#5 ${w}: one payment was recorded`)
  })
  // 6. async hides the failure of the work that matters
  pair(6, (rt, w) => {
    sysOf(rt, 'payments-api').failNext = 2
    const r = post(rt, '/checkout', { customerId: 'C-1001', total: 25 })
    eq(sysOf(rt, 'payments-api').state.n ?? 0, 0, `#6 ${w}: no payment was recorded`)
    if (w === 'bad') {
      eq([r.status, body(r)], [200, { status: 'paid' }], '#6 bad: the caller is told paid')
      const last = (kind) => r.steps.map((s) => s.kind).lastIndexOf(kind)
      ok(r.steps.some((s) => s.kind === 'async-run' && s.error) && last('async-run') > last('set-payload'), '#6 bad: the async branch ends in an error after the answer was prepared')
    } else eq([r.status, body(r)], [503, { error: 'Payment is not available, nothing was charged' }], '#6 good: the failure reaches the caller')
  })
  // 7. the default error response hands the internals to the caller
  pair(7, (rt, w) => {
    const nf = get(rt, '/lookup/O-99')
    if (w === 'bad') { eq(nf.status, 500, '#7 bad: an unhandled error is a 500'); ok(nf.body.includes('http://localhost:8083/orders/O-99'), '#7 bad: the body names the internal host, port and path') }
    else { eq([nf.status, body(nf)], [404, { error: 'The order does not exist' }], '#7 good: a missing order is a 404 with a fixed body'); ok(!/localhost|8083/.test(nf.body), '#7 good: nothing internal in the body') }
    eq(get(rt, '/lookup/O-1').status, 200, `#7 ${w}: a known order is 200`)
    sysOf(rt, 'orders-api').up = false; const down = get(rt, '/lookup/O-1')
    if (w === 'good') { eq([down.status, body(down)], [502, { error: 'The order could not be loaded' }], '#7 good: a broken back end is a 502'); ok(!/localhost|8083/.test(down.body), '#7 good: and still nothing internal in the body'); ok(down.logs.some((l) => l.level === 'ERROR' && l.msg.includes('localhost:8083')), '#7 good: the detail is in the log') }
    else ok(down.body.includes('Connection refused'), '#7 bad: a back end that is down is explained to the caller too')
  })
  // 8. the payload after an operation is the operation's output
  pair(8, (rt, w) => {
    const r = post(rt, '/orders/summary', { id: 'O-77', customerId: 'C-1001' })
    eq(body(r), w === 'bad' ? { orderId: 'C-1001', customer: 'Ada Lovelace' } : { orderId: 'O-77', customer: 'Ada Lovelace' }, `#8 ${w}: ${w === 'bad' ? 'the order id is the customer id, and nothing failed' : 'the order id stays the order id'}`)
    eq(r.status, 200, `#8 ${w}: no error is raised either way`)
  })
  // 9. two routes setting one variable give a list
  pair(9, (rt, w) => {
    const r = get(rt, '/health'); const vars = r.steps.find((s) => s.kind === 'choice').before.vars
    eq(body(r), w === 'bad' ? { status: 'DEGRADED' } : { status: 'UP' }, `#9 ${w}: with both systems up the health is ${w === 'bad' ? 'DEGRADED' : 'UP'}`)
    if (w === 'bad') eq(vars.status, ['UP', 'UP'], '#9 bad: the variable holds the values of both routes as a list')
    else eq([vars.customersStatus, vars.ordersStatus, 'status' in vars], ['UP', 'UP', false], '#9 good: one variable per route')
  })
  // 10. a logger that writes the whole payload
  pair(10, (rt, w) => {
    const r = post(rt, '/pay', { orderId: 'O-7', amount: 25, cardNumber: '4111111111111111', cvv: '123' })
    eq(body(r), { status: 'approved' }, `#10 ${w}: the payment is approved`)
    const text = r.logs.map((l) => l.msg).join('\n')
    if (w === 'bad') ok(text.includes('4111111111111111') && text.includes('"cvv"'), '#10 bad: the card number and the security code are in the log')
    else ok(!text.includes('4111111111111111') && !text.includes('cvv') && text.includes('Payment request for order O-7, amount 25'), '#10 good: the log has the order id and the amount, and no card data')
  })
}

// ---- 12b. Part 3 matrix (rows 11-50): the table is well formed, and the rows that the lab can show are run
{
  const fs = await import('node:fs')
  const part3 = (fs.readFileSync('content/mulesoft/roadmap.md', 'utf8').split(/^# PART 3:.*$/m)[1] ?? '').split(/^# PART 4:.*$/m)[0]
  const rows = part3.split('\n').filter((l) => /^\| \*\*\d+\*\*/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
  eq(rows.map((r) => +r[0].replace(/\*/g, '')), Array.from({ length: 40 }, (_, i) => i + 11), 'the part 3 matrix has the rows 11 to 50, once each, in order')
  ok(rows.every((r) => r.length === 6 && r.every((c) => c.length > 0)), 'every matrix row has six filled cells (a | inside a cell would split it)')
  ok(rows.every((r) => ['Critical', 'High', 'Medium', 'Low'].includes(r[3])), 'every severity is Critical, High, Medium or Low')
  ok(rows.every((r) => !/\$\{?[a-z]/i.test(r.join(' ').replace(/`[^`]*`/g, ''))), 'no stray $ outside code spans (the build reads it as maths)')
  const one = (flow, fn) => { const { rt, d } = boot(wrap(flow, ''), {}); ok(d.ok, 'matrix app deploys: ' + JSON.stringify(d.problems)); if (d.ok) fn(rt) }
  // 32: a listener accepts every method unless allowedMethods says otherwise
  one('<flow name="a"><http:listener config-ref="L" path="/a"/><set-payload value="ok"/></flow><flow name="b"><http:listener config-ref="L" path="/b" allowedMethods="GET"/><set-payload value="ok"/></flow>', (rt) => {
    eq([get(rt, '/a').status, post(rt, '/a', {}).status], [200, 200], 'row 32: without allowedMethods a GET and a POST both reach the flow')
    eq([get(rt, '/b').status, post(rt, '/b', {}).status], [200, 405], 'row 32: with allowedMethods="GET" a POST is refused with 405')
  })
  // 42 and 46: selectors (docs: DataWeave Selectors)
  one('<flow name="a"><http:listener config-ref="L" path="/a" allowedMethods="POST"/><set-payload value="#[{ first: payload.items[0].price, count: sizeOf(payload.items) }]"/></flow>', (rt) => {
    eq(JSON.parse(post(rt, '/a', { items: [] }).body), { first: null, count: 0 }, 'row 42: an index beyond the array size gives null, not an error')
  })
  one('<flow name="a"><http:listener config-ref="L" path="/a" allowedMethods="POST"/><set-payload value="#[payload.name]"/></flow>', (rt) => {
    eq(JSON.parse(post(rt, '/a', [{ name: 'Arg' }, { name: 'Japan' }]).body), ['Arg', 'Japan'], 'row 46: a single-value selector on an array applies to every element and returns an array')
  })
  // 44: a String under output application/json is a quoted JSON string (docs: JSON values map one to one)
  const asJson = (expr) => `<ee:transform><ee:message><ee:set-payload><![CDATA[%dw 2.0\noutput application/json\n---\n${expr}]]></ee:set-payload></ee:message></ee:transform>`
  const lf = (body) => `<flow name="a"><http:listener config-ref="L" path="/a" allowedMethods="POST"/>${body}</flow>`
  one(lf(asJson(`'{"a": "' ++ payload.a ++ '"}'`)), (rt) => {
    const r = post(rt, '/a', { a: 'b' })
    eq([r.body, JSON.parse(r.body)], [JSON.stringify('{"a": "b"}'), '{"a": "b"}'], 'row 44: a String written as JSON is sent quoted, not as an object')
  })
  one(lf(asJson(`{ a: payload.a }`)), (rt) => eq(JSON.parse(post(rt, '/a', { a: 'b' }).body), { a: 'b' }, 'row 44: building the object gives an object'))
  one(lf(asJson(`'x'`) + '<logger message="#[payload]"/>'), (rt) => eq(post(rt, '/a', {}).body, '"x"', 'row 44: the quotes stay after a logger'))
  one(lf(`<set-payload value='{"a":1}' mimeType="application/json"/>`), (rt) => eq(post(rt, '/a', {}).body, '{"a":1}', 'row 44: literal JSON text is not quoted again'))
  one(lf(asJson(`'x'`) + '<set-payload value="plain"/>'), (rt) => eq(post(rt, '/a', {}).body, 'plain', 'row 44: a later plain payload is not quoted'))
}

// ---- 13. Part 4 of the course (production scenarios): every block is deployed and what the text claims is run
{
  const fs = await import('node:fs')
  const part4 = fs.readFileSync('content/mulesoft/roadmap.md', 'utf8').split(/^# PART 4:.*$/m)[1] ?? ''
  const detailed = part4.split(/^### Scenarios 11-30:.*$/m)[0]
  const fence = (blk, label, lang) => blk.match(new RegExp('\\*\\*' + label + ':\\*\\*\\s*```' + lang + '\\n([\\s\\S]*?)```'))?.[1]
  const items = detailed.split(/^### Scenario (?=\d+: )/m).slice(1).map((blk) => ({
    n: +blk.match(/^(\d+):/)[1], blk,
    question: /\*\*Question\*\*: \S/.test(blk), triage: /\*\*Detailed Remediation & Triage\*\*:/.test(blk),
    steps: (blk.match(/^\d+\. \*\*[^*]+\*\*/gm) ?? []).length,
    xmlBad: fence(blk, 'Flow as found', 'xml'), xmlGood: fence(blk, 'Flow after the fix', 'xml'),
    bashBad: fence(blk, 'Flow as found', 'bash'), bashGood: fence(blk, 'Flow after the fix', 'bash'),
    lab: blk.match(/\*\*Try it in the lab:\*\*[^*]*\*\*([^*]+)\*\*/)?.[1],
  }))
  eq(items.map((i) => i.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'part 4 has the detailed scenarios 1 to 10')
  const by = Object.fromEntries(items.map((i) => [i.n, i]))
  const labOf = (it) => E.LABS.find((l) => l.title === it.lab)
  const declared = (lab) => new Set([...Object.values(lab.files).join('\n').matchAll(/<(?:http:listener-config|http:request-config|db:config|anypoint-mq:config|file:config)[^>]*name="([^"]+)"/g)].map((m) => m[1]))
  const refs = (code) => [...code.matchAll(/config-ref="([^"]+)"/g)].map((m) => m[1])
  for (const it of items) {
    const tag = `part 4 scenario ${it.n}`
    ok(it.question && it.triage, `${tag} has a Question and a Detailed Remediation & Triage`)
    ok(it.steps >= 5, `${tag} has at least five numbered, labelled steps (${it.steps})`)
    ok(!/`/.test(it.blk.match(/\*\*Question\*\*: ([^\n]*)/)?.[1] ?? ''), `${tag}: the Question is shown as plain text, so it has no backticks`)
    ok(!/\$/.test(it.blk.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '')), `${tag}: no stray $ outside code (the build reads it as maths)`)
    const lab = labOf(it); ok(!!lab, `${tag}: "Try it in the lab" names a lab that exists (${it.lab})`)
    if (![2, 9].includes(it.n)) ok(it.xmlBad && it.xmlGood, `${tag} has a Flow as found and a Flow after the fix in xml`)
    if (lab) { const have = declared(lab); for (const r of new Set([...refs(it.xmlBad ?? ''), ...refs(it.xmlGood ?? '')])) ok(have.has(r), `${tag}: the lab "${lab.title}" already has the ${r} configuration that the code uses`) }
  }

  // an app made of a lab's own configuration (everything before the first flow, or before `cut`) plus the scenario's flows
  const labApp = (n, code, cut = '<flow') => bootLab(labOf(by[n]), code, cut)
  const bootLab = (l, code, cut = '<flow') => {
    const f = l.openFile, src = l.files[f]
    const xml = src.slice(0, src.indexOf(cut)) + code + '\n</mule>\n'
    const apim = l.apim ? new E.Apim(l.apim) : undefined
    const rt = new Runtime(l.queues, apim, l.db ? new E.Database(JSON.parse(JSON.stringify(l.db))) : undefined)
    const server = E.makeServer(l)
    const d = rt.deploy(new Vfs({ ...l.files, [f]: xml }), l.root, server)
    return { rt, d, apim, server, lab: l }
  }
  const sysOf = (rt, id) => rt.systems.find((s) => s.id === id)
  const made = (rt) => (sysOf(rt, 'orders-api').state.orders ?? []).length - 3
  const body = (r) => { try { return JSON.parse(r.body) } catch { return r.body } }
  const both = (n, cut, fn) => { for (const w of ['bad', 'good']) { const { rt, d, ...rest } = labApp(n, by[n][w === 'bad' ? 'xmlBad' : 'xmlGood'], cut); ok(d.ok, `scenario ${n} ${w} flow deploys without problems: ${JSON.stringify(d.problems)}`); if (d.ok) fn(w, rt, rest) } }

  // 1. a slow system: every call waits the default 10000 ms and ends in HTTP:TIMEOUT
  both(1, undefined, (w, rt) => {
    const c = sysOf(rt, 'customers-api')
    eq(get(rt, '/customers/C-1001/profile').status, 200, `#1 ${w}: a healthy system gives 200`)
    c.slow = true; const slow = get(rt, '/customers/C-1001/profile'); c.slow = false
    c.up = false; const down = get(rt, '/customers/C-1001/profile'); c.up = true
    if (w === 'bad') {
      eq([slow.status, slow.ms, slow.error?.type], [500, 10002, 'HTTP:TIMEOUT'], '#1 bad: a slow system costs 10002 ms and ends in a 500 HTTP:TIMEOUT')
      eq([down.status, down.error?.type], [500, 'HTTP:CONNECTIVITY'], '#1 bad: a system that is down is HTTP:CONNECTIVITY'); ok(down.ms < 20, `#1 bad: and it fails at once (${down.ms} ms)`)
    } else {
      eq([slow.status, slow.ms], [504, 2005], '#1 good: a slow system is a 504 after 2005 ms')
      eq(body(slow), { error: 'The customer service did not answer in time' }, '#1 good: the 504 body')
      eq([down.status, body(down)], [503, { error: 'The customer service is not available' }], '#1 good: a system that is down is a 503')
    }
  })

  // 2. a partner is refused: 401 without a contract, 429 over the tier (API Manager state, no flow of its own)
  {
    const APP = `<api-gateway:autodiscovery apiId="5001" flowRef="orders-flow"/>\n<flow name="orders-flow"><http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="GET"/><set-payload value="#[{ orders: [] }]"/></flow>`
    const { rt, d, apim, lab } = labApp(2, APP, '<api-gateway:autodiscovery')
    ok(d.ok, '#2 the lab app deploys: ' + JSON.stringify(d.problems))
    if (d.ok) {
      eq(lab.apim.apis[0].tiers.map((t) => [t.name, t.limit, t.windowMs]), [['Free', 2, 10000]], '#2: the lab starts with one tier, Free: 2 per 10 s (the text says so)')
      apim.addPolicy('5001', 'rate-limiting-sla', { exposeHeaders: true })
      const partner = lab.apim.apps.find((a) => a.name === 'Partner portal'), cred = (a) => ({ client_id: a.clientId, client_secret: a.clientSecret })
      const fresh = apim.registerApp('Partner portal v2')
      eq(get(rt, '/orders', undefined, cred(fresh)).status, 401, '#2: an application with the right credentials and no contract gets 401')
      eq(get(rt, '/orders', undefined, { client_id: partner.clientId, client_secret: 'wrong' }).status, 401, '#2: a wrong secret gets 401 as well, so the status alone cannot tell the two apart')
      const free = [1, 2, 3].map(() => get(rt, '/orders', undefined, cred(partner)))
      eq(free.map((r) => r.status), [200, 200, 429], '#2: the Free tier answers 200, 200, 429')
      eq(free.slice(0, 2).map((r) => r.headers['x-ratelimit-remaining']), ['1', '0'], '#2: with Expose Headers on, the caller sees 1 and then 0 requests remaining')
      apim.addTier('5001', { name: 'Gold', limit: 5, windowMs: 10000 }); apim.requestAccess(partner.clientId, '5001', 'Gold'); rt.advance(10000)
      eq([1, 2, 3, 4, 5, 6].map(() => get(rt, '/orders', undefined, cred(partner)).status), [200, 200, 200, 200, 200, 429], '#2: on Gold (5 per 10 s) the sixth call in the window is the first one refused')
      apim.requestAccess(fresh.clientId, '5001', 'Free')
      eq(get(rt, '/orders', undefined, cred(fresh)).status, 200, '#2: once the contract exists the new application gets 200')
    }
  }

  // 3. a dead-letter queue that fills with orders that can never succeed
  both(3, undefined, (w, rt) => {
    const rs = [{ total: 5 }, { total: 6 }, { customerId: 'C-1001', total: 7 }, { total: 8 }].map((b) => post(rt, '/orders', b))
    const dlq = rt.broker.count('incoming-orders-dlq'), main = rt.broker.count('incoming-orders'), calls = sysOf(rt, 'orders-api').calls
    if (w === 'bad') {
      eq(rs.map((r) => r.status), [200, 200, 200, 200], '#3 bad: the intake answers 200 for every order')
      eq([dlq.ready, main.ready, main.inflight], [3, 0, 0], '#3 bad: three messages end in the dead-letter queue, none is left behind')
      eq(calls, 10, '#3 bad: three orders that cannot succeed cost nine failed calls, and the good order one call')
      eq(made(rt), 1, '#3 bad: only the good order was created')
      ok(rt.logs.some((l) => l.level === 'ERROR' && /HTTP:BAD_REQUEST/.test(l.msg)), '#3 bad: the log names HTTP:BAD_REQUEST')
      eq(rt.mqLog.filter((m) => m.outcome.startsWith('moved to the dead-letter')).length, 3, '#3 bad: each of the three is delivered three times and then moved (the third delivery moves it)')
    } else {
      eq(rs.map((r) => r.status), [400, 400, 200, 400], '#3 good: the three orders without customerId get 400 at the door')
      eq(body(rs[0]), { error: 'customerId is required' }, '#3 good: the 400 body')
      eq([dlq.ready, main.ready], [0, 0], '#3 good: the dead-letter queue stays empty'); eq([calls, made(rt)], [1, 1], '#3 good: the Orders system gets one call, for the good order')
    }
  })

  // 4. a wrong apiId: nothing is enforced
  both(4, '<api-gateway:autodiscovery', (w, rt, { lab }) => {
    const P = lab.apim.apps[0], withCreds = get(rt, '/orders', undefined, { client_id: P.clientId, client_secret: P.clientSecret })
    const noCreds = get(rt, '/orders')
    if (w === 'bad') {
      eq([noCreds.status, withCreds.status], [200, 200], '#4 bad: a request without credentials gets 200')
      ok(rt.logs.some((l) => l.level === 'ERROR' && /5002/.test(l.msg)), '#4 bad: one ERROR line at startup names the unknown id')
    } else { eq([noCreds.status, withCreds.status], [401, 200], '#4 good: without credentials 401, with the partner credentials 200') }
  })

  // 5. a batch job that stops at the first bad row
  both(5, undefined, (w, rt, { server }) => {
    server.write('/srv/mule/inbox/orders.csv', 'customerId,total\nC-1001,10\nC-1002,20.5\nC-1003,abc\nC-1004,7\nC-1005,\n')
    const runs = rt.poll(), msgs = [...rt.logs, ...runs.flatMap((r) => r.logs)].map((l) => l.msg)
    eq(server.exists('/srv/mule/processed/orders.csv'), true, `#5 ${w}: in the lab the file ends in the processed folder (the flow succeeded)`)
    if (w === 'bad') {
      eq(made(rt), 2, '#5 bad: two orders are created, the third row stops the job')
      ok(msgs.includes('Imported 2, failed 1 of 5'), '#5 bad: the report says imported 2, failed 1 of 5')
    } else {
      eq(made(rt), 3, '#5 good: three orders are created')
      ok(msgs.includes('Imported 3, failed 2 of 5'), '#5 good: the report says imported 3, failed 2 of 5')
      ok(msgs.some((m) => m.startsWith('Rejected C-1003: ')) && msgs.some((m) => m.startsWith('Rejected C-1005: ')), '#5 good: the two bad rows are rejected, each with its reason')
    }
  })

  // 6. the database is down
  both(6, undefined, (w, rt) => {
    const q = () => get(rt, '/customers', { name: 'Asha' })
    eq(q().status, 200, `#6 ${w}: with the database up the lookup works`)
    rt.db.up = false; const down = q(); rt.db.up = true
    if (w === 'bad') { eq([down.status, down.error?.type], [500, 'DB:CONNECTIVITY'], '#6 bad: with the database down every call is a 500 DB:CONNECTIVITY'); ok(down.ms < 20, `#6 bad: and it fails in a few milliseconds (${down.ms} ms)`) }
    else eq([down.status, body(down)], [503, { error: 'The customer database is not available, try again shortly' }], '#6 good: with the database down the answer is a 503 with a fixed message')
    eq(q().status, 200, `#6 ${w}: the first request after the database is back works with no redeploy`)
  })

  // 7. one failing route of a scatter-gather takes the whole page down
  both(7, undefined, (w, rt) => {
    const q = () => get(rt, '/customers/C-1001/360')
    eq(q().status, 200, `#7 ${w}: with both systems up the page works`)
    const o = sysOf(rt, 'orders-api'), c = sysOf(rt, 'customers-api')
    o.up = false; const noOrders = q(); o.up = true
    c.up = false; const noCustomers = q(); c.up = true
    if (w === 'bad') eq([noOrders.status, noOrders.error?.type, noCustomers.status], [500, 'MULE:COMPOSITE_ROUTING', 500], '#7 bad: either system down is a 500 MULE:COMPOSITE_ROUTING')
    else {
      eq([noOrders.status, body(noOrders).orderCount, body(noOrders).warnings], [200, 0, ['orders unavailable']], '#7 good: Orders down is a 200 with orderCount 0 and a warning')
      ok(typeof body(noOrders).customer === 'string', '#7 good: and the customer is still in the answer')
      eq([noCustomers.status, body(noCustomers)], [503, { error: 'Customers system unavailable' }], '#7 good: Customers down is a 503')
    }
  })

  // 8. null in an arithmetic expression
  both(8, undefined, (w, rt) => {
    const t = (b) => post(rt, '/orders/total', b)
    eq(body(t({ id: 'O-1', price: 5, quantity: 3 })).total, 15, `#8 ${w}: a complete order gets total 15`)
    const absent = t({ id: 'O-2', price: 5 }), nul = t({ id: 'O-3', price: 5, quantity: null })
    if (w === 'bad') {
      eq([absent.status, nul.status, absent.error?.type], [500, 500, 'MULE:EXPRESSION'], '#8 bad: a missing and a null quantity are both a 500 MULE:EXPRESSION')
      ok(/'\*'/.test(absent.body) && /Null/.test(absent.body), "#8 bad: the message names the * function and the Null argument")
    } else eq([absent.status, body(absent).total, nul.status, body(nul).total], [200, 5, 200, 5], '#8 good: with default 1 both bad payloads give total 5')
  })

  // 9. --property replaces all the properties (CloudHub 2.0 model)
  {
    const l = labOf(by[9]), fsys = new Vfs({ '/h/prod.properties': 'db.host: db.prod.internal\ndb.password: prod-secret\nlog.level: DEBUG\n' })
    const cli = new E.CloudHub(l.cloud), sh = (...a) => cli.cli(a, { env: {}, fs: fsys, cwd: '/h' })
    sh('conf', 'client_id', 'ci-orders-pipeline'); sh('conf', 'client_secret', 's3cr3t-ci-value')
    const m = /^anypoint-cli-v4 (runtime-mgr:application:modify .*)$/.exec(by[9].bashBad?.trim() ?? '')?.[1].split(/\s+/) ?? []
    eq(m, ['runtime-mgr:application:modify', 'orders-sync', '--environment', 'Production', '--property', 'log.level:DEBUG'], '#9: the command as found is the one the lab runs')
    const failed = sh(...m)
    ok(/FAILED/.test(failed) && /Rolled back/.test(failed), '#9: the update fails and is rolled back: ' + failed)
    const prod = cli.get('orders-sync', 'Production')
    eq(prod.configs.map((c) => [c.status, Object.keys(c.properties)]), [['Update failed', ['log.level']], ['Applied', ['db.host', 'db.password']]], '#9: the failed configuration carries only log.level, the applied one still has db.host and db.password')
    const desc = sh('runtime-mgr:application:describe', 'orders-sync', '--environment', 'Production')
    ok(/Status:\s+Running/.test(desc) && /Update strategy:\s+rolling/.test(desc) && !/Not running/.test(desc), '#9: Production stays Running through the failed rolling update')
    ok(/ERROR Failed to start application: the property 'db.host' is not set/.test(sh('runtime-mgr:application:logs', 'orders-sync', prod.configs[0].hash, '--environment', 'Production')), '#9: the log of the failed configuration names the first missing property, db.host')
    sh('runtime-mgr:application:modify', 'orders-sync', '--environment', 'Sandbox', '--property', 'log.level:DEBUG')
    const sbx = sh('runtime-mgr:application:describe', 'orders-sync', '--environment', 'Sandbox')
    ok(/Update strategy:\s+recreate/.test(sbx) && /Not running/.test(sbx) && /Status:\s+Running/.test(sbx), '#9: the same mistake on Sandbox (recreate) shows Not running steps in the rollout, then Running again after the rollback')
    ok(/--propertiesFile prod.properties$/.test(by[9].bashGood?.trim() ?? ''), '#9: the fixed command uses --propertiesFile prod.properties')
    const fixed = sh('runtime-mgr:application:modify', 'orders-sync', '--environment', 'Production', '--propertiesFile', 'prod.properties')
    ok(!/FAILED/.test(fixed), '#9: the complete properties file is accepted: ' + fixed)
    const after = sh('runtime-mgr:application:describe', 'orders-sync', '--environment', 'Production')
    ok(/Status:\s+Running/.test(after) && /Properties:\s+db.host, db.password, log.level/.test(after), '#9: afterwards Production is Running with all three properties')
  }

  // 10. a redelivered message creates the order again
  both(10, undefined, (w, rt) => {
    sysOf(rt, 'payments-api').failNext = 2
    const r = post(rt, '/orders', { customerId: 'C-1001', total: 25 }, { 'content-type': 'application/json', 'x-message-id': 'm-1' })
    eq(r.status, 200, `#10 ${w}: the intake answers 200`)
    eq(rt.mqLog.map((m) => m.outcome), ['not acknowledged: back in the queue', 'not acknowledged: back in the queue', 'acked'], `#10 ${w}: three deliveries: nack, nack, ack`)
    eq(sysOf(rt, 'payments-api').state.n ?? 0, 1, `#10 ${w}: one payment`)
    eq(made(rt), w === 'bad' ? 3 : 1, `#10 ${w}: ${w === 'bad' ? 'three orders for one message' : 'one order for one message'}`)
    if (w === 'good') ok(['1', '2', '3'].every((n) => rt.mqLog.some((m) => m.logs.some((l) => l.msg === `Message m-1, delivery ${n}`))), '#10 good: attributes.deliveryCount shows deliveries 1, 2 and 3 in the log')
  })

  // ---- 13b. the matrix 11-30 of Part 4: the rows that say "Run in the lab" are run here, the others say "Not run"
  const matrix = part4.split(/^### Scenarios 11-30:.*$/m)[1] ?? ''
  const rows = matrix.split('\n').filter((l) => /^\| \*\*\d+\*\* \|/.test(l)).map((l) => { const c = l.slice(2, -2).split(' | '); return { n: +c[0].replace(/\*/g, ''), cells: c.slice(1) } })
  eq(rows.map((r) => r.n), Array.from({ length: 20 }, (_, i) => i + 11), 'part 4 matrix: rows 11 to 30, in order')
  ok(rows.every((r) => r.cells.length === 3 && r.cells.every((x) => x.length > 40)), 'part 4 matrix: every row has a symptom, a root cause and a remediation')
  ok(!/\$/.test(matrix.replace(/`[^`]*`/g, '')), 'part 4 matrix: no stray $ outside code')
  ok(rows.every((r) => /Run in the lab|Not run|section 7f/.test(r.cells[1])), 'part 4 matrix: every root cause says whether the lab runs it')
  eq(rows.filter((r) => /Run in the lab/.test(r.cells[1])).map((r) => r.n), [11, 12, 13, 15, 16, 25, 28], 'part 4 matrix: the rows that claim a lab run are 11, 12, 13, 15, 16, 25 and 28 (16 rests on section 7f)')
  const rowText = (n) => rows.find((r) => r.n === n)?.cells.join(' ') ?? ''
  for (const [n, parts] of Object.entries({ 11: ['/orders/42', '404', '/orders/{id}'], 12: ['HTTP:NOT_FOUND', '500', '404'], 13: ['10.0.0.7', '10.0.0.0/24', '172.16.0.5', '403'], 15: ['401', 'old key', 'new key'], 25: ['DB:QUERY_EXECUTION', '500'], 28: ['OS:KEY_NOT_FOUND', 'lastRun', 'never', 'os:default-value'] })) ok(parts.every((p) => rowText(+n).includes(p)), `part 4 matrix: row ${n} quotes the values that the lab run below uses (${parts.join(', ')})`)
  const byId = (id) => E.LABS.find((l) => l.id === id)
  const flowOnly = (id, code, cut) => { const r = bootLab(byId(id), code, cut); ok(r.d.ok, `matrix: the ${id} app deploys: ${JSON.stringify(r.d.problems)}`); return r }
  {
    // 11. the path of a listener
    const P = (path) => `<flow name="orders-flow"><http:listener config-ref="HTTP_Listener_config" path="${path}" allowedMethods="GET"/><set-payload value="#[{ orders: [] }]"/></flow>`
    const st = (path) => { const { rt } = flowOnly('hello-mule', P(path)); return ['/orders', '/orders/42'].map((u) => get(rt, u).status) }
    eq(st('/orders'), [200, 404], '#11: path /orders answers /orders and not /orders/42'); eq(st('/orders/{id}'), [404, 200], '#11: path /orders/{id} answers /orders/42 and not /orders'); eq(st('/orders/*'), [200, 200], '#11: a trailing * catches the sub-path')
    // 12. an upstream 404
    const U = (listener, h) => `<flow name="profile-flow">${listener}<http:request config-ref="Customers" method="GET" path="/customers/{id}"><http:uri-params>#[{ id: attributes.uriParams.id }]</http:uri-params></http:request><set-payload value="#[{ id: payload.id, name: payload.name }]"/>${h}</flow>`
    const L0 = '<http:listener config-ref="HTTP_Listener_config" path="/customers/{id}/profile" allowedMethods="GET"/>', L1 = '<http:listener config-ref="HTTP_Listener_config" path="/customers/{id}/profile" allowedMethods="GET"><http:response statusCode="#[vars.httpStatus default 200]"/></http:listener>'
    const H = '<error-handler><on-error-continue type="HTTP:NOT_FOUND"><set-variable variableName="httpStatus" value="#[404]"/><set-payload value="#[{ error: \'Unknown customer\' }]"/></on-error-continue></error-handler>'
    let r = get(flowOnly('customer-profile', U(L0, '')).rt, '/customers/C-9999/profile'); eq([r.status, r.error?.type], [500, 'HTTP:NOT_FOUND'], '#12 as found: an unknown customer is a 500 HTTP:NOT_FOUND')
    r = get(flowOnly('customer-profile', U(L1, H)).rt, '/customers/C-9999/profile'); eq([r.status, body(r)], [404, { error: 'Unknown customer' }], '#12 fixed: an unknown customer is a 404'); eq(get(flowOnly('customer-profile', U(L1, H)).rt, '/customers/C-1001/profile').status, 200, '#12 fixed: a known customer still gets 200')
    // 13 and 15. policies of API Manager
    const APP = `<api-gateway:autodiscovery apiId="5001" flowRef="orders-flow"/>\n<flow name="orders-flow"><http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="GET"/><set-payload value="#[{ orders: [] }]"/></flow>`
    let a = flowOnly('protect-api', APP, '<api-gateway:autodiscovery'); a.apim.addPolicy('5001', 'ip-allowlist', { ips: ['10.0.0.0/24'] })
    const ip = (x) => get(a.rt, '/orders', undefined, x ? { 'x-forwarded-for': x } : {})
    eq([ip('10.0.0.7').status, ip('172.16.0.5').status, ip().status, ip('172.16.0.5').body], [200, 403, 403, 'IP is rejected'], '#13: an address in the subnet gets 200, a load balancer address and no address get 403 IP is rejected')
    a = flowOnly('protect-api', APP, '<api-gateway:autodiscovery'); a.apim.addPolicy('5001', 'jwt-validation', { key: 'old-key', audience: 'orders' })
    const exp = a.apim.nowSec() + 3600, jwt = (k) => get(a.rt, '/orders', undefined, { authorization: 'Bearer ' + E.makeJwt({ aud: 'orders', exp }, k) })
    r = jwt('new-key'); eq([jwt('old-key').status, r.status, r.body], [200, 401, 'Signature was not validated, or is invalid'], '#15: a token signed with the old key gets 200, one signed with a new key gets 401 and the signature message')
    a.apim.removePolicy('5001', 'jwt-validation'); a.apim.addPolicy('5001', 'jwt-validation', { key: 'new-key', audience: 'orders' })
    eq([jwt('new-key').status, jwt('old-key').status], [200, 401], '#15: after the key in the policy is updated it is the other way round')
    // 25. a retried insert
    const lab = byId('idempotent-insert'), flows = (src) => src.slice(src.indexOf('<flow')).replace(/<\/mule>\s*$/, '')
    for (const w of ['starter', 'solution']) {
      const { rt } = flowOnly('idempotent-insert', flows(w === 'starter' ? lab.files[lab.openFile] : lab.solution[lab.openFile]))
      const before = rt.db.tables.customers.rows.length, c = { id: 'C-5001', name: 'Rhea' }, first = post(rt, '/customers', c), second = post(rt, '/customers', c)
      eq([first.status, body(first).status, rt.db.tables.customers.rows.length - before], [200, 'created', 1], `#25 ${w}: the first POST creates the customer, once`)
      if (w === 'starter') eq([second.status, second.error?.type], [500, 'DB:QUERY_EXECUTION'], '#25 as found: the retry is a 500 DB:QUERY_EXECUTION')
      else eq([second.status, body(second).status], [200, 'already-exists'], '#25 solution: the retry is answered already-exists')
    }
    // 28. a missing key
    const R = (inner) => `<flow name="last-run-flow"><http:listener config-ref="HTTP_Listener_config" path="/last-run" allowedMethods="GET"/>${inner}<set-payload value="#[{ lastRun: payload }]"/></flow>`
    r = get(flowOnly('hello-mule', R('<os:retrieve key="lastRun"/>')).rt, '/last-run'); eq([r.status, r.error?.type], [500, 'OS:KEY_NOT_FOUND'], '#28: retrieve of a missing key is a 500 OS:KEY_NOT_FOUND')
    r = get(flowOnly('hello-mule', R('<os:retrieve key="lastRun"><os:default-value>never</os:default-value></os:retrieve>')).rt, '/last-run'); eq([r.status, body(r)], [200, { lastRun: 'never' }], '#28: with os:default-value it answers never')
  }

  // ---- 13c. lesson 5.5: First Successful moves on after any error, a 404 from the primary included
  {
    const FS = (id) => `<flow name="pricing-flow"><http:listener config-ref="HTTP_Listener_config" path="/price" allowedMethods="GET"/><first-successful><route><http:request config-ref="Customers" method="GET" path="/customers/${id}"/></route><route><set-payload value="#[{ source: 'fallback' }]"/></route></first-successful></flow>`
    const known = get(flowOnly('customer-profile', FS('C-1001')).rt, '/price'), unknown = get(flowOnly('customer-profile', FS('C-9999')).rt, '/price')
    eq([known.status, body(known).id], [200, 'C-1001'], '5.5: a primary that answers provides the result')
    eq([unknown.status, body(unknown)], [200, { source: 'fallback' }], '5.5: a 404 from the primary is an error, so the fallback route runs')
    const lessons = fs.readFileSync('content/mulesoft/roadmap.md', 'utf8').split(/^### 5\.5 /m)[1]?.split(/^### 5\.6 /m)[0] ?? ''
    ok(/404/.test(lessons) && /does not say which one/.test(lessons) && !/last error propagates/.test(lessons), '5.5: the lesson says that a 404 moves on, and no longer claims that the last error propagates')
  }
}

// ---- 14. flow replay timing
{
  const { ownMs, dwellMs, stillRunning } = E
  const t = [{ depth: 0, ms: 5010 }, { depth: 1, ms: 5005 }, { depth: 2, ms: 5001 }, { depth: 1, ms: 2 }, { depth: 0, ms: 1 }]
  eq([0, 1, 2, 3, 4].map((i) => ownMs(t, i)), [3, 4, 5001, 2, 1], 'replay: own time is the duration minus the direct children')
  eq([dwellMs(1), dwellMs(5000), dwellMs(5000, 2), dwellMs(100, 0.5)], [340.5, 2200, 1100, 780], 'replay: dwell is 340 ms plus half the own time, capped, divided by the speed')
  eq([stillRunning(t, 0, 2), stillRunning(t, 1, 2), stillRunning(t, 2, 2), stillRunning(t, 1, 3), stillRunning(t, 0, 4)], [true, true, false, false, false], 'replay: a container is running while the replay is inside it')
  const r = get(boot(GREET).rt, '/greetings/Asha')
  ok(r.steps.every((_, i) => ownMs(r.steps, i) >= 0 && ownMs(r.steps, i) <= r.ms), 'replay: a real run has sensible own times')
}

// ---- 15. what the Queues tab animates
{
  const { diffQueues, emptySnap, Broker } = E
  const br = new Broker([{ name: 'q', type: 'standard', dlq: 'd', maxDeliveries: 1, ackTimeoutMs: 1000 }, { name: 'd', type: 'standard' }])
  let snap = emptySnap()
  const step = (runs = []) => { const r = diffQueues(snap, [...br.queues.values()], runs); snap = r.next; return { fx: [...r.changes.fx.values()], gone: r.changes.gone.map((g) => g.queue) } }
  br.publish('q', 'a', 'text/plain'); eq(step(), { fx: ['enter'], gone: [] }, 'queues: a new message enters')
  eq(step(), { fx: [], gone: [] }, 'queues: nothing changed, nothing animates')
  br.next(br.queues.get('q')); eq(step(), { fx: ['change'], gone: [] }, 'queues: a delivery flashes the message')
  br.advance(2000); eq(step(), { fx: ['dlq'], gone: [] }, 'queues: the last failed delivery drops it into the dead-letter queue')
  br.queues.get('d').msgs.length = 0; eq(step(), { fx: [], gone: ['d'] }, 'queues: a removed message leaves its queue')
  const run = { queue: 'q', messageId: 'never-seen' }
  eq(step([run]), { fx: [], gone: ['q'] }, 'queues: a message delivered and removed between two drawings still leaves')
  eq(step([run]), { fx: [], gone: [] }, 'queues: a delivery is shown once')
}

// ---- 16. what the Database tab animates
{
  const { Database, snapDb, diffDb } = E
  const db = new Database({ t: { columns: ['id', 'v'], pk: 'id', rows: [{ id: 1, v: 'a' }, { id: 2, v: 'b' }] } })
  const before = snapDb(db)
  eq(diffDb(before, snapDb(db)).size, 0, 'rows: nothing changed, nothing animates')
  db.run("UPDATE t SET v = 'z' WHERE id = 1"); db.run('DELETE FROM t WHERE id = 2'); db.run("INSERT INTO t (id, v) VALUES (3, 'c')")
  const c = diffDb(before, snapDb(db)).get('t')
  eq([[...c.inserted], [...c.updated], c.deleted], [['3'], ['1'], [{ id: 2, v: 'b' }]], 'rows: insert, update and delete are told apart')
}

console.log(`${bad ? 'FAILED' : 'All'} ${checks} checks ${bad ? `(${bad} failed)` : 'passed ✓'}${labCount ? ` (${labCount} labs)` : ''}`)
process.exit(bad ? 1 : 0)

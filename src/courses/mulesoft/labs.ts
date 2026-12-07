// The guided labs of the Mule Lab. Each lab is a real Mule project (starter), a solution, and automated checks that drive the simulated runtime.
import { Vfs } from './engine/vfs'
import type { Runtime } from './engine/runtime'

export interface CheckCtx { rt: Runtime; server: Vfs; project: Vfs; deployed: boolean }
export interface LabStep { title: string; check: (c: CheckCtx) => { ok: boolean; msg: string } }
export interface Lab {
  id: string; title: string; level: 'Beginner' | 'Intermediate' | 'Advanced'; modules: number[]
  summary: string; goal: string; learn: string[]; hints: string[]; trace: string
  root: string; openFile: string
  files: Record<string, string>; solution: Record<string, string>
  server?: Record<string, string>; serverDirs?: string[]
  steps: LabStep[]
}

export const HOME = '/home/dev'
export const SAMPLE_CSV = 'customerId,total\nC-1001,10\nC-1002,20.5\nC-1003,7\n'

export function makeServer(lab: { server?: Record<string, string>; serverDirs?: string[] }): Vfs {
  const v = new Vfs(lab.server ?? {}); for (const d of lab.serverDirs ?? []) v.mkdirp(d); return v
}
export function makeProject(lab: Lab, extra: Record<string, string> = {}): Vfs {
  return new Vfs({ [`${HOME}/samples/orders.csv`]: SAMPLE_CSV, ...lab.files, ...extra })
}

const NS = 'xmlns="http://www.mulesoft.org/schema/mule/core" xmlns:http="http://www.mulesoft.org/schema/mule/http" xmlns:ee="http://www.mulesoft.org/schema/mule/ee/core" xmlns:os="http://www.mulesoft.org/schema/mule/os" xmlns:file="http://www.mulesoft.org/schema/mule/file"'
const LISTENER = '  <http:listener-config name="HTTP_Listener_config">\n    <http:listen-connection host="0.0.0.0" port="8081"/>\n  </http:listener-config>'
const mule = (body: string, configs = '') => `<?xml version="1.0" encoding="UTF-8"?>\n<mule ${NS}>\n${LISTENER}\n${configs}${body}\n</mule>\n`
const pom = (id: string) => `<project>\n  <modelVersion>4.0.0</modelVersion>\n  <groupId>com.acme</groupId>\n  <artifactId>${id}</artifactId>\n  <version>1.0.0-SNAPSHOT</version>\n  <packaging>mule-application</packaging>\n</project>\n`
const req = (name: string, port: number) => `  <http:request-config name="${name}">\n    <http:request-connection host="localhost" port="${port}"/>\n  </http:request-config>\n`
const project = (id: string, xml: string, extra: Record<string, string> = {}) => {
  const root = `${HOME}/${id}`
  return { root, files: { [`${root}/pom.xml`]: pom(id), [`${root}/src/main/mule/${id}.xml`]: xml, ...extra } }
}
const at = (root: string, id: string) => `${root}/src/main/mule/${id}.xml`

const get = (c: CheckCtx, path: string, query?: Record<string, string>) => c.rt.request({ method: 'GET', path, query })
const post = (c: CheckCtx, path: string, body: unknown, headers: Record<string, string> = {}) => c.rt.request({ method: 'POST', path, body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } })
const sys = (c: CheckCtx, id: string) => c.rt.systems.find((s) => s.id === id)!
const json = (body: string): any => { try { return JSON.parse(body) } catch { return body } }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const show = (x: unknown) => (typeof x === 'string' ? JSON.stringify(x) : JSON.stringify(x))
const deployedOr = (c: CheckCtx, f: () => { ok: boolean; msg: string }) => (c.deployed ? f() : { ok: false, msg: 'The application did not deploy. Open the Problems list, fix them, and deploy again.' })

// ================================================================= 1. Hello Mule
const L1 = project('hello-mule', mule(`
  <flow name="hello-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/hello"/>
    <!-- TODO: set the payload so the response body is: Hello Mule! -->
  </flow>`))
// ================================================================= 2. Greetings
const GREET_BODY = (withChoice: boolean) => `
  <flow name="greeting-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/greetings/{name}" allowedMethods="GET">
      <http:error-response statusCode="#[vars.httpStatus default 500]">
        <http:body>#[payload]</http:body>
      </http:error-response>
    </http:listener>
    <set-variable variableName="lang" value="#[attributes.queryParams.lang default 'en']"/>
${withChoice ? `    <choice>
      <when expression="#[vars.lang == 'en']">
        <set-payload value="#['Hello ' ++ attributes.uriParams.name]"/>
      </when>
      <when expression="#[vars.lang == 'hi']">
        <set-payload value="#['Namaste ' ++ attributes.uriParams.name]"/>
      </when>
      <otherwise>
        <raise-error type="APP:UNSUPPORTED_LANGUAGE" description="#['Unsupported language: $(vars.lang)']"/>
      </otherwise>
    </choice>
    <error-handler>
      <on-error-propagate type="APP:UNSUPPORTED_LANGUAGE">
        <set-variable variableName="httpStatus" value="#[400]"/>
        <set-payload value="#[{ error: error.description }]"/>
      </on-error-propagate>
    </error-handler>` : `    <!-- TODO: choose the greeting by language: en -> Hello, hi -> Namaste.
         Any other language must raise APP:UNSUPPORTED_LANGUAGE and answer 400 with { "error": "Unsupported language: xx" }. -->
    <set-payload value="#['Hello ' ++ attributes.uriParams.name]"/>`}
  </flow>`
const L2 = project('greetings', mule(GREET_BODY(false)))
const L2s = project('greetings', mule(GREET_BODY(true)))
// ================================================================= 3. Transform
const TRANSFORM = (script: string) => `
  <flow name="summary-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/orders/summary" allowedMethods="POST"/>
    <ee:transform>
      <ee:message>
        <ee:set-payload><![CDATA[%dw 2.0
output application/json
---
${script}]]></ee:set-payload>
      </ee:message>
    </ee:transform>
  </flow>`
const L3 = project('order-summary', mule(TRANSFORM('payload   // TODO: return { orderId, lines, total }')))
const L3s = project('order-summary', mule(TRANSFORM('{\n  orderId: payload.id,\n  lines: sizeOf(payload.items default []),\n  total: sum(payload.items map ($.qty * $.price)) default 0\n}')))
// ================================================================= 4 + 5. System API call and error handler order
const PROFILE = (handlers: string, todo = false) => `
  <flow name="profile-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/customers/{id}/profile" allowedMethods="GET">
      <http:response statusCode="#[vars.httpStatus default 200]"/>
    </http:listener>
${todo ? `    <!-- TODO 1: call GET /customers/{id} on the Customers System API (use http:uri-params)
         TODO 2: return only id, name and tier
         TODO 3: HTTP:NOT_FOUND -> 404 { "error": "Customer C-9 not found" }
                 HTTP:CONNECTIVITY -> 503 { "error": "Customers system unavailable" } -->` : `    <http:request config-ref="Customers" method="GET" path="/customers/{id}">
      <http:uri-params>#[{ id: attributes.uriParams.id }]</http:uri-params>
    </http:request>
    <set-payload value="#[{ id: payload.id, name: payload.name, tier: payload.tier }]"/>
    <error-handler>
${handlers}
    </error-handler>`}
  </flow>`
const H_ANY = `      <on-error-continue type="ANY">
        <set-variable variableName="httpStatus" value="#[500]"/>
        <set-payload value="#[{ error: 'Something went wrong' }]"/>
      </on-error-continue>`
const H_NF = `      <on-error-continue type="HTTP:NOT_FOUND">
        <set-variable variableName="httpStatus" value="#[404]"/>
        <set-payload value="#[{ error: 'Customer ' ++ attributes.uriParams.id ++ ' not found' }]"/>
      </on-error-continue>`
const H_CONN = `      <on-error-continue type="HTTP:CONNECTIVITY">
        <set-variable variableName="httpStatus" value="#[503]"/>
        <set-payload value="#[{ error: 'Customers system unavailable' }]"/>
      </on-error-continue>`
const L4 = project('customer-profile', mule(PROFILE('', true), req('Customers', 8082)))
const L4s = project('customer-profile', mule(PROFILE(`${H_NF}\n${H_CONN}`), req('Customers', 8082)))
const L5 = project('handler-order', mule(PROFILE(`${H_ANY}\n${H_NF}\n${H_CONN}`), req('Customers', 8082)))
const L5s = project('handler-order', mule(PROFILE(`${H_NF}\n${H_CONN}\n${H_ANY}`), req('Customers', 8082)))
// ================================================================= 6. Customer 360
const C360_OPEN = `
  <flow name="customer-360-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/customers/{id}/360" allowedMethods="GET">
      <http:response statusCode="#[vars.httpStatus default 200]"/>
    </http:listener>
    <set-variable variableName="id" value="#[attributes.uriParams.id]"/>`
const L6 = project('customer-360', mule(`${C360_OPEN}
    <!-- TODO: today the calls run one after the other and one failure breaks everything.
         Run them in parallel with scatter-gather. If Orders is down, answer 200 anyway with orderCount 0 and
         warnings: ["orders unavailable"]. If Customers is down, answer 503 { "error": "Customers system unavailable" }. -->
    <http:request config-ref="Customers" method="GET" path="/customers/{id}">
      <http:uri-params>#[{ id: vars.id }]</http:uri-params>
    </http:request>
    <set-variable variableName="customer" value="#[payload]"/>
    <http:request config-ref="Orders" method="GET" path="/orders">
      <http:query-params>#[{ customerId: vars.id }]</http:query-params>
    </http:request>
    <set-payload value="#[{ customer: vars.customer.name, orderCount: sizeOf(payload), warnings: [] }]"/>
  </flow>`, req('Customers', 8082) + req('Orders', 8083)))
const L6s = project('customer-360', mule(`${C360_OPEN}
    <scatter-gather>
      <route>
        <http:request config-ref="Customers" method="GET" path="/customers/{id}">
          <http:uri-params>#[{ id: vars.id }]</http:uri-params>
        </http:request>
      </route>
      <route>
        <try>
          <http:request config-ref="Orders" method="GET" path="/orders">
            <http:query-params>#[{ customerId: vars.id }]</http:query-params>
          </http:request>
          <error-handler>
            <on-error-continue type="ANY">
              <set-payload value="#[{ failed: true }]"/>
            </on-error-continue>
          </error-handler>
        </try>
      </route>
    </scatter-gather>
    <ee:transform>
      <ee:message>
        <ee:set-payload><![CDATA[%dw 2.0
output application/json
var customer = payload[0].payload
var orders = payload[1].payload
---
{
  customer: customer.name,
  orderCount: if (orders is Object) 0 else sizeOf(orders),
  warnings: if (orders is Object) ["orders unavailable"] else []
}]]></ee:set-payload>
      </ee:message>
    </ee:transform>
    <error-handler>
      <on-error-continue type="MULE:COMPOSITE_ROUTING">
        <set-variable variableName="httpStatus" value="#[503]"/>
        <set-payload value="#[{ error: 'Customers system unavailable' }]"/>
      </on-error-continue>
    </error-handler>
  </flow>`, req('Customers', 8082) + req('Orders', 8083)))
// ================================================================= 7. Idempotent intake
const INTAKE = (solved: boolean) => `
  <flow name="intake-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="POST"/>
${solved ? `    <set-variable variableName="key" value="#[attributes.headers.'idempotency-key']"/>
    <try>
      <os:retrieve key="#[vars.key]"/>
      <error-handler>
        <on-error-continue type="OS:KEY_NOT_FOUND">
          <http:request config-ref="Orders" method="POST" path="/orders"/>
          <os:store key="#[vars.key]"/>
        </on-error-continue>
      </error-handler>
    </try>` : `    <!-- TODO: a client may retry the same request. Read the Idempotency-Key header and use the Object Store so
         the same key never creates a second order: the repeat must return the first order. -->
    <http:request config-ref="Orders" method="POST" path="/orders"/>`}
  </flow>`
const L7 = project('order-intake', mule(INTAKE(false), req('Orders', 8083)))
const L7s = project('order-intake', mule(INTAKE(true), req('Orders', 8083)))
// ================================================================= 8. CSV importer
const IMPORT = (solved: boolean) => `
  <flow name="csv-import-flow">
    <file:listener config-ref="File_config" directory="inbox"${solved ? ' moveToDirectory="processed"' : ''}/>
    <logger level="INFO" message="#['New file: ' ++ attributes.fileName]"/>
${solved ? `    <ee:transform>
      <ee:message>
        <ee:set-payload><![CDATA[%dw 2.0
output application/json
---
payload map { customerId: $.customerId, total: $.total as Number }]]></ee:set-payload>
      </ee:message>
    </ee:transform>
    <foreach>
      <http:request config-ref="Orders" method="POST" path="/orders"/>
    </foreach>` : `    <!-- TODO: 1. move the file to processed when it succeeds (moveToDirectory on the listener)
         2. turn the CSV rows into JSON (ee:transform, total as Number)
         3. POST each row to the Orders System API (foreach + http:request) -->`}
  </flow>`
const FILE_CFG = '  <file:config name="File_config">\n    <file:connection workingDir="/srv/mule"/>\n  </file:config>\n'
const L8 = project('csv-importer', mule(IMPORT(false), FILE_CFG + req('Orders', 8083)))
const L8s = project('csv-importer', mule(IMPORT(true), FILE_CFG + req('Orders', 8083)))
// ================================================================= 9. Retry
const PAY = (solved: boolean) => `
  <flow name="pay-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/pay" allowedMethods="POST">
      <http:response statusCode="#[vars.httpStatus default 200]"/>
    </http:listener>
${solved ? `    <until-successful maxRetries="3" millisBetweenRetries="1000">
      <http:request config-ref="Payments" method="POST" path="/payments"/>
    </until-successful>
    <error-handler>
      <on-error-continue type="MULE:RETRY_EXHAUSTED">
        <set-variable variableName="httpStatus" value="#[503]"/>
        <set-payload value="#[{ error: 'Payments unavailable, please try again later' }]"/>
      </on-error-continue>
    </error-handler>` : `    <!-- TODO: the Payments system is flaky and sometimes answers 503. Retry the call up to 3 more times (until-successful).
         If it still fails, answer 503 { "error": "Payments unavailable, please try again later" }. -->
    <http:request config-ref="Payments" method="POST" path="/payments"/>`}
  </flow>`
const L9 = project('flaky-payments', mule(PAY(false), req('Payments', 8085)))
const L9s = project('flaky-payments', mule(PAY(true), req('Payments', 8085)))

// ================================================================= the labs
export const LABS: Lab[] = [
  {
    id: 'hello-mule', title: 'Hello Mule', level: 'Beginner', modules: [3, 5], ...L1, openFile: at(L1.root, 'hello-mule'),
    summary: 'Deploy your first flow and watch one event travel through it.',
    goal: 'Make `GET /hello` answer with the text `Hello Mule!`.',
    learn: ['A flow starts with a **source** (the HTTP listener) and then runs **processors** in order.', 'The **event** carries a payload, attributes and variables. `set-payload` changes the payload.', 'The Trace tab shows the event before and after every processor.'],
    hints: ['After the listener, add `<set-payload value="Hello Mule!"/>`.', 'Press Deploy, then send `GET /hello` from the Request tab or with `curl http://localhost:8081/hello` in the terminal.'],
    trace: 'Open the Trace tab: compare the payload before and after `set-payload`.',
    solution: { [at(L1.root, 'hello-mule')]: mule('\n  <flow name="hello-flow">\n    <http:listener config-ref="HTTP_Listener_config" path="/hello"/>\n    <set-payload value="Hello Mule!"/>\n  </flow>') },
    steps: [
      { title: 'The application deploys', check: (c) => ({ ok: c.deployed, msg: 'The application did not deploy. Check the Problems list.' }) },
      { title: 'GET /hello answers 200 with "Hello Mule!"', check: (c) => deployedOr(c, () => { const r = get(c, '/hello'); return { ok: r.status === 200 && r.body === 'Hello Mule!', msg: `Got ${r.status} with body ${show(r.body)}. Expected 200 and "Hello Mule!".` } }) },
    ],
  },
  {
    id: 'greetings', title: 'Greetings: variables, choice and a custom error', level: 'Beginner', modules: [3, 5, 8], ...L2, openFile: at(L2.root, 'greetings'),
    summary: 'Route on a query parameter and turn a bad value into a clean 400.',
    goal: 'Greet in English or Hindi, and answer `400` for any other language.',
    learn: ['`choice` runs the first `when` that is true, otherwise `otherwise`.', '`raise-error` creates your own error type (with your own namespace, such as `APP`).', '`on-error-propagate` runs your recovery steps and then still fails, so the listener uses `http:error-response`.'],
    hints: ['Wrap the greeting in a `choice` with a `when` for `en`, a `when` for `hi` and an `otherwise` that raises the error.', 'The error handler goes inside the flow, after the processors. Set `httpStatus` to 400 and the payload to `{ error: error.description }`.', 'Try `?lang=xx` and open the Trace tab: find the step where the error was raised.'],
    trace: 'Send `?lang=xx` and read the trace: each `when` is evaluated in order, then `otherwise` raises the error and the handler runs.',
    solution: { [at(L2.root, 'greetings')]: mule(GREET_BODY(true)) },
    steps: [
      { title: 'GET /greetings/Asha answers "Hello Asha"', check: (c) => deployedOr(c, () => { const r = get(c, '/greetings/Asha'); return { ok: r.status === 200 && r.body === 'Hello Asha', msg: `Got ${r.status} ${show(r.body)}.` } }) },
      { title: '?lang=hi answers "Namaste Asha"', check: (c) => deployedOr(c, () => { const r = get(c, '/greetings/Asha', { lang: 'hi' }); return { ok: r.body === 'Namaste Asha', msg: `Got ${show(r.body)}.` } }) },
      { title: '?lang=xx answers 400 with an "Unsupported language" error', check: (c) => deployedOr(c, () => { const r = get(c, '/greetings/Asha', { lang: 'xx' }); const b = json(r.body); return { ok: r.status === 400 && typeof b?.error === 'string' && b.error.includes('Unsupported language'), msg: `Got ${r.status} ${show(r.body)}. Expected 400 and { "error": "Unsupported language: xx" }.` } }) },
    ],
  },
  {
    id: 'order-summary', title: 'Summarise an order with DataWeave', level: 'Beginner', modules: [6], ...L3, openFile: at(L3.root, 'order-summary'),
    summary: 'Use Transform Message to turn a JSON order into a summary.',
    goal: 'POST an order to `/orders/summary` and return `{ orderId, lines, total }`.',
    learn: ['`ee:transform` runs a DataWeave script on the event. `payload` is the parsed request body.', 'Missing data is `null`: `default` gives it a value.', 'The Trace tab shows the payload before and after the transform.'],
    hints: ['`lines` is `sizeOf(payload.items)`, and `total` is `sum(payload.items map ($.qty * $.price))`.', 'An order with no `items` must give `lines: 0` and `total: 0`. Use `default`.', 'Send the sample body from the Request tab.'],
    trace: 'Compare the payload before and after the Transform Message step.',
    solution: { [at(L3.root, 'order-summary')]: mule(TRANSFORM('{\n  orderId: payload.id,\n  lines: sizeOf(payload.items default []),\n  total: sum(payload.items map ($.qty * $.price)) default 0\n}')) },
    steps: [
      { title: 'An order with two items is summarised', check: (c) => deployedOr(c, () => { const r = post(c, '/orders/summary', { id: 'O-9', items: [{ sku: 'A', qty: 2, price: 10 }, { sku: 'B', qty: 1, price: 5.5 }] }); const b = json(r.body); return { ok: same(b, { orderId: 'O-9', lines: 2, total: 25.5 }), msg: `Got ${show(r.body)}. Expected {"orderId":"O-9","lines":2,"total":25.5}.` } }) },
      { title: 'An order without items gives lines 0 and total 0', check: (c) => deployedOr(c, () => { const r = post(c, '/orders/summary', { id: 'O-10' }); const b = json(r.body); return { ok: same(b, { orderId: 'O-10', lines: 0, total: 0 }), msg: `Got ${show(r.body)}. Expected {"orderId":"O-10","lines":0,"total":0}.` } }) },
    ],
  },
  {
    id: 'customer-profile', title: 'Call a System API and handle its errors', level: 'Intermediate', modules: [4, 7, 8], ...L4, openFile: at(L4.root, 'customer-profile'),
    summary: 'Call the Customers System API, reshape the answer, and map failures to clean responses.',
    goal: 'Return a customer profile, a `404` for an unknown customer and a `503` when the system is down.',
    learn: ['`http:request` calls another system. A 404 from it raises `HTTP:NOT_FOUND`; a system that is down raises `HTTP:CONNECTIVITY`.', 'After `http:request`, **attributes** are the *response* attributes, not the request ones.', '`on-error-continue` makes the flow succeed, so the listener answers with `http:response`: put the status in a variable.'],
    hints: ['Request: `<http:request config-ref="Customers" method="GET" path="/customers/{id}">` with `<http:uri-params>#[{ id: attributes.uriParams.id }]</http:uri-params>`.', 'Shape the answer with `set-payload` and `#[{ id: payload.id, name: payload.name, tier: payload.tier }]`.', 'Use the Systems tab (or `systems down customers-api`) to test the 503 path yourself.'],
    trace: 'Look at the `http:request` step: the payload becomes the customer and the attributes become the response attributes (status code, headers).',
    solution: { [at(L4.root, 'customer-profile')]: mule(PROFILE(`${H_NF}\n${H_CONN}`), req('Customers', 8082)) },
    steps: [
      { title: 'C-1001 returns id, name and tier only', check: (c) => deployedOr(c, () => { const r = get(c, '/customers/C-1001/profile'); const b = json(r.body); return { ok: r.status === 200 && same(b, { id: 'C-1001', name: 'Ada Lovelace', tier: 'gold' }), msg: `Got ${r.status} ${show(r.body)}.` } }) },
      { title: 'An unknown customer answers 404 with a clear error', check: (c) => deployedOr(c, () => { const r = get(c, '/customers/C-9/profile'); const b = json(r.body); return { ok: r.status === 404 && b?.error === 'Customer C-9 not found', msg: `Got ${r.status} ${show(r.body)}. Expected 404 and {"error":"Customer C-9 not found"}.` } }) },
      { title: 'When the Customers system is down, answer 503', check: (c) => deployedOr(c, () => { sys(c, 'customers-api').slow = false; sys(c, 'customers-api').up = false; const r = get(c, '/customers/C-1001/profile'); const b = json(r.body); return { ok: r.status === 503 && b?.error === 'Customers system unavailable', msg: `Got ${r.status} ${show(r.body)}. Expected 503 and {"error":"Customers system unavailable"}.` } }) },
    ],
  },
  {
    id: 'handler-order', title: 'Why order matters in an error handler', level: 'Intermediate', modules: [8], ...L5, openFile: at(L5.root, 'handler-order'),
    summary: 'The handlers are right but nothing works. Find out why.',
    goal: 'Make a missing customer answer `404` and a down system answer `503`, while everything else is still `500`.',
    learn: ['An error handler tries its `on-error` blocks **in the order written** and runs the **first one that matches**.', '`ANY` matches every error, so written first it hides the specific handlers below it.', 'Write specific types first and `ANY` last.'],
    hints: ['Deploy, ask for `/customers/C-9/profile`, and open the Trace tab. Which handler ran?', 'You do not need to change any handler body. Only their order.', 'Move the `ANY` handler to the bottom of the `error-handler`.'],
    trace: 'In the trace, the `on-error-continue (ANY)` step runs first for a 404, and the other handlers never get a chance.',
    solution: { [at(L5.root, 'handler-order')]: mule(PROFILE(`${H_NF}\n${H_CONN}\n${H_ANY}`), req('Customers', 8082)) },
    steps: [
      { title: 'An unknown customer answers 404', check: (c) => deployedOr(c, () => { const r = get(c, '/customers/C-9/profile'); return { ok: r.status === 404, msg: `Got ${r.status} ${show(r.body)}. Which handler matched first?` } }) },
      { title: 'A down system answers 503', check: (c) => deployedOr(c, () => { sys(c, 'customers-api').up = false; const r = get(c, '/customers/C-1001/profile'); return { ok: r.status === 503, msg: `Got ${r.status} ${show(r.body)}.` } }) },
      { title: 'Any other failure (a slow system) is still 500', check: (c) => deployedOr(c, () => { sys(c, 'customers-api').up = true; sys(c, 'customers-api').slow = true; const r = get(c, '/customers/C-1001/profile'); const b = json(r.body); return { ok: r.status === 500 && b?.error === 'Something went wrong', msg: `Got ${r.status} ${show(r.body)}. A timeout should still reach the ANY handler.` } }) },
    ],
  },
  {
    id: 'customer-360', title: 'Customer 360 with scatter-gather', level: 'Intermediate', modules: [5, 8], ...L6, openFile: at(L6.root, 'customer-360'),
    summary: 'Call two systems in parallel and keep working when one of them fails.',
    goal: 'Return `{ customer, orderCount, warnings }`. If Orders is down, still answer 200 with a warning.',
    learn: ['`scatter-gather` runs its routes in parallel and gives you **one message per route**, keyed `0`, `1`, ... in route order.', 'One failing route fails the whole router with `MULE:COMPOSITE_ROUTING`, unless that route handles its own error.', 'Read a route result with `payload[0].payload`.'],
    hints: ['Put each request in its own `route`. Wrap the Orders request in a `try` with `on-error-continue` that sets the payload to `{ failed: true }`.', 'In an `ee:transform`, use `if (orders is Object) ... else ...` to tell the fallback from real data.', 'For the 503, handle `MULE:COMPOSITE_ROUTING` in the flow\'s error handler.'],
    trace: 'In the trace, each route runs on a copy of the event. Break Orders in the Systems tab and see which route fails.',
    solution: { [at(L6.root, 'customer-360')]: L6s.files[at(L6.root, 'customer-360')] },
    steps: [
      { title: 'With everything up: customer name, order count, no warnings', check: (c) => deployedOr(c, () => { const r = get(c, '/customers/C-1001/360'); const b = json(r.body); return { ok: r.status === 200 && same(b, { customer: 'Ada Lovelace', orderCount: 2, warnings: [] }), msg: `Got ${r.status} ${show(r.body)}.` } }) },
      { title: 'With Orders down: still 200, orderCount 0 and a warning', check: (c) => deployedOr(c, () => { sys(c, 'orders-api').up = false; const r = get(c, '/customers/C-1001/360'); const b = json(r.body); return { ok: r.status === 200 && same(b, { customer: 'Ada Lovelace', orderCount: 0, warnings: ['orders unavailable'] }), msg: `Got ${r.status} ${show(r.body)}. One failing route must not fail the whole request.` } }) },
      { title: 'With Customers down: answer 503', check: (c) => deployedOr(c, () => { sys(c, 'orders-api').up = true; sys(c, 'customers-api').up = false; const r = get(c, '/customers/C-1001/360'); const b = json(r.body); return { ok: r.status === 503 && b?.error === 'Customers system unavailable', msg: `Got ${r.status} ${show(r.body)}.` } }) },
    ],
  },
  {
    id: 'order-intake', title: 'Idempotent order intake with Object Store', level: 'Intermediate', modules: [7, 11], ...L7, openFile: at(L7.root, 'order-intake'),
    summary: 'A client retries the same request. It must not create two orders.',
    goal: 'Use the `Idempotency-Key` header and the Object Store so a repeated key returns the first order.',
    learn: ['Networks fail, so clients retry. An **idempotent** receiver gives the same result for the same key.', '`os:retrieve` raises `OS:KEY_NOT_FOUND` when the key is new, which is your signal to do the work and `os:store` the result.', 'The Systems tab shows how many calls the Orders system received.'],
    hints: ['Store the key in a variable first: `attributes.headers.\'idempotency-key\'`.', 'Try `os:retrieve`. In an `on-error-continue` for `OS:KEY_NOT_FOUND`, call the Orders API and then `os:store`.', 'If the key exists, `os:retrieve` puts the stored order in the payload and you are done.'],
    trace: 'Send the same key twice. The second trace never reaches `http:request`.',
    solution: { [at(L7.root, 'order-intake')]: mule(INTAKE(true), req('Orders', 8083)) },
    steps: [
      { title: 'A first request creates the order', check: (c) => deployedOr(c, () => { const r = post(c, '/orders', { customerId: 'C-1001', total: 10 }, { 'idempotency-key': 'k-1' }); const b = json(r.body); return { ok: r.status === 200 && b?.id === 'O-4' && sys(c, 'orders-api').calls === 1, msg: `Got ${r.status} ${show(r.body)}; the Orders system got ${sys(c, 'orders-api').calls} call(s). Expected order O-4 and 1 call.` } }) },
      { title: 'The same key again returns the same order and creates nothing', check: (c) => deployedOr(c, () => { const r = post(c, '/orders', { customerId: 'C-1001', total: 10 }, { 'idempotency-key': 'k-1' }); const b = json(r.body); return { ok: b?.id === 'O-4' && sys(c, 'orders-api').calls === 1, msg: `Got ${show(r.body)} and the Orders system received ${sys(c, 'orders-api').calls} call(s). The repeat must return O-4 without calling it again.` } }) },
      { title: 'A different key creates a new order', check: (c) => deployedOr(c, () => { const r = post(c, '/orders', { customerId: 'C-1001', total: 10 }, { 'idempotency-key': 'k-2' }); const b = json(r.body); return { ok: b?.id === 'O-5' && sys(c, 'orders-api').calls === 2, msg: `Got ${show(r.body)} and ${sys(c, 'orders-api').calls} call(s). Expected O-5 and 2 calls.` } }) },
    ],
  },
  {
    id: 'csv-importer', title: 'CSV importer: File connector and SFTP upload', level: 'Intermediate', modules: [6, 7], ...L8, openFile: at(L8.root, 'csv-importer'),
    summary: 'Upload a CSV with the FileZilla-style pane and watch Mule turn each row into an order.',
    goal: 'A CSV dropped in `/srv/mule/inbox` must create one order per row and be moved to `processed`.',
    learn: ['`file:listener` watches a directory and starts the flow for each new file.', 'The CSV payload is parsed for DataWeave as an array of objects, with every value a **string**: coerce numbers with `as Number`.', '`moveToDirectory` moves the file only after the flow succeeds.'],
    hints: ['Add `moveToDirectory="processed"` to the listener.', 'Transform: `payload map { customerId: $.customerId, total: $.total as Number }`, then `foreach` with one `http:request` POST /orders.', 'Upload `/home/dev/samples/orders.csv` to the server\'s `inbox` in the Transfer tab, then press Poll (or type `poll`).'],
    trace: 'Open the trace of a processed file: the `foreach` shows one item per row, each with its own http:request.',
    server: { '/srv/mule/.keep': '' }, serverDirs: ['/srv/mule/inbox', '/srv/mule/processed'],
    solution: { [at(L8.root, 'csv-importer')]: mule(IMPORT(true), FILE_CFG + req('Orders', 8083)) },
    steps: [
      { title: 'A CSV in the inbox is processed without errors', check: (c) => deployedOr(c, () => { c.server.write('/srv/mule/inbox/orders.csv', SAMPLE_CSV); const runs = c.rt.poll(); return { ok: runs.length === 1 && runs[0].ok, msg: runs.length ? `The flow failed: ${runs[0].error?.type} ${runs[0].error?.description}` : 'The listener did not pick up the file. Check the directory attribute.' } }) },
      { title: 'Every row became one order in the Orders system', check: (c) => deployedOr(c, () => ({ ok: sys(c, 'orders-api').calls === 3, msg: `The Orders system received ${sys(c, 'orders-api').calls} call(s). The file has 3 rows.` })) },
      { title: 'The file moved from inbox to processed', check: (c) => deployedOr(c, () => ({ ok: !c.server.exists('/srv/mule/inbox/orders.csv') && c.server.exists('/srv/mule/processed/orders.csv'), msg: 'The file must leave inbox and appear in processed. Use moveToDirectory on the listener.' })) },
    ],
  },
  {
    id: 'flaky-payments', title: 'Retry a flaky system with until-successful', level: 'Advanced', modules: [5, 8, 11], ...L9, openFile: at(L9.root, 'flaky-payments'),
    summary: 'The Payments system fails now and then. Make the API resilient, without hiding real outages.',
    goal: 'Retry up to 3 more times, and answer `503` if it never recovers.',
    learn: ['`until-successful` retries its processors until they succeed or `maxRetries` is used up.', 'When retries run out the error becomes `MULE:RETRY_EXHAUSTED`: handle that type to answer cleanly.', 'Retries must be safe: only retry operations that cannot do harm twice.'],
    hints: ['Wrap the `http:request` in `<until-successful maxRetries="3" millisBetweenRetries="1000">`.', 'Then add an error handler for `MULE:RETRY_EXHAUSTED` that sets `httpStatus` to 503.', 'In the Systems tab, make the next 2 calls fail (`systems fail payments-api 2`) and send a payment.'],
    trace: 'Each attempt is its own step. Two failures and a success show as three attempts.',
    solution: { [at(L9.root, 'flaky-payments')]: mule(PAY(true), req('Payments', 8085)) },
    steps: [
      { title: 'Two failures then success: the payment is approved', check: (c) => deployedOr(c, () => { sys(c, 'payments-api').failNext = 2; const r = post(c, '/pay', { amount: 10 }); const b = json(r.body); return { ok: r.status === 200 && b?.status === 'APPROVED', msg: `Got ${r.status} ${show(r.body)}. The first two calls fail, the third succeeds: retry.` } }) },
      { title: 'If Payments never recovers, answer 503 with a clear error', check: (c) => deployedOr(c, () => { sys(c, 'payments-api').failNext = 50; const r = post(c, '/pay', { amount: 10 }); const b = json(r.body); return { ok: r.status === 503 && typeof b?.error === 'string' && b.error.includes('Payments unavailable'), msg: `Got ${r.status} ${show(r.body)}. Handle MULE:RETRY_EXHAUSTED.` } }) },
    ],
  },
]

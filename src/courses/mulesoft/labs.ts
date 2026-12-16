// The guided labs of the Mule Lab. Each lab is a real Mule project (starter), a solution, and automated checks that drive the simulated runtime.
import { Vfs } from './engine/vfs'
import type { Runtime } from './engine/runtime'
import type { QueueDef } from './engine/mq'
import type { Apim, ApimDef } from './engine/apim'
import type { DbDef } from './engine/db'
import type { CloudDef } from './engine/cloudhub'

export interface CheckCtx { rt: Runtime; server: Vfs; project: Vfs; deployed: boolean }
export interface LabStep { title: string; check: (c: CheckCtx) => { ok: boolean; msg: string } }
export interface Lab {
  id: string; title: string; level: 'Beginner' | 'Intermediate' | 'Advanced'; modules: number[]
  summary: string; goal: string; learn: string[]; hints: string[]; trace: string
  root: string; openFile: string
  files: Record<string, string>; solution: Record<string, string>
  server?: Record<string, string>; serverDirs?: string[]
  /** Anypoint MQ queues that exist in the lab's broker (a real broker has them created in the MQ console). */
  queues?: QueueDef[]
  /** What exists in API Manager at the start: API instances, SLA tiers, client apps and contracts. */
  apim?: ApimDef
  /** What the learner does in the API Manager tab to solve the lab, applied by Show solution and by the verifier. */
  solveApim?: (apim: Apim) => void
  /** The tables that exist in the lab's database at the start (and again after Reset data and for every lab check). */
  db?: DbDef
  /** The Anypoint Platform organization behind anypoint-cli-v4: environments, deployment targets, Exchange assets and the apps that already run. */
  cloud?: CloudDef
  /** The commands that solve a lab whose work is done with anypoint-cli-v4. `run` types one command line into the terminal and returns what it printed. */
  solveCli?: (run: (line: string) => string) => void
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

// ================================================================= 10-12. Anypoint MQ
const MQ_NS = 'xmlns:anypoint-mq="http://www.mulesoft.org/schema/mule/anypoint-mq"'
const MQ_CFG = '  <anypoint-mq:config name="MQ_Config">\n    <anypoint-mq:connection url="https://mq-us-east-1.anypoint.mulesoft.com/api/v1" clientId="lab-client-id" clientSecret="lab-client-secret"/>\n  </anypoint-mq:config>\n'
const muleMq = (body: string, configs = '') => mule(body, MQ_CFG + configs).replace('xmlns:file=', `${MQ_NS} xmlns:file=`)
const PUBLISH_FLOW = (queue: string) => `
  <flow name="intake-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="POST"/>
    <anypoint-mq:publish config-ref="MQ_Config" destination="${queue}" messageId="#[attributes.headers.'x-message-id']"/>
    <set-payload value="#[{ status: 'queued', messageId: attributes.messageId }]"/>
  </flow>`
const created = (c: CheckCtx) => (((sys(c, 'orders-api').state.orders as unknown[] | undefined)?.length ?? 3) - 3)
const mq = (c: CheckCtx, name: string) => c.rt.broker.count(name)
const hasStep = (c: CheckCtx, kind: string, startsWith?: string) => c.rt.mqLog.some((r) => r.steps.some((s) => s.kind === kind && (!startsWith || s.label.startsWith(startsWith))))

// ---- 10. reliable intake with manual ack
const RELIABLE = (solved: boolean) => `${PUBLISH_FLOW('orders')}
  <flow name="orders-worker">
${solved ? `    <anypoint-mq:subscriber config-ref="MQ_Config" destination="orders" acknowledgementMode="MANUAL"/>
    <!-- attributes change after every operation, so keep the ackToken in a variable -->
    <set-variable variableName="ackToken" value="#[attributes.ackToken]"/>
    <http:request config-ref="Orders" method="POST" path="/orders"/>
    <anypoint-mq:ack config-ref="MQ_Config" ackToken="#[vars.ackToken]"/>
    <error-handler>
      <on-error-continue type="ANY">
        <anypoint-mq:nack config-ref="MQ_Config" ackToken="#[vars.ackToken]"/>
      </on-error-continue>
    </error-handler>` : `    <!-- TODO: IMMEDIATE acknowledges the message before your flow runs, so a failure loses the order.
         Use MANUAL: ack only after the Orders system accepted the order, and nack when something fails. -->
    <anypoint-mq:subscriber config-ref="MQ_Config" destination="orders" acknowledgementMode="IMMEDIATE"/>
    <http:request config-ref="Orders" method="POST" path="/orders"/>`}
  </flow>`
const L10 = project('reliable-intake', muleMq(RELIABLE(false), req('Orders', 8083)))
const L10s = project('reliable-intake', muleMq(RELIABLE(true), req('Orders', 8083)))

// ---- 11. poison message
const POISON = (solved: boolean) => `${PUBLISH_FLOW('incoming-orders')}
  <flow name="orders-worker">
    <anypoint-mq:subscriber config-ref="MQ_Config" destination="incoming-orders" acknowledgementMode="AUTO"/>
${solved ? `    <http:request config-ref="Orders" method="POST" path="/orders"/>
    <error-handler>
      <on-error-propagate type="ANY">
        <logger level="ERROR" message="#['Order failed: ' ++ error.description]"/>
      </on-error-propagate>
    </error-handler>` : `    <!-- TODO: an order without customerId can never succeed. Today the error is swallowed, so AUTO acknowledges the
         message and it vanishes. Let the failure reach the subscriber so the broker retries and finally moves it to the dead-letter queue. -->
    <try>
      <http:request config-ref="Orders" method="POST" path="/orders"/>
      <error-handler>
        <on-error-continue type="ANY">
          <logger level="WARN" message="#['Ignoring failure: ' ++ error.description]"/>
        </on-error-continue>
      </error-handler>
    </try>`}
  </flow>`
const L11 = project('poison-message', muleMq(POISON(false), req('Orders', 8083)))
const L11s = project('poison-message', muleMq(POISON(true), req('Orders', 8083)))

// ---- 12. idempotent consumer
const IDEM = (solved: boolean) => `${PUBLISH_FLOW('orders')}
  <flow name="orders-worker">
    <anypoint-mq:subscriber config-ref="MQ_Config" destination="orders" acknowledgementMode="AUTO"/>
${solved ? `    <set-variable variableName="msgId" value="#[attributes.messageId]"/>
    <os:contains key="#[vars.msgId]" target="alreadyDone"/>
    <choice>
      <when expression="#[!vars.alreadyDone]">
        <http:request config-ref="Orders" method="POST" path="/orders"/>
        <os:store key="#[vars.msgId]"/>
      </when>
    </choice>` : `    <!-- TODO: a standard queue delivers at least once. If the Payments call below fails, the message comes back and the
         order would be created again. Remember each messageId in the Object Store and skip the work you already did. -->
    <http:request config-ref="Orders" method="POST" path="/orders"/>`}
    <set-payload value="#[{ amount: payload.total }]"/>
    <http:request config-ref="Payments" method="POST" path="/payments"/>
  </flow>`
const L12 = project('idempotent-consumer', muleMq(IDEM(false), req('Orders', 8083) + req('Payments', 8085)))
const L12s = project('idempotent-consumer', muleMq(IDEM(true), req('Orders', 8083) + req('Payments', 8085)))

// ================================================================= 13-15. API Manager policies (Module 9)
const AG_NS = 'xmlns:api-gateway="http://www.mulesoft.org/schema/mule/api-gateway"'
const ORDERS_FLOW = `
  <flow name="orders-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="GET"/>
    <set-payload value="#[{ orders: [{ id: 'O-1', total: 10 }, { id: 'O-2', total: 25 }] }]"/>
  </flow>`
const muleApi = (apiId: string) => mule(ORDERS_FLOW, `  <api-gateway:autodiscovery apiId="${apiId}" flowRef="orders-flow"/>\n`).replace('xmlns:file=', `${AG_NS} xmlns:file=`)
const gh = (c: CheckCtx, path: string, headers: Record<string, string> = {}) => c.rt.request({ method: 'GET', path, headers })
const credsOf = (a: { clientId: string; clientSecret: string }) => ({ client_id: a.clientId, client_secret: a.clientSecret })
const L13 = project('protect-api', muleApi('5001'))
const L14 = project('wrong-api-id', muleApi('5002'))
const L14s = project('wrong-api-id', muleApi('5001'))
const L15 = project('rate-limit-tiers', muleApi('5001'))
const MOBILE = { name: 'Mobile app', clientId: 'mobile-app-id', clientSecret: 'mobile-secret' }
const PARTNER = { name: 'Partner portal', clientId: 'partner-app-id', clientSecret: 'partner-secret' }

// ================================================================= the labs
// ================================================================= 16-17. Database connector
const DB_NS = 'xmlns:db="http://www.mulesoft.org/schema/mule/db"'
const DB_CFG = '  <db:config name="Database_Config">\n    <db:my-sql-connection host="localhost" port="3306" user="root" password="root" database="dev"/>\n  </db:config>\n'
const muleDb = (body: string) => mule(body, DB_CFG).replace('xmlns:file=', `${DB_NS} xmlns:file=`)
const dbRows = (c: CheckCtx, table: string) => c.rt.db.tables[table]?.rows ?? []
const ATTACK = "x' OR '1'='1"

// ---- 16. SQL injection: input parameters instead of concatenation
const SQLI = (solved: boolean) => `
  <flow name="find-customer-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/customers" allowedMethods="GET"/>
${solved ? `    <!-- the SQL text is fixed; the value travels separately as an input parameter -->
    <db:select config-ref="Database_Config">
      <db:sql>SELECT id, name, city FROM customers WHERE name = :name</db:sql>
      <db:input-parameters>#[{ name: attributes.queryParams.name }]</db:input-parameters>
    </db:select>` : `    <!-- TODO: the caller's name is pasted into the SQL text, so the caller can change the query.
         Write the SQL with a :name parameter and pass the value in <db:input-parameters>. -->
    <db:select config-ref="Database_Config">
      <db:sql>#["SELECT id, name, city FROM customers WHERE name = '$(attributes.queryParams.name)'"]</db:sql>
    </db:select>`}
  </flow>`
const L16 = project('sql-injection', muleDb(SQLI(false)))
const CUSTOMERS_DB = { customers: { columns: ['id', 'name', 'city'], pk: 'id', rows: [{ id: 1, name: 'Asha', city: 'Pune' }, { id: 2, name: 'Ben', city: 'Delhi' }, { id: 3, name: 'Chen', city: 'Pune' }, { id: 4, name: "O'Brien", city: 'Cork' }] } }

// ---- 17. an insert that is safe to repeat
const IDEMP_INSERT = (solved: boolean) => `
  <flow name="create-customer-flow">
    <http:listener config-ref="HTTP_Listener_config" path="/customers" allowedMethods="POST"/>
    <!-- an operation replaces the payload, so keep the request body in a variable first -->
    <set-variable variableName="customer" value="#[payload]"/>
${solved ? `    <db:select config-ref="Database_Config" target="existing">
      <db:sql>SELECT id FROM customers WHERE id = :id</db:sql>
      <db:input-parameters>#[{ id: vars.customer.id }]</db:input-parameters>
    </db:select>
    <choice>
      <when expression="#[sizeOf(vars.existing) > 0]">
        <set-payload value="#[{ status: 'already-exists', id: vars.customer.id }]"/>
      </when>
      <otherwise>
        <db:insert config-ref="Database_Config">
          <db:sql>INSERT INTO customers (id, name) VALUES (:id, :name)</db:sql>
          <db:input-parameters>#[{ id: vars.customer.id, name: vars.customer.name }]</db:input-parameters>
        </db:insert>
        <set-payload value="#[{ status: 'created', id: vars.customer.id }]"/>
      </otherwise>
    </choice>` : `    <!-- TODO: a client that retries after a timeout sends the same customer twice, and the second insert fails.
         Answer already-exists instead, never overwrite the stored customer, and still fail when the database itself is down. -->
    <db:insert config-ref="Database_Config">
      <db:sql>INSERT INTO customers (id, name) VALUES (:id, :name)</db:sql>
      <db:input-parameters>#[{ id: vars.customer.id, name: vars.customer.name }]</db:input-parameters>
    </db:insert>
    <set-payload value="#[{ status: 'created', id: vars.customer.id }]"/>`}
  </flow>`
const L17 = project('idempotent-insert', muleDb(IDEMP_INSERT(false)))

// ================================================================= 18. Batch: a CSV import with a rejects file
const BATCH_NS = 'xmlns:batch="http://www.mulesoft.org/schema/mule/batch"' // the namespace shown in a third-party article; the docs pages read do not show the declaration
const muleBatch = (body: string, configs: string) => mule(body, configs).replace('xmlns:file=', `${BATCH_NS} xmlns:file=`)
const BAD_CSV = 'customerId,total\nC-1001,10\nC-1002,20.5\nC-1003,abc\nC-1004,7\nC-1005,\n'
const BATCH_IMPORT = (solved: boolean) => `
  <flow name="csv-batch-flow">
    <file:listener config-ref="File_config" directory="inbox" moveToDirectory="processed"/>
    <logger level="INFO" message="#['New file: ' ++ attributes.fileName]"/>
${solved ? `    <!-- a fresh rejects file with a header line for every import -->
    <file:write config-ref="File_config" path="rejects/rejects.csv" mode="OVERWRITE">
      <file:content>#['customerId,total,error\\n']</file:content>
    </file:write>
    <batch:job jobName="csvOrdersJob" maxFailedRecords="-1">
      <batch:process-records>
        <batch:step name="createOrder">
          <ee:transform>
            <ee:message>
              <ee:set-payload><![CDATA[%dw 2.0
output application/json
---
{ customerId: payload.customerId, total: payload.total as Number }]]></ee:set-payload>
            </ee:message>
          </ee:transform>
          <http:request config-ref="Orders" method="POST" path="/orders"/>
        </batch:step>
        <batch:step name="writeReject" acceptPolicy="ONLY_FAILURES">
          <file:write config-ref="File_config" path="rejects/rejects.csv" mode="APPEND">
            <file:content>#[payload.customerId ++ ',' ++ payload.total ++ ',"' ++ Batch::getLastError().description ++ '"\\n']</file:content>
          </file:write>
        </batch:step>
      </batch:process-records>
      <batch:on-complete>
        <logger level="INFO" message="#['Imported ' ++ (payload.successfulRecords as String) ++ ', rejected ' ++ (payload.failedRecords as String)]"/>
      </batch:on-complete>
    </batch:job>` : `    <!-- TODO: one bad row makes this whole file fail, so none of the good rows are imported.
         Use a batch job so that every row is handled on its own:
         1. a batch:step that converts the row (total as Number) and POSTs it to the Orders system
         2. a second step with acceptPolicy="ONLY_FAILURES" that appends the failed row and its error to rejects/rejects.csv
         3. a batch:on-complete that logs "Imported N, rejected M" from the report
         Remember maxFailedRecords: the default stops the job at the first failed record. -->
    <ee:transform>
      <ee:message>
        <ee:set-payload><![CDATA[%dw 2.0
output application/json
---
payload map { customerId: $.customerId, total: $.total as Number }]]></ee:set-payload>
      </ee:message>
    </ee:transform>
    <foreach>
      <http:request config-ref="Orders" method="POST" path="/orders"/>
    </foreach>`}
  </flow>`
const L18 = project('csv-batch', muleBatch(BATCH_IMPORT(false), FILE_CFG + req('Orders', 8083)))

// ================================================================= 19. APIkit: the contract guards the door
const APIKIT_NS = 'xmlns:apikit="http://www.mulesoft.org/schema/mule/mule-apikit"' // checked: APIkit for REST module reference, "Namespace and Schema"
const muleApikit = (body: string) => mule(body).replace('xmlns:file=', `${APIKIT_NS} xmlns:file=`)
const ORDERS_RAML = `#%RAML 1.0
title: Orders API
version: v1
mediaType: application/json

/orders:
  get:
    description: The orders of one status.
    queryParameters:
      status:
        required: true
        type: string
        description: open or closed
  post:
    description: Create an order.
    body:
      application/json:

/refunds:
  get:
    description: Promised by the contract, not built yet.
`
const apikitHandler = (type: string, status: number, message: string) => `
      <on-error-propagate type="APIKIT:${type}">
        <ee:transform>
          <ee:message>
            <ee:set-payload><![CDATA[%dw 2.0
output application/json
---
{message: "${message}"}]]></ee:set-payload>
          </ee:message>
          <ee:variables>
            <ee:set-variable variableName="httpStatus">${status}</ee:set-variable>
          </ee:variables>
        </ee:transform>
      </on-error-propagate>`
const APIKIT_APP = (solved: boolean) => `
  <apikit:config name="orders-config" api="orders.raml" outboundHeadersMapName="outboundHeaders" httpStatusVarName="httpStatus"/>
  <flow name="orders-main">
    <http:listener config-ref="HTTP_Listener_config" path="/api/*">
      <http:response statusCode="#[vars.httpStatus default 200]">
        <http:headers>#[vars.outboundHeaders default {}]</http:headers>
      </http:response>
      <http:error-response statusCode="#[vars.httpStatus default 500]">
        <http:body>#[payload]</http:body>
        <http:headers>#[vars.outboundHeaders default {}]</http:headers>
      </http:error-response>
    </http:listener>
    <apikit:router config-ref="orders-config"/>${solved ? `
    <error-handler>${apikitHandler('BAD_REQUEST', 400, 'Bad request')}${apikitHandler('NOT_FOUND', 404, 'Resource not found')}${apikitHandler('METHOD_NOT_ALLOWED', 405, 'Method not allowed')}${apikitHandler('NOT_ACCEPTABLE', 406, 'Not acceptable')}${apikitHandler('UNSUPPORTED_MEDIA_TYPE', 415, 'Unsupported media type')}${apikitHandler('NOT_IMPLEMENTED', 501, 'Not Implemented')}
    </error-handler>` : ''}
  </flow>
  <flow name="get:\\orders:${solved ? 'orders-config' : 'orders-api-config'}">
    <set-payload value="#[[{ id: 'O-1', status: 'open' }, { id: 'O-2', status: 'closed' }, { id: 'O-3', status: 'open' }] filter ((o) -> o.status == attributes.queryParams.status)]"/>
  </flow>
  <flow name="post:\\orders:${solved ? 'orders-config' : 'orders-api-config'}">
    <set-payload value="#[{ created: payload.item }]"/>
  </flow>`
const L19 = project('orders-api', muleApikit(APIKIT_APP(false)), { [`${HOME}/orders-api/src/main/resources/api/orders.raml`]: ORDERS_RAML })
const apikitMsg = (r: { status: number; body: string }, want: number, type: string) => `Got ${r.status} ${show(r.body)}. Expected ${want} and a JSON body with a message.${r.status === 500 ? ` A 500 means nothing turned the router's APIKIT:${type} error into a status: add an on-error-propagate for it in the error handler of orders-main.` : ''}`

// ================================================================= 20. Ship a new version with the Anypoint CLI (CloudHub 2.0)
const CLOUD_PROPS = `# Properties of orders-sync in Sandbox, one "name: value" per line (the format --propertiesFile reads)
db.host: db.sandbox.internal
db.password: sandbox-secret
sync.batchSize: 500
`
const CLOUD_CREDS = `Connected App of the delivery pipeline (made-up values for this lab)
client_id:     ci-orders-pipeline
client_secret: s3cr3t-ci-value
`
const CLOUD: import('./engine/cloudhub').CloudDef = {
  credentials: { clientId: 'ci-orders-pipeline', clientSecret: 's3cr3t-ci-value' },
  environments: ['Sandbox', 'Production'],
  targets: [{ id: 'cloudhub-us-east-2', runtimeVersions: ['4.6.0', '4.9.0'] }],
  assets: [{ artifactId: 'orders-sync', versions: [
    { version: '1.0.0', requires: ['db.host', 'db.password'] }, { version: '1.1.0', requires: ['db.host', 'db.password'] },
    { version: '1.2.0', requires: ['db.host', 'db.password', 'sync.batchSize'] }] }],
  apps: [
    { name: 'orders-sync', env: 'Sandbox', target: 'cloudhub-us-east-2', runtimeVersion: '4.6.0', artifactId: 'orders-sync', assetVersion: '1.1.0', replicas: 1, updateStrategy: 'recreate', properties: { 'db.host': 'db.sandbox.internal', 'db.password': 'sandbox-secret' } },
    { name: 'orders-sync', env: 'Production', target: 'cloudhub-us-east-2', runtimeVersion: '4.6.0', artifactId: 'orders-sync', assetVersion: '1.0.0', replicas: 2, updateStrategy: 'rolling', properties: { 'db.host': 'db.prod.internal', 'db.password': 'prod-secret' } },
  ],
}
const L20 = project('cloud-orders', mule('<flow name="health"><http:listener config-ref="HTTP_Listener_config" path="/health"/><set-payload value="ok"/></flow>'), {
  [`${HOME}/cloud-orders/src/main/resources/sandbox.properties`]: CLOUD_PROPS, [`${HOME}/cloud-orders/ci-credentials.txt`]: CLOUD_CREDS, [`${HOME}/cloud-orders/logs/.gitkeep`]: '',
})
const sandboxApp = (c: CheckCtx) => c.rt.cloud.get('orders-sync', 'Sandbox')
const prodApp = (c: CheckCtx) => c.rt.cloud.get('orders-sync', 'Production')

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
  {
    id: 'reliable-intake', title: 'Reliable intake with manual acknowledgement', level: 'Intermediate', modules: [7, 11], ...L10, openFile: at(L10.root, 'reliable-intake'),
    summary: 'Orders arrive through Anypoint MQ. If the Orders system hiccups, no order may be lost.',
    goal: 'Switch the subscriber to `MANUAL`: `ack` only after the order was created, and `nack` when anything fails.',
    learn: ['A delivered message is **in flight**: nobody else sees it until you **ack** it (it is deleted) or **nack** it (it returns to the queue).', '`IMMEDIATE` acknowledges before your flow runs, so a failure loses the message. `AUTO` acks only if the flow succeeds. `MANUAL` lets you decide with `anypoint-mq:ack` and `anypoint-mq:nack` and the `ackToken`.', 'Only `MANUAL` exposes `attributes.ackToken`. Attributes are replaced by the next operation, so copy the token into a variable first.', 'A queue can have a **dead-letter queue**: after the maximum number of deliveries a message moves there instead of being retried forever.'],
    hints: ['Change `acknowledgementMode` to `MANUAL` and save `attributes.ackToken` in a variable at the top of the flow.', 'After `http:request`, add `<anypoint-mq:ack config-ref="MQ_Config" ackToken="#[vars.ackToken]"/>`.', 'Add an `error-handler` with `on-error-continue type="ANY"` that runs `anypoint-mq:nack` with the same token.', 'Open the Queues tab, publish a message while Orders is down (Systems tab), and watch where it goes.'],
    trace: 'Each delivery is a run in the Queues tab. Open one: your `anypoint-mq:ack` or `anypoint-mq:nack` is a step in the trace.',
    solution: { [at(L10.root, 'reliable-intake')]: muleMq(RELIABLE(true), req('Orders', 8083)) },
    queues: [{ name: 'orders', dlq: 'orders-dlq', maxDeliveries: 5 }, { name: 'orders-dlq' }],
    steps: [
      { title: 'An order is created once and the message is acknowledged by your flow', check: (c) => deployedOr(c, () => { const n = created(c); post(c, '/orders', { customerId: 'C-1001', total: 10 }); const ok = created(c) - n === 1 && mq(c, 'orders').ready + mq(c, 'orders').inflight === 0 && hasStep(c, 'anypoint-mq:ack', 'anypoint-mq:ack'); return { ok, msg: `Orders created: ${created(c) - n} (expected 1). Messages left in the queue: ${mq(c, 'orders').ready + mq(c, 'orders').inflight}. Your own anypoint-mq:ack in the trace: ${hasStep(c, 'anypoint-mq:ack', 'anypoint-mq:ack') ? 'yes' : 'no (an IMMEDIATE or AUTO ack does not count)'}.` } }) },
      { title: 'If Orders fails once, the order is still created exactly once', check: (c) => deployedOr(c, () => { const n = created(c); sys(c, 'orders-api').failNext = 1; post(c, '/orders', { customerId: 'C-1002', total: 20 }); return { ok: created(c) - n === 1, msg: `Orders created: ${created(c) - n}. The first attempt failed, so the message must come back and succeed on the next delivery. Expected exactly 1.` } }) },
      { title: 'If Orders stays down, the message ends in the dead-letter queue, not in the bin', check: (c) => deployedOr(c, () => { const n = created(c), d = mq(c, 'orders-dlq').ready; sys(c, 'orders-api').up = false; post(c, '/orders', { customerId: 'C-1003', total: 30 }); sys(c, 'orders-api').up = true; return { ok: created(c) === n && mq(c, 'orders-dlq').ready - d === 1, msg: `Dead-letter queue gained ${mq(c, 'orders-dlq').ready - d} message(s); expected 1 after 5 failed deliveries. A lost message is the worst outcome.` } }) },
    ],
  },
  {
    id: 'poison-message', title: 'A poison message must end in the dead-letter queue', level: 'Intermediate', modules: [7, 11], ...L11, openFile: at(L11.root, 'poison-message'),
    summary: 'One bad order keeps failing. Today it disappears silently, and nobody can inspect or replay it.',
    goal: 'Let the failure reach the subscriber so the bad order is retried 3 times and then lands in the dead-letter queue, while good orders still flow.',
    learn: ['In `AUTO` mode the broker decides from the outcome of your flow: success = ack, error = nack.', 'An error handler that **swallows** the error (`on-error-continue`) makes the flow succeed, so the message is acknowledged and lost.', '`on-error-propagate` can log and still rethrow, so the nack happens.', 'The queue counts deliveries (`attributes.deliveryCount`). After the maximum, the broker moves the message to its dead-letter queue for a human to inspect.'],
    hints: ['Replace the `try` with a plain `http:request` followed by an `error-handler`.', 'Use `on-error-propagate type="ANY"` and keep the logger: it logs the failure and rethrows.', 'Publish `{"total": 5}` (no customerId) from the Queues tab and open each delivery in the history.'],
    trace: 'A failed delivery ends with a step `AUTO nack`. The third one reports the move to the dead-letter queue.',
    solution: { [at(L11.root, 'poison-message')]: muleMq(POISON(true), req('Orders', 8083)) },
    queues: [{ name: 'incoming-orders', dlq: 'incoming-orders-dlq', maxDeliveries: 3 }, { name: 'incoming-orders-dlq' }],
    steps: [
      { title: 'A good order is created once', check: (c) => deployedOr(c, () => { const n = created(c); post(c, '/orders', { customerId: 'C-1001', total: 10 }); return { ok: created(c) - n === 1 && mq(c, 'incoming-orders').ready + mq(c, 'incoming-orders').inflight === 0, msg: `Orders created: ${created(c) - n}, expected 1, and the queue must be empty afterwards.` } }) },
      { title: 'An order without customerId is delivered 3 times and ends in the dead-letter queue', check: (c) => deployedOr(c, () => { const d = mq(c, 'incoming-orders-dlq').ready, runs = c.rt.mqLog.length; post(c, '/orders', { total: 5 }); const tries = c.rt.mqLog.length - runs; return { ok: mq(c, 'incoming-orders-dlq').ready - d === 1 && tries === 3, msg: `The bad order was delivered ${tries} time(s) and the dead-letter queue gained ${mq(c, 'incoming-orders-dlq').ready - d}. Expected 3 deliveries and 1 message in the dead-letter queue.` } }) },
      { title: 'The trace shows the nack of a failed delivery', check: (c) => deployedOr(c, () => ({ ok: hasStep(c, 'anypoint-mq:nack'), msg: 'No failed delivery was negatively acknowledged. If your handler swallows the error, the flow succeeds and AUTO sends an ack.' })) },
      { title: 'A bad order does not block the good ones behind it', check: (c) => deployedOr(c, () => { const n = created(c), d = mq(c, 'incoming-orders-dlq').ready; post(c, '/orders', { total: 6 }); post(c, '/orders', { customerId: 'C-1002', total: 7 }); return { ok: created(c) - n === 1 && mq(c, 'incoming-orders-dlq').ready - d === 1, msg: `Orders created: ${created(c) - n} (expected 1); dead-letter queue gained ${mq(c, 'incoming-orders-dlq').ready - d} (expected 1).` } }) },
    ],
  },
  {
    id: 'idempotent-consumer', title: 'An idempotent consumer: at least once is not exactly once', level: 'Advanced', modules: [7, 11], ...L12, openFile: at(L12.root, 'idempotent-consumer'),
    summary: 'The queue delivers a message again after a failure, and a publisher may send the same message twice. The order must still be created once.',
    goal: 'Remember each `messageId` in the Object Store and skip the Orders call when you have already done it.',
    learn: ['Standard queues guarantee **at least once**, never exactly once. Your consumer must cope with duplicates.', 'The fix is an **idempotent consumer**: a key that identifies the message (`attributes.messageId`) and a record of what is already done.', 'Do the idempotency check **before** the side effect, and store the key right after it. Anything after the side effect can fail and cause a redelivery.', 'Retries and duplicates are normal operation, so test them on purpose: make Payments fail once and publish the same message id twice.'],
    hints: ['Copy `attributes.messageId` into a variable first: attributes change after the next operation.', '`os:contains key="#[vars.msgId]" target="alreadyDone"` tells you whether this message was handled.', 'Inside a `choice`, call Orders only when `!vars.alreadyDone`, then `os:store key="#[vars.msgId]"` (it stores the created order).', 'To make Payments fail once, use the Systems tab (Fail next 2 calls) before you publish.'],
    trace: 'The second delivery of the same message skips `http:request` to Orders: the `choice` does not run its `when`.',
    solution: { [at(L12.root, 'idempotent-consumer')]: muleMq(IDEM(true), req('Orders', 8083) + req('Payments', 8085)) },
    queues: [{ name: 'orders', dlq: 'orders-dlq', maxDeliveries: 5 }, { name: 'orders-dlq' }],
    steps: [
      { title: 'A normal message creates one order and one payment', check: (c) => deployedOr(c, () => { const n = created(c), p = (sys(c, 'payments-api').state.n as number) ?? 0; post(c, '/orders', { customerId: 'C-1001', total: 10 }, { 'x-message-id': 'm-1' }); const np = ((sys(c, 'payments-api').state.n as number) ?? 0) - p; return { ok: created(c) - n === 1 && np === 1, msg: `Orders created: ${created(c) - n}, payments: ${np}. Expected 1 and 1.` } }) },
      { title: 'If Payments fails once, the redelivery does not create a second order', check: (c) => deployedOr(c, () => { const n = created(c), p = (sys(c, 'payments-api').state.n as number) ?? 0; sys(c, 'payments-api').failNext = 1; post(c, '/orders', { customerId: 'C-1002', total: 20 }, { 'x-message-id': 'm-2' }); const np = ((sys(c, 'payments-api').state.n as number) ?? 0) - p; return { ok: created(c) - n === 1 && np === 1, msg: `Orders created: ${created(c) - n}, payments: ${np}. The redelivery must skip the Orders call, so expected 1 and 1.` } }) },
      { title: 'The same message id published twice creates one order', check: (c) => deployedOr(c, () => { const n = created(c); post(c, '/orders', { customerId: 'C-1003', total: 30 }, { 'x-message-id': 'm-3' }); post(c, '/orders', { customerId: 'C-1003', total: 30 }, { 'x-message-id': 'm-3' }); return { ok: created(c) - n === 1, msg: `Orders created: ${created(c) - n}. The duplicate has the same messageId, so only 1 is correct.` } }) },
    ],
  },
  {
    id: 'protect-api', title: 'Protect an API without touching the flow', level: 'Beginner', modules: [9], ...L13, openFile: at(L13.root, 'protect-api'),
    summary: 'The orders API is open to the world. You will lock it down from API Manager and leave the flow exactly as it is.',
    goal: 'Apply **Client ID Enforcement** to `orders-api`, register a client application and give it access. `GET /orders` must answer 401 without credentials and 200 with them.',
    learn: ['**API Autodiscovery** (`api-gateway:autodiscovery` with the `apiId` and a `flowRef`) pairs your running application with an API instance in API Manager. The flow must start with an HTTP listener.', 'Policies live in API Manager and run **in front of** your flow. The flow has no idea they exist, so you protect an API without a code change or a redeploy.', '**Client ID Enforcement** reads the `client_id` and `client_secret` headers. A client application needs an approved **contract** with the API, otherwise the answer is 401.', 'In the Request tab, "Add to the headers" fills in the credentials of a registered application for you.'],
    hints: ['Open the API Manager tab. The API ID there must match the `apiId` in the XML. It is the same here (5001).', 'Apply a policy: Client ID Enforcement. Then, under Client applications, register one and press Request access.', 'Send `GET /orders` from the Request tab twice: once without headers, once with the credentials added through the helper.'],
    trace: 'A rejected request stops at a step called `API Manager policy ... rejected`: your flow never runs.',
    solution: { [at(L13.root, 'protect-api')]: muleApi('5001') },
    apim: { apis: [{ id: '5001', name: 'orders-api' }] },
    solveApim: (a) => { a.addPolicy('5001', 'client-id-enforcement'); const app = a.registerApp('Mobile app'); a.requestAccess(app.clientId, '5001') },
    steps: [
      { title: 'The application is paired with the API instance', check: (c) => deployedOr(c, () => ({ ok: c.rt.pairedApi === '5001', msg: 'The application is not paired with an API instance. Check the apiId of api-gateway:autodiscovery.' })) },
      { title: 'A request without credentials is rejected with 401', check: (c) => deployedOr(c, () => { const r = gh(c, '/orders'); return { ok: r.status === 401, msg: `GET /orders without credentials answered ${r.status}. Apply the Client ID Enforcement policy to orders-api in the API Manager tab.` } }) },
      { title: 'A registered application with a contract gets 200', check: (c) => deployedOr(c, () => { const a = c.rt.apim, app = a.apps.find((x) => a.contracts.some((k) => k.clientId === x.clientId && k.apiId === '5001')); if (!app) return { ok: false, msg: 'No client application has a contract with orders-api yet. Register one and press Request access.' }; const r = gh(c, '/orders', credsOf(app)); return { ok: r.status === 200, msg: `With the credentials of ${app.name} the answer was ${r.status}, expected 200.` } }) },
      { title: 'The flow itself was not changed', check: (c) => ({ ok: c.project.read(at(L13.root, 'protect-api')) === muleApi('5001'), msg: 'The point of this lab: policies run in API Manager, so the XML must stay as it was.' }) },
    ],
  },
  {
    id: 'wrong-api-id', title: 'Why is nothing enforced? Find the wrong apiId', level: 'Intermediate', modules: [9], ...L14, openFile: at(L14.root, 'wrong-api-id'),
    summary: 'Client ID Enforcement is applied in API Manager, yet anybody can call the API. The application starts without a single error.',
    goal: 'Find out why the policy does not apply, fix it in the XML and redeploy. Without credentials `GET /orders` must answer 401.',
    learn: ['Autodiscovery matches the `apiId` in your XML with an API instance in API Manager. If no instance has that id, the application **still starts**, and no policy applies. This is the quiet failure.', 'The only trace is one line in the logs. API Manager also shows the API as **Unregistered** instead of Active.', 'After every deploy, and especially when you copy an app to another environment, check that the `apiId` belongs to that environment.'],
    hints: ['Open the Logs tab after deploying and read the API Autodiscovery line.', 'In the API Manager tab compare the API ID of orders-api with the `apiId` in the XML.', 'Fix the `apiId` and deploy again.'],
    trace: 'Before the fix the trace has no policy step at all: the request goes straight to the flow.',
    solution: { [at(L14.root, 'wrong-api-id')]: muleApi('5001') },
    apim: { apis: [{ id: '5001', name: 'orders-api', policies: [{ type: 'client-id-enforcement' }] }], apps: [PARTNER], contracts: [{ clientId: PARTNER.clientId, apiId: '5001' }] },
    steps: [
      { title: 'The application is paired with the API instance', check: (c) => deployedOr(c, () => ({ ok: c.rt.pairedApi === '5001', msg: 'API Manager shows the API as Unregistered: no instance has the apiId from your XML. Compare the two.' })) },
      { title: 'A request without credentials is rejected with 401', check: (c) => deployedOr(c, () => { const r = gh(c, '/orders'); return { ok: r.status === 401, msg: `GET /orders without credentials answered ${r.status}. While the apiId is wrong, API Manager does not know your application, so the API stays open.` } }) },
      { title: 'The partner application with its credentials still gets 200', check: (c) => deployedOr(c, () => { const r = gh(c, '/orders', credsOf(PARTNER)); return { ok: r.status === 200, msg: `The partner credentials answered ${r.status}, expected 200.` } }) },
    ],
  },
  {
    id: 'rate-limit-tiers', title: 'Rate limit by SLA tier', level: 'Intermediate', modules: [9], ...L15, openFile: at(L15.root, 'rate-limit-tiers'),
    summary: 'A free mobile app and a paying partner call the same API. The free app must not be able to flood it, the partner gets more.',
    goal: 'Apply **Rate Limiting SLA** (expose the headers), keep the Free tier at 2 requests per 10 s and add a **Gold** tier of 5 per 10 s for the Partner portal.',
    learn: ['An **SLA tier** is a quota: a number of requests per time window. A client application gets a tier when it requests access, and that creates its **contract**.', 'The **Rate Limiting SLA** policy keeps one counter per contract and answers **429** when the quota of the current window is used up. When the window ends, the quota starts again.', 'With **Expose Headers** on, every response carries `X-Ratelimit-Remaining`, `X-Ratelimit-Limit` and `X-Ratelimit-Reset` (milliseconds until the next window). They are off by default.'],
    hints: ['Apply Rate Limiting SLA in the API Manager tab and tick Expose the X-Ratelimit headers.', 'Under SLA tiers add Gold with 5 requests per 10 seconds.', 'Under Request access choose Partner portal, orders-api and the Gold tier. Use Wait 10 s to start a new window while you experiment.'],
    trace: 'A 429 is rejected in front of the flow: the trace stops at the policy step, and the response headers show Remaining 0.',
    solution: { [at(L15.root, 'rate-limit-tiers')]: muleApi('5001') },
    apim: { apis: [{ id: '5001', name: 'orders-api', tiers: [{ name: 'Free', limit: 2, windowMs: 10_000 }], policies: [{ type: 'client-id-enforcement' }] }], apps: [MOBILE, PARTNER], contracts: [{ clientId: MOBILE.clientId, apiId: '5001', tier: 'Free' }, { clientId: PARTNER.clientId, apiId: '5001', tier: 'Free' }] },
    solveApim: (a) => { a.addTier('5001', { name: 'Gold', limit: 5, windowMs: 10_000 }); a.requestAccess(PARTNER.clientId, '5001', 'Gold'); a.addPolicy('5001', 'rate-limiting-sla', { exposeHeaders: true }) },
    steps: [
      { title: 'Rate Limiting SLA is applied and exposes its headers', check: (c) => deployedOr(c, () => ({ ok: !!c.rt.apim.apis.get('5001')?.policies.some((p) => p.type === 'rate-limiting-sla' && p.config.exposeHeaders === true), msg: 'Apply the Rate Limiting SLA policy to orders-api with Expose the X-Ratelimit headers ticked.' })) },
      { title: 'The Free tier allows 2 requests, the third gets 429', check: (c) => deployedOr(c, () => { const r = [1, 2, 3].map(() => gh(c, '/orders', credsOf(MOBILE))); return { ok: r.map((x) => x.status).join() === '200,200,429' && r[0].headers['x-ratelimit-remaining'] === '1', msg: `The mobile app got ${r.map((x) => x.status).join(', ')} (expected 200, 200, 429) and Remaining ${r[0].headers['x-ratelimit-remaining'] ?? 'missing'} after the first call (expected 1).` } }) },
      { title: 'The partner on the Gold tier gets 5 requests, the sixth gets 429', check: (c) => deployedOr(c, () => { const r = [1, 2, 3, 4, 5, 6].map(() => gh(c, '/orders', credsOf(PARTNER))); return { ok: r.map((x) => x.status).join() === '200,200,200,200,200,429', msg: `The partner got ${r.map((x) => x.status).join(', ')} (expected five 200 and then 429). Does the partner's contract use a Gold tier with 5 per 10 s?` } }) },
      { title: 'A new window gives the quota back', check: (c) => deployedOr(c, () => { c.rt.advance(10_000); const r = gh(c, '/orders', credsOf(MOBILE)); return { ok: r.status === 200, msg: `After the window ended the mobile app got ${r.status}, expected 200.` } }) },
    ],
  },
  {
    id: 'sql-injection', title: 'Stop SQL injection with input parameters', level: 'Intermediate', modules: [7], ...L16, openFile: at(L16.root, 'sql-injection'),
    summary: 'A customer lookup builds its SQL by pasting in the name it was given. Anyone can change the query.',
    goal: 'Make the name travel as a `:name` input parameter, so `x\' OR \'1\'=\'1` finds nothing and `O\'Brien` is found.',
    learn: ['Pasting a value into the SQL text lets the caller **change the query**, not just the value. The Database tab shows the statement exactly as the database received it.', '`<db:input-parameters>` supplies the values for `:name` placeholders. The connector binds them as values, so they can never become SQL. The docs recommend input parameters to protect queries.', 'The same bug shows up without an attacker: a name with an apostrophe breaks the statement.', 'Input parameters replace **values**. A table or column name cannot be a parameter, so if you build those with string interpolation, check them against a fixed list yourself.'],
    hints: ['Send the attack from the Request tab, then open the Database tab: the log shows the caller\'s text inside the SQL.', 'Write the SQL with a named parameter, `WHERE name = :name`, and plain text instead of a `#[...]` expression.', 'Add `<db:input-parameters>#[{ name: attributes.queryParams.name }]</db:input-parameters>` inside the `db:select`.'],
    trace: 'Open the db:select step. With the fix the SQL is the same text on every request; only the value next to it changes.',
    solution: { [at(L16.root, 'sql-injection')]: muleDb(SQLI(true)) },
    db: CUSTOMERS_DB,
    steps: [
      { title: 'A normal name finds that customer', check: (c) => deployedOr(c, () => { const r = get(c, '/customers', { name: 'Asha' }); const b = json(r.body); return { ok: r.status === 200 && same(b, [{ id: 1, name: 'Asha', city: 'Pune' }]), msg: `Got ${r.status} ${show(r.body)}. Expected the one customer named Asha.` } }) },
      { title: 'The attack x\' OR \'1\'=\'1 finds nothing', check: (c) => deployedOr(c, () => { const r = get(c, '/customers', { name: ATTACK }); const b = json(r.body); return { ok: r.status === 200 && Array.isArray(b) && b.length === 0, msg: `Got ${r.status} with ${Array.isArray(b) ? b.length + ' customers' : show(r.body)}. No customer has that name, so the answer must be an empty list.` } }) },
      { title: 'The SQL the database receives no longer contains the input', check: (c) => deployedOr(c, () => { get(c, '/customers', { name: ATTACK }); const st = c.rt.db.log[c.rt.db.log.length - 1]; if (!st) return { ok: false, msg: 'The database received no statement. Is the db:select running?' }; return { ok: !st.sql.includes(ATTACK) && st.params.name === ATTACK, msg: `The database received: ${st.sql.trim()}  with values ${show(st.params)}. The SQL text must stay the same and the name must arrive as the value of :name.` } }) },
      { title: 'A name with an apostrophe, O\'Brien, is found', check: (c) => deployedOr(c, () => { const r = get(c, '/customers', { name: "O'Brien" }); const b = json(r.body); return { ok: r.status === 200 && Array.isArray(b) && b.length === 1 && b[0].id === 4, msg: `Got ${r.status} ${show(r.body)}. Expected the one customer O'Brien.` } }) },
    ],
  },
  {
    id: 'idempotent-insert', title: 'An insert that is safe to repeat', level: 'Intermediate', modules: [7], ...L17, openFile: at(L17.root, 'idempotent-insert'),
    summary: 'Clients retry after a timeout. The second POST of the same customer fails with a duplicate key.',
    goal: 'Answer `created` the first time and `already-exists` after that, without overwriting the stored customer, and still fail when the database is down.',
    learn: ['A client that never saw the answer will **send the request again**. An endpoint is idempotent when sending it twice leaves the same result as sending it once.', 'A duplicate primary key makes the insert fail (the simulator raises `DB:QUERY_EXECUTION`, the connector\'s type for a failed query). Answering `already-exists` is a **decision**, so it must not hide other failures.', 'An operation replaces the payload, so keep the request body in a variable before you query. `target` stores a result in a variable instead.', 'Check first, then insert, but keep the primary key: two requests at the same moment could both pass the check, and the key is what stops the second one.'],
    hints: ['The first request works; open the Database tab after the second one to see why it fails.', 'Look the id up first: `db:select` with `target="existing"` and an input parameter, then use `choice` on `sizeOf(vars.existing)`.', 'Put the `db:insert` and the `created` answer in `otherwise`, and answer `already-exists` in `when`. Do not use `on-error-continue type="ANY"`: it would also hide a database that is down.'],
    trace: 'On the second request the trace shows the select finding a row and the choice taking the already-exists branch, so the insert never runs.',
    solution: { [at(L17.root, 'idempotent-insert')]: muleDb(IDEMP_INSERT(true)) },
    db: { customers: { columns: ['id', 'name'], pk: 'id', rows: [{ id: 100, name: 'Asha' }] } },
    steps: [
      { title: 'A new customer is created once', check: (c) => deployedOr(c, () => { const r = post(c, '/customers', { id: 101, name: 'Meera' }); const b = json(r.body); const n = dbRows(c, 'customers').filter((x) => x.id === 101).length; return { ok: r.status === 200 && b?.status === 'created' && n === 1, msg: `Got ${r.status} ${show(r.body)}, and the table has ${n} row(s) with id 101. Expected status created and one row.` } }) },
      { title: 'The same customer again answers already-exists, with no second row', check: (c) => deployedOr(c, () => { const r = post(c, '/customers', { id: 101, name: 'Meera' }); const b = json(r.body); const n = dbRows(c, 'customers').filter((x) => x.id === 101).length; return { ok: r.status === 200 && b?.status === 'already-exists' && n === 1, msg: `Got ${r.status} ${show(r.body)}, and the table has ${n} row(s) with id 101. Expected 200 with status already-exists and still one row.` } }) },
      { title: 'An existing customer is never overwritten', check: (c) => deployedOr(c, () => { const r = post(c, '/customers', { id: 100, name: 'Someone else' }); const b = json(r.body); const name = dbRows(c, 'customers').find((x) => x.id === 100)?.name; return { ok: b?.status === 'already-exists' && name === 'Asha', msg: `Got ${show(r.body)}, and customer 100 is now named ${show(name)}. It must stay Asha: this is insert-if-absent, not an update.` } }) },
      { title: 'With the database down the answer is an error, not already-exists', check: (c) => deployedOr(c, () => { c.rt.db.up = false; const r = post(c, '/customers', { id: 102, name: 'Dev' }); c.rt.db.up = true; const b = json(r.body); return { ok: r.status >= 500 && b?.status !== 'already-exists' && b?.status !== 'created', msg: `With the database stopped the answer was ${r.status} ${show(r.body)}. Only a customer that really exists may be answered already-exists.` } }) },
    ],
  },
  {
    id: 'csv-batch', title: 'Batch job: import a CSV and keep the rejects', level: 'Advanced', modules: [5, 8], ...L18, files: { ...L18.files, [`${HOME}/samples/orders-with-errors.csv`]: BAD_CSV }, openFile: at(L18.root, 'csv-batch'),
    summary: 'A CSV with two bad rows makes the whole import fail. Process it record by record and keep the rows that failed.',
    goal: 'Import the three good rows, write the two bad rows with their error to `rejects/rejects.csv`, and log `Imported 3, rejected 2` from the batch report.',
    learn: ['A `batch:job` splits its input into **records** and runs each record through its `batch:step`s on its own, so one bad record does not sink the file. The job runs **after** the flow has finished with the message (the trace shows the instance after the listener).', '`maxFailedRecords` defaults to **0**: the first failed record stops the whole instance. `-1` keeps going whatever fails.', 'A step with `acceptPolicy="ONLY_FAILURES"` receives only the records that failed in an earlier step, and `Batch::getLastError().description` says why. The default policy, `NO_FAILURES`, skips them.', '`batch:on-complete` receives a **report** as its payload (`successfulRecords`, `failedRecords`, `totalRecords`, `batchJobInstanceId`). Changes made to variables while processing do not reach it, and attributes are not available inside the job at all.'],
    hints: ['Open the Logs tab after the starter runs: the whole file fails on `abc`, and the good rows are never imported.', 'Put the `ee:transform` and the `http:request` inside `<batch:step name="createOrder">`, inside `<batch:process-records>`, inside `<batch:job jobName="csvOrdersJob" maxFailedRecords="-1">`.', 'Add a second step with `acceptPolicy="ONLY_FAILURES"` and a `file:write` with `mode="APPEND"` to `rejects/rejects.csv`, and a `batch:on-complete` with a `logger` that uses `payload.successfulRecords` and `payload.failedRecords`.'],
    trace: 'Open the trace after a poll: the instance appears after the listener finished. Each step shows how many records it accepted, and the trace keeps only the first two records of a step.',
    server: { '/srv/mule/.keep': '' }, serverDirs: ['/srv/mule/inbox', '/srv/mule/processed', '/srv/mule/rejects'],
    solution: { [at(L18.root, 'csv-batch')]: muleBatch(BATCH_IMPORT(true), FILE_CFG + req('Orders', 8083)) },
    steps: [
      { title: 'A CSV with bad rows is processed without the whole file failing', check: (c) => deployedOr(c, () => { c.server.write('/srv/mule/inbox/orders-with-errors.csv', BAD_CSV); const runs = c.rt.poll(); return { ok: runs.length === 1 && runs[0].ok, msg: runs.length ? `The flow failed: ${runs[0].error?.type} ${runs[0].error?.description}` : 'The listener did not pick up the file. Check the directory attribute.' } }) },
      { title: 'Every good row became one order (three orders, not five)', check: (c) => deployedOr(c, () => ({ ok: sys(c, 'orders-api').calls === 3, msg: `The Orders system received ${sys(c, 'orders-api').calls} call(s). The file has 3 good rows and 2 bad ones.${sys(c, 'orders-api').calls > 0 && sys(c, 'orders-api').calls < 3 ? ' If the good rows after the first bad one are missing, check maxFailedRecords: the default, 0, stops the job at the first failed record.' : ''}` })) },
      { title: 'The bad rows are in rejects/rejects.csv and the good rows are not', check: (c) => deployedOr(c, () => { const t = c.server.read('/srv/mule/rejects/rejects.csv') ?? ''; const bad = ['C-1003', 'C-1005'].every((id) => t.includes(id)), good = ['C-1001', 'C-1002', 'C-1004'].some((id) => t.includes(id)); return { ok: bad && !good, msg: t ? `rejects.csv holds ${show(t)}. It must list C-1003 and C-1005 and none of the good rows.` : 'There is no rejects/rejects.csv yet. Write the failed rows with file:write in an ONLY_FAILURES step.' } }) },
      { title: 'The log says how many rows were imported and rejected', check: (c) => deployedOr(c, () => { const lines = c.rt.logs.map((l) => l.msg); const hit = lines.some((m) => /imported\D*3/i.test(m) && /rejected\D*2/i.test(m)); return { ok: hit, msg: 'No log line says "Imported 3" and "rejected 2". Build it in batch:on-complete from payload.successfulRecords and payload.failedRecords, not from numbers you typed.' } }) },
      { title: 'The file moved from inbox to processed', check: (c) => deployedOr(c, () => ({ ok: !c.server.exists('/srv/mule/inbox/orders-with-errors.csv') && c.server.exists('/srv/mule/processed/orders-with-errors.csv'), msg: 'The file must leave inbox and appear in processed. Keep moveToDirectory on the listener.' })) },
    ],
  },
  {
    id: 'apikit-contract', title: 'APIkit: let the API contract guard the door', level: 'Intermediate', modules: [4], ...L19, openFile: at(L19.root, 'orders-api'),
    summary: 'The router rejects calls the contract forbids, but every rejection comes back as a 500, and the valid calls find no flow either.',
    goal: 'Make valid calls reach the flows, and answer every call that breaks the contract with the right status and a JSON `{ "message": ... }`: 400 for a missing `status`, 404 for an unknown resource, 405 for a method the API does not define, 415 for a body that is not JSON, and 501 for `GET /api/refunds`, which the contract defines but nobody has built.',
    learn: ['APIkit reads your API definition (here `orders.raml` under `src/main/resources/api`) and its **router** checks every request against it **before** your flow runs. A request the contract does not allow never reaches your code.', 'A valid request goes to the flow named `action:\\resource:config-name`, for example `get:\\orders:orders-config`. The **config name is part of the flow name**: rename the `apikit:config` and every flow name has to follow. An `apikit:flow-mapping` can send a resource and action to a flow with any name instead.', 'When the request breaks the contract the router **raises an error**: `APIKIT:BAD_REQUEST` (400), `APIKIT:NOT_FOUND` (404), `APIKIT:METHOD_NOT_ALLOWED` (405), `APIKIT:NOT_ACCEPTABLE` (406), `APIKIT:UNSUPPORTED_MEDIA_TYPE` (415) and `APIKIT:NOT_IMPLEMENTED` (501). The numbers are what the scaffolded error handler sets; the router itself sets no status.', 'The scaffolded listener answers with `vars.httpStatus default 200` (and `default 500` for errors), so an `on-error-propagate` that sets the `httpStatus` variable and the payload decides what the client sees. Without one, every router error is a 500.', 'A resource that is in the API but has no flow is `NOT_IMPLEMENTED`: the contract promises it and nobody has built it yet.'],
    hints: ['Call `GET /api/orders?status=open` from the Request tab and open the trace. Select the red apikit:router step (on a phone, tap it): its note says which flow name it looked for.', 'The router looks for `get:\\orders:orders-config`, but the two flows are named after an older config. Rename both so the part after the second colon matches the name of the `apikit:config`.', 'Add an `error-handler` to `orders-main` with one `on-error-propagate` per APIkit type. Each one uses an `ee:transform` that sets the payload to `{message: "..."}` and the variable `httpStatus` (400, 404, 405, 415, 501).'],
    trace: 'Open the trace after a rejected request and select the red apikit:router step (on a phone, tap it): its note says why, and no implementation flow ran. After a valid request the note names the flow the router chose.',
    solution: { [at(L19.root, 'orders-api')]: muleApikit(APIKIT_APP(true)) },
    steps: [
      { title: 'A valid GET reaches the orders flow and filters by status', check: (c) => deployedOr(c, () => { const r = get(c, '/api/orders', { status: 'open' }); const b = json(r.body); return { ok: r.status === 200 && Array.isArray(b) && b.length === 2 && b.every((o: any) => o.status === 'open'), msg: `Got ${r.status} ${show(r.body)}. Expected 200 and the two open orders.${r.status === 501 || r.status === 500 ? ' The router found no flow for it: compare the flow name with the name of the apikit:config (the trace shows the name it looked for).' : ''}` } }) },
      { title: 'A valid POST reaches its flow too', check: (c) => deployedOr(c, () => { const r = post(c, '/api/orders', { item: 'pen' }); return { ok: r.status === 200 && json(r.body)?.created === 'pen', msg: `Got ${r.status} ${show(r.body)}. Expected 200 and {"created":"pen"}. Both flows carry the config name.` } }) },
      { title: 'A missing required query parameter is a 400, and the flow never runs', check: (c) => deployedOr(c, () => { const r = get(c, '/api/orders'); const ran = r.steps.some((x: any) => x.flow !== 'orders-main'); return { ok: r.status === 400 && typeof json(r.body)?.message === 'string' && !ran, msg: apikitMsg(r, 400, 'BAD_REQUEST') + (ran ? ' The orders flow ran, so the router did not reject the request.' : '') } }) },
      { title: 'An unknown resource is a 404', check: (c) => deployedOr(c, () => { const r = get(c, '/api/customers'); return { ok: r.status === 404 && typeof json(r.body)?.message === 'string', msg: apikitMsg(r, 404, 'NOT_FOUND') } }) },
      { title: 'A method the API does not define is a 405', check: (c) => deployedOr(c, () => { const r = c.rt.request({ method: 'DELETE', path: '/api/orders' }); return { ok: r.status === 405 && typeof json(r.body)?.message === 'string', msg: apikitMsg(r, 405, 'METHOD_NOT_ALLOWED') } }) },
      { title: 'A body that is not JSON is a 415', check: (c) => deployedOr(c, () => { const r = c.rt.request({ method: 'POST', path: '/api/orders', body: 'item=pen', headers: { 'content-type': 'text/plain' } }); return { ok: r.status === 415 && typeof json(r.body)?.message === 'string', msg: apikitMsg(r, 415, 'UNSUPPORTED_MEDIA_TYPE') } }) },
      { title: 'A resource in the API with no flow is a 501', check: (c) => deployedOr(c, () => { const r = get(c, '/api/refunds'); return { ok: r.status === 501 && typeof json(r.body)?.message === 'string', msg: apikitMsg(r, 501, 'NOT_IMPLEMENTED') } }) },
    ],
  },
  {
    id: 'cloudhub-cli', title: 'Ship a new version with the Anypoint CLI', level: 'Intermediate', modules: [10, 11], ...L20, openFile: `${L20.root}/src/main/resources/sandbox.properties`,
    summary: 'Your delivery pipeline must update a CloudHub 2.0 app in Sandbox without downtime, without losing its settings and without touching Production.',
    goal: 'In the **Sandbox** environment, update `orders-sync` to version `1.2.0` on **two replicas** with a **rolling** update, keep its database properties and add the new one, then save the logs of the configuration that is running into the `logs` folder. Production must stay exactly as it is. The Connected App credentials are in `ci-credentials.txt` and the property values in `src/main/resources/sandbox.properties`. Work in the terminal with `anypoint-cli-v4`.',
    learn: ['The command is `anypoint-cli-v4`. Authenticate once with a Connected App: `conf client_id ...` and `conf client_secret ...`, one setting per command. A pipeline would use the `ANYPOINT_CLIENT_ID` and `ANYPOINT_CLIENT_SECRET` environment variables instead (`export NAME=value` works here too); command-line flags override environment variables, which override the saved credentials.', '**If you do not name an environment, the CLI uses Production.** Add `--environment Sandbox` to every command. Run `runtime-mgr:application:list` without it once, to see what a forgotten flag would have touched.', 'Every deployment or update creates a **configuration** (its ID is the *spec ID* in `describe`). `describe` shows the update strategy, the replicas, the property names and the last rollout step by step. A **rolling** update keeps the app running while replicas are replaced, so two versions run side by side; **recreate** terminates the replicas first, so the app is Not running for a moment.', '`modify` keeps the settings you do not mention, including the update strategy. `--property` and `--propertiesFile` **replace all existing properties** with what you give them, so passing one property wipes the others.', 'When a new configuration cannot start, the update is marked `Update failed` and CloudHub 2.0 rolls back to the last good configuration, so the old version keeps running. `logs <app> <specID>` and `download-logs <app> <directory> <specID>` show why.'],
    hints: ['Run `anypoint-cli-v4 runtime-mgr:application:describe orders-sync --environment Sandbox` and note the update strategy and the property names. Then try the update with only `--assetVersion 1.2.0 --replicas 2` and read what happens.', 'The failed update names the property that is missing. Do not pass it alone: `--property` replaces everything. Pass all three with `--propertiesFile src/main/resources/sandbox.properties`.', 'The update strategy is inherited from the last configuration, which is `recreate`: add `--updateStrategy rolling`. The spec ID for `download-logs` is the "Applied spec ID" in `describe`.'],
    trace: 'There is no HTTP trace in this lab: `describe` is your trace. Its "Last rollout" lists every step, the status of the app at that step and the version each replica runs.',
    solution: {},
    solveCli: (run) => {
      run('anypoint-cli-v4 conf client_id ci-orders-pipeline'); run('anypoint-cli-v4 conf client_secret s3cr3t-ci-value')
      run('anypoint-cli-v4 runtime-mgr:application:describe orders-sync --environment Sandbox')
      run('anypoint-cli-v4 runtime-mgr:application:modify orders-sync --environment Sandbox --assetVersion 1.2.0 --replicas 2 --updateStrategy rolling --propertiesFile src/main/resources/sandbox.properties')
      const spec = /Applied spec ID:\s+(\w+)/.exec(run('anypoint-cli-v4 runtime-mgr:application:describe orders-sync --environment Sandbox'))?.[1] ?? ''
      run(`anypoint-cli-v4 runtime-mgr:application:download-logs orders-sync logs ${spec} --environment Sandbox`)
    },
    cloud: CLOUD,
    steps: [
      { title: 'Log in with the pipeline\'s Connected App', check: (c) => { const k = c.rt.cloud.conf; return { ok: k.client_id === 'ci-orders-pipeline' && k.client_secret === 's3cr3t-ci-value', msg: 'Save both values from ci-credentials.txt: anypoint-cli-v4 conf client_id <id> and anypoint-cli-v4 conf client_secret <secret>.' } } },
      { title: 'orders-sync in Sandbox runs version 1.2.0 on 2 replicas', check: (c) => { const a = sandboxApp(c), cur = a && c.rt.cloud.applied(a); return { ok: !!cur && cur.assetVersion === '1.2.0' && cur.replicas === 2, msg: cur ? `Sandbox runs ${cur.assetVersion} on ${cur.replicas} replica(s).${a!.configs[0].status === 'Update failed' ? ' The last update FAILED and was rolled back: read its logs.' : ''}` : 'orders-sync is not running in Sandbox.' } } },
      { title: 'It kept its database properties and gained sync.batchSize', check: (c) => { const a = sandboxApp(c), cur = a && c.rt.cloud.applied(a), keys = Object.keys(cur?.properties ?? {}).sort(); return { ok: ['db.host', 'db.password', 'sync.batchSize'].every((k) => keys.includes(k)), msg: `The running configuration has the properties: ${keys.join(', ') || '(none)'}. --property and --propertiesFile replace all existing properties.` } } },
      { title: 'The update was rolling: the app never stopped', check: (c) => { const a = sandboxApp(c), cur = a && c.rt.cloud.applied(a); return { ok: !!cur && cur.updateStrategy === 'rolling' && cur.rollout.every((x) => x.appStatus === 'Running'), msg: cur ? `The running configuration used "${cur.updateStrategy}"${cur.rollout.some((x) => x.appStatus === 'Not running') ? ' and the app was Not running during the update' : ''}. modify keeps the old strategy unless you give --updateStrategy.` : 'No configuration is running.' } } },
      { title: 'The logs of the running configuration are in the logs folder', check: (c) => { const a = sandboxApp(c), f = a?.current ? `${L20.root}/logs/orders-sync-${a.current}.log` : ''; return { ok: !!f && c.project.exists(f), msg: 'Run describe for the "Applied spec ID", then: anypoint-cli-v4 runtime-mgr:application:download-logs orders-sync logs <specID> --environment Sandbox.' } } },
      { title: 'Production is untouched', check: (c) => { const a = prodApp(c), cur = a && c.rt.cloud.applied(a); return { ok: !!a && a.configs.length === 1 && cur?.assetVersion === '1.0.0' && cur.replicas === 2, msg: `Production now has ${a?.configs.length ?? 0} configuration(s) and runs ${cur?.assetVersion ?? 'nothing'} on ${cur?.replicas ?? 0} replica(s). Without --environment the CLI works on Production.` } } },
    ],
  },
]

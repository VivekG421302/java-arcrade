# PART 1: THE MULESOFT ROADMAP

## Module 1: Course Overview, Prerequisites & Integration Fundamentals

### Before you start

**Version:** 1.0 | **Format:** Standalone Markdown Course | **Audience:** Integration developers, solutions architects, DevOps engineers

**Prerequisites:** Basic knowledge of REST APIs and HTTP, JSON and XML basics, general Java ecosystem familiarity (not required to write Mule apps, but useful for classloading and troubleshooting), familiarity with Maven concepts, and a working Anypoint Platform trial account.


### 1.1 Learning Objectives

By the end of this module you will be able to:

- Explain the difference between point-to-point integration, Enterprise Service Bus (ESB) integration, and API-led connectivity.
- Describe the three API-led connectivity layers: System, Process, and Experience.
- Explain what an Application Network is and why it matters for enterprise architecture.
- Identify the main integration patterns (request-reply, fire-and-forget, publish-subscribe, content-based routing) and map them to MuleSoft constructs.

### 1.2 Why Integration Is Hard

Enterprise systems are heterogeneous: a retail bank may run a COBOL core-banking system, a Salesforce CRM, a Snowflake data warehouse, and a dozen REST and SOAP services written in different decades by different teams. Integrating them with direct point-to-point connections produces a fragile "spaghetti architecture":

```
Order System --> Sales System
Order System --> Inventory System
Order System --> Shipping System
Sales System --> Inventory System
Sales System --> Shipping System
Inventory System --> Shipping System
```

With `n` systems, the number of potential point-to-point connections approaches `n × (n − 1)`, each with its own protocol, data format, error semantics, and ownership. Every change ripples unpredictably.

> **Imagine:** A town where every shop owner phones every other shop owner on a separate line, and each speaks a different language. One new shop means a new line and a new interpreter for every neighbour. An integration platform is the central telephone exchange with interpreters built in: each shop connects once and can reach everyone.

#### The picture: from spaghetti to one hub

```diagram
{"n":"A:Order system:0:0|B:Sales system:0:1|C:Inventory system:2:0|D:Shipping system:2:1|H:!Integration layer: connect, transform, route, secure:1:0","e":"A>H:connect once|B>H:connect once|H>C:routes|H>D:routes"}
```

Four systems need four connections to the hub instead of up to twelve direct ones, and adding a fifth system adds one connection, not four.

Integration platforms solve this by centralizing connectivity, transformation, routing, security, and observability in one governed layer.

### 1.3 ESB vs. API-Led Connectivity

**Enterprise Service Bus (ESB).** A classic ESB is a centralized middleware bus through which all systems communicate. Messages are routed, transformed, and mediated on the bus. Strengths: decoupling, protocol bridging. Weaknesses: the bus becomes a single monolith, ownership is centralized in one team, changes require redeployment of shared artifacts, and reuse is limited to "the bus team."

> **Imagine:** One bus company runs every route in the city. Any change to any route must be approved, scheduled and redeployed by the single depot that owns the buses, so that depot becomes the bottleneck for the whole city. That is a classic `ESB`: powerful, but one shared machine owned by one team.

#### The picture: everything queues behind one bus

```diagram
{"n":"S1:Sales:0:0|S2:Orders:0:1|S3:Inventory:0:2|B:!One central ESB owned by one team:1:1|T1:Billing:2:0|T2:Shipping:2:1|T3:CRM:2:2","e":"S1>B|S2>B|S3>B|B>T1|B>T2|B>T3"}
```

Every arrow passes through the same box, so every change, however small, waits in the same queue.

**API-led connectivity.** MuleSoft's architectural approach treats every integration as a product — an API with a contract, owner, SLAs, and lifecycle. APIs are organized in three layers:

| Layer | Purpose | Examples | Consumer |
|---|---|---|---|
| **System API** | Expose raw capability of a system of record, one-to-one with the system | `customers-system-api`, `orders-system-api` | Process APIs (and other System APIs) |
| **Process API** | Orchestrate multiple System APIs into business processes | `order-fulfillment-process-api`, `payment-process-api` | Experience APIs |
| **Experience API** | Tailor data for a specific consumer channel | `mobile-order-experience-api`, `partner-portal-experience-api` | Mobile apps, web apps, partners |

> **Imagine:** A restaurant. Customers talk to the waiter (`Experience API`), the waiter talks to the head chef who coordinates the meal (`Process API`), and the chef talks to the specialist stations: grill, pastry, cold store (`System API`). A customer never walks into the freezer, and the grill never takes table orders.

#### The picture: each layer calls the one below

```diagram
{"n":"M:Mobile app or partner portal:0:0|E:Experience API:1:0|P:Process API:2:0|S:System API:3:0|R:!System of record:3:1","e":"M>E:calls|E>P:calls|P>S:calls|S>R:wraps"}
```

Each arrow points exactly one layer down. An arrow that jumps a layer, such as an Experience API calling a System API directly, breaks the rule.

Key principle: **a layer only calls the layer directly below it.** Experience APIs call Process APIs; Process APIs call System APIs. System APIs never call Experience APIs. This layering eliminates circular dependencies and makes the network composable.

### 1.4 Application Networks

An Application Network is the emergent graph of applications and APIs connected through API-led connectivity. Each new API increases the value of every other API because it becomes available for composition.

> **Imagine:** A street of shops that lend each other tools. Every new shop can borrow everything already on the shelves and adds its own tools to them, so the whole street gets more useful with each newcomer. An `application network` works the same way: each new `API` is built partly from finished ones.

#### The picture: a new API reuses what already exists

```diagram
{"n":"A:Customer API:0:0|B:Order API:1:0|C:Pricing API:2:0|D:Shipping API:0:1|E:!New Loyalty API:1:1","e":"E>A:reuses|E>B:reuses|E>C:reuses|D>B:reuses"}
```

The Loyalty API is mostly composition, so it ships in days instead of weeks. That is the value that grows with every published API.

Governance is achieved through:

- **API contracts** (RAML/OAS) published to Exchange.
- **Reusable API fragments** (data types, traits, security schemes) shared across teams.
- **API Manager policies** (throttling, authentication, threat protection) applied centrally without changing code.

### 1.5 Integration Patterns Mapped to Mule 4


Every classic integration pattern has a matching Mule 4 construct, so you choose the pattern first and the construct follows.

> **Imagine:** Posting things. A registered letter makes you wait for the signed receipt (`request-reply`). Dropping a postcard in the box lets you walk away (`fire-and-forget`). A newspaper subscription delivers to everyone who signed up (`publish-subscribe`). A sorting office reads the postcode and picks the van (`content-based routing`).

#### The picture: request-reply and fire-and-forget in one flow

```sequence
{"p":"C:Client|M:Mule flow|S:Order system|Q:Queue","m":"C>M:POST /orders|M>S:create the order|S>M:~order id|M>Q:publish ORDER_CREATED|M>C:~201 with order id"}
```

Steps 1 to 4 are request-reply: the client waits for the answer. Step 4 is fire-and-forget: the flow hands the event to the queue and does not wait for anyone who reads it.

| Pattern | Mule 4 implementation |
|---|---|
| Request-reply synchronous | HTTP Listener + flow processing + HTTP response |
| Fire-and-forget | One-way JMS/AMQ publish, VM queue hand-off, or `<async>` scope |
| Publish-subscribe | Anypoint MQ/JMS topic, Kafka consumer groups |
| Content-based routing | `<choice>` router |
| Scatter-gather (fan-out/aggregate) | `<scatter-gather>` router |
| Retry with backoff | `<until-successful>` scope, or retry mechanism on connectors |
| Idempotent receiver | Idempotency key stored in Object Store / Database before processing |
| Claim check | Store payload in Object Store, pass reference ID onward |
| Dead letter channel | Anypoint MQ/JMS dead-letter queue |

### 1.6 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| Skipping the contract | Flows are written before the `API` is designed, so design and implementation drift apart | Design the API first in `Design Center` (API-first) |
| Layer violations | An `Experience API` that calls a `System API` directly works on day one and is an unmaintainable dependency graph by month three | Call only the layer directly below |
| Treating System APIs as databases | They expose raw CRUD over tables instead of business capabilities | Expose capabilities such as "create order" |

### 1.7 Self-Check

1. Name the three API-led layers and state which layer may call which.
2. Why does a classic ESB scale poorly as an organizational model even when it scales technically?
3. Which Mule router implements the scatter-gather pattern? Which scope implements retry-with-backoff?

*(Answers: 1. System→Process→Experience; a layer calls only the one directly below. 2. Centralized ownership and a shared monolithic artifact. 3. Scatter-Gather router; Until Successful scope.)*

---
## Module 2: The Anypoint Platform Ecosystem

### 2.1 Learning Objectives

- Identify every major component of Anypoint Platform and its role in the API lifecycle.
- Navigate between Design Center, Exchange, API Manager, Runtime Manager, and Access Management.
- Understand where each platform capability lives (cloud control plane vs. data plane / runtime).

### 2.2 Platform Map

Anypoint Platform is a unified platform for designing, building, deploying, operating, and governing APIs and integrations. Conceptually it splits into:

- **Control plane (cloud/SaaS):** Design Center, Exchange, API Manager, Runtime Manager UI, Access Management, Monitoring, Secrets Manager, Anypoint MQ control plane.
- **Data plane (runtime):** Mule runtime engines (CloudHub workers, customer-hosted runtimes, Runtime Fabric), Object Store v2, Anypoint MQ brokers.

> **Imagine:** An airline. Head office plans the routes, sets the prices and watches every flight on a screen. The aeroplanes do the actual carrying. In Anypoint Platform the head office is the `control plane` in the cloud, and the aeroplanes are the `Mule runtimes` that run your apps.

#### The picture: control plane and data plane

```diagram
{"n":"C:Control plane: Design Center, Exchange, API Manager, Runtime Manager, Access Management:0:0|D:Data plane: Mule runtimes, Object Store v2, Anypoint MQ brokers:1:0|T:!Logs, metrics and traces:2:0","e":"C>D:deploys apps, applies policies|D>T:sends back"}
```

Design, governance and deployment decisions are made in the control plane. Your integrations run, and your data moves, in the data plane.

#### 2.2.1 Anypoint Studio

Eclipse-based desktop IDE for building Mule 4 applications. Provides the visual drag-and-drop flow editor, DataWeave editor with live preview, MUnit test runner, debugger, and embedded Mule runtime for local testing. Apps are Maven projects (`pom.xml` + `src/main/mule/*.xml` + `src/main/resources`).

#### 2.2.2 Design Center

Web-based tool with two modes:

- **API designer:** author RAML 1.0 or OAS 3.x specs, use the mocking service for a live mock, generate API fragments, and publish to Exchange.
- **Flow designer:** browser-based flow authoring aimed at citizen integrators (MuleSoft Composer adjacent). Pro developers use Studio; the course uses Design Center primarily for API specs.

#### 2.2.3 Exchange

The enterprise asset repository. Holds APIs, connectors, templates, examples, fragments, policies, and custom assets. Every asset has a versioned lifecycle (development → stable / deprecated) and visibility controlled by business groups. Publishing to Exchange is how teams discover and reuse assets across business groups.

> **Imagine:** A public library. Every book (API, connector, template, fragment) is catalogued with a version, a description and a shelf, so anyone in the building can find it, borrow it and see who owns it. Nobody has to photocopy a colleague's work.

#### The picture: publish once, discover everywhere

```diagram
{"n":"A:Author:0:0|X:Exchange: versioned asset:1:0|T:Another team:2:0|R:!Reuse, not rebuild:3:0","e":"A>X:publish|X>T:discover|T>R:use"}
```

Because every asset has a version and a lifecycle, a team can depend on a stable version while the author keeps working on the next one.

#### 2.2.4 API Manager

Centrally manage APIs: create API instances (tracked via API Autodiscovery), apply policies (rate limiting, JWT validation, client ID enforcement, IP allow-listing), manage SLAs and client applications, register alert rules, and view analytics. API Manager registers a lightweight proxy/agent in the runtime that enforces policies at request time without redeploying the app.

> **Imagine:** A nightclub door. Guests (client apps) must show a pass and are counted, and the doorman can turn people away before they ever reach the dance floor (your flow). The doorman can be hired or changed without rebuilding the club.

#### The picture: policies stand in front of your API

```sequence
{"p":"C:Client app|G:API Manager policies|A:Your Mule app","m":"C>G:call with client ID and secret|G>A:policy checks passed|A>G:~response|G>C:~response"}
```

Policies run before the request reaches your flow, so a rate limit or credential check never has to be written inside the integration.

#### 2.2.5 Runtime Manager

Deploy and manage Mule applications and API proxies to:

- **CloudHub (1.0):** MuleSoft-managed workers in worker clouds in several regions (North America, South America, Europe and Asia-Pacific). Each worker is sized in vCores: a 1 vCore worker has 4 GB of memory and 2 GB of heap, and a 0.1 vCore worker has 1 GB and 500 MB (docs: CloudHub Architecture).
- **CloudHub 2.0:** Kubernetes-based managed runtime with replicas and private spaces, and CPU-based horizontal autoscaling for customers on the newer pricing and packaging model.
- **Customer-hosted / Hybrid:** runtime you install on your own servers, registered with Anypoint Platform and controlled from Runtime Manager.
- **Runtime Fabric (RTF):** a containerized runtime on a Kubernetes cluster that you provision and manage, either a managed service (EKS, AKS, GKE, OKE) or a self-managed distribution such as Red Hat OpenShift or Rancher.

Runtime Manager handles logs, insights, alerts, schedules, worker or replica sizing, and updates. Whether an update keeps the application available depends on the target and the update strategy: on CloudHub 2.0 a rolling update does, a recreate update does not.

> **Imagine:** Parking your car. You can leave it in a MuleSoft-run car park (CloudHub), in a newer car park with several attendants sharing the load (CloudHub 2.0), in your own garage with MuleSoft's remote control (Hybrid), or in your own fenced lot running your own Kubernetes (Runtime Fabric). One ticket machine (Runtime Manager) manages all four.

#### The picture: one console, four places to run

```diagram
{"n":"R:Runtime Manager:0:1|A:CloudHub: MuleSoft-hosted workers:1:0|B:CloudHub 2.0: Kubernetes replicas:1:1|C:Hybrid: your own servers:1:2|D:Runtime Fabric: your Kubernetes or OpenShift:1:3","e":"R>A:deploy|R>B:deploy|R>C:deploy|R>D:deploy"}
```

The same application can be deployed to any of these targets, and Runtime Manager is where logs, alerts, sizing and schedules are handled.

#### 2.2.6 Access Management

Central identity and access: users, business groups (hierarchical tenancy), environments (Design/Sandbox/Production), roles and permissions, identity providers (SAML/OIDC SSO), connected apps (OAuth-based programmatic access — required for CLI and CI/CD), and client providers for API Manager OAuth.

> **Imagine:** A company building. The whole building is the organisation, each floor is a `business group`, and each room is an `environment` with its own key. A key to the Design room does not open Production.

#### The picture: tenancy in Access Management

```diagram
{"n":"O:Organization: Acme Corp:0:0|B:Business group: Retail BG:1:0|D:Design environment:2:0|S:Sandbox environment:2:1|P:Production environment:2:2","e":"O>B:contains|B>D:has|B>S:has|B>P:has"}
```

API instances and deployments belong to one environment, which is why moving an app between environments always needs new properties.

#### 2.2.7 Anypoint Monitoring

Logs, dashboards, and tracing across deployed apps. Supports log search, custom dashboards, and (with Titanium subscription) advanced tracing and business insights. Data retention and metrics depth depend on subscription tier.

#### 2.2.8 Anypoint MQ

Cloud-native messaging: FIFO and standard queues, message exchanges (topics), dead-letter queues, and Scheduled Delivery / Delay Delivery. Uses an Anypoint MQ connector in Mule, with REST admin API and CLI for management. Billing is based on API requests and message units (1 unit ≈ 64 KB chunk).

> **Imagine:** A post office pigeonhole. Letters wait in order until the recipient collects them, and any letter that cannot be delivered after several tries goes into a separate box for someone to inspect, instead of blocking the line.

#### The picture: a queue with a dead-letter queue

```diagram
{"n":"P:Producer flow:0:0|Q:Queue: FIFO or standard:1:0|C:Consumer flow:2:0|D:!Dead-letter queue:1:1","e":"P>Q:publish|Q>C:deliver|Q>D:fails too often"}
```

Poison messages end up in the dead-letter queue where you can inspect them, instead of being retried forever.

#### Which Mule version? (quick reference)

| Feature | Applies from |
| --- | --- |
| `Edge` and `LTS` release channels (Edge up to three times a year, LTS for long support), on CloudHub, CloudHub 2.0, Runtime Fabric and Hybrid | Mule 4.5 |
| Java 17 support for running apps | Mule 4.6 |
| `4.6 LTS` | Released February 2024. Standard support ended August 2026, extended support runs to February 2027 |
| `4.9 LTS` | Released February 2025, Java 17 only. Standard support runs to August 2027, extended support to February 2028 |
| `CloudHub 2.0` (Kubernetes-based, replicas, private spaces) | Announced at MuleSoft CONNECT 2022 |

### 2.3 End-to-End API Lifecycle on the Platform


A finished API passes through seven steps, and each step lives in a different platform tool.

> **Imagine:** Building a house. An architect draws the plans, a builder follows them, an inspector checks the work, the family moves in, the address is registered with the town, locks are fitted, and a caretaker keeps watch. Skipping the plans or the inspection is how houses, and integrations, go wrong.

#### The picture: the seven lifecycle steps

```diagram
{"n":"D:Design in Design Center:0:0|I:Implement in Studio with APIKit:1:0|T:Test with MUnit:2:0|Y:Deploy by Runtime Manager or CI/CD:3:0|A:Register via Autodiscovery:3:1|P:Apply policies in API Manager:2:1|M:!Monitor and iterate:1:1","e":"D>I|I>T|T>Y|Y>A|A>P|P>M"}
```

The list below numbers the same steps in order. Notice that the contract is published to Exchange at step 1, before any flow exists.

1. Design the API in Design Center (RAML/OAS) → publish to Exchange.
2. Implement in Studio using APIKit (scaffolds flows from the spec).
3. Test locally with MUnit.
4. Deploy via Runtime Manager or CI/CD (Maven plugin / CLI).
5. Register via API Autodiscovery in API Manager.
6. Apply policies; manage client apps and SLAs.
7. Monitor with Anypoint Monitoring; iterate.

### 2.4 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| Environment confusion | API instances and deployments are scoped per environment, so copying an app to production without updating `env` and the API instance ID breaks Autodiscovery | Use Maven profiles and environment properties |
| Personal credentials in CI/CD | Pipelines break when people leave or change passwords | Use Connected Apps (client credentials grant) with the right scopes |
| Editing a published contract | Consumers of the stable asset break | Publish a new major version such as `/customers/v2` instead of editing in place |

### 2.5 Practice Exercise

Sign up for an Anypoint Platform trial. Create a business group structure: `Acme Corp` → `Retail BG`. Inside it, create three environments (Design, Sandbox, Production). In Design Center, create a blank API specification named `inventory-system-api` using RAML 1.0 with one resource `GET /items`. Enable the mocking service, call the mock with `curl`, and publish version `1.0.0` to Exchange. Confirm you can see it in Exchange under your business group.

---
## Module 3: Mule 4 Architecture & Core Concepts

### 3.1 Learning Objectives

- Describe the Mule Event model: payload, attributes, variables.
- Distinguish between event processors, scopes, routers, and components.
- Explain Mule 4's execution engine and thread pools.
- Understand classloading isolation and domain projects.

### 3.2 The Mule Event

Everything in Mule revolves around a **Mule Event** — the immutable data structure that flows through processors. A Mule Event has three parts:

```
MuleEvent
├── Message
│    ├── Attributes   (metadata: headers, query params, remote address — read-only, type varies per connector)
│    └── Payload      (the body: Object — can be String, JSON, XML, POJO, stream, etc.)
└── Variables         (name → value map you set with set-variable / set-payload-family operations)
```

> **Imagine:** A parcel on a conveyor belt. The label on the outside says where it came from and cannot be rewritten (`attributes`). The contents are what everybody wants (`payload`). Sticky notes you attach for later stations to read are `variables`.

#### The picture: the three parts of a Mule event

```diagram
{"n":"E:!Mule event:0:0|M:Message:1:0|A:Attributes: read-only metadata:2:0|P:Payload: the body:2:1|V:Variables: your own notes:0:1","e":"E>M:carries|M>A:has|M>P:has|E>V:carries"}
```

Only the payload and the variables are yours to change. If you need a different response header, that is configured on the listener, not by editing attributes.

Key rules:

- **Attributes are read-only.** HTTP request attributes (`method`, `headers`, `queryParams`, `requestUri`, `listenerPath`, `remoteAddress`, `localAddress`, `scheme`, `version`) are exposed as a typed object; to change what goes out, you set outbound properties via the connector config (e.g., HTTP Request headers) or a response builder.
- **Payload is the main body.** `set-payload` replaces it. After an HTTP Listener, the payload is the request body.
- **Variables are scoped to the event and flow.** `set-variable` creates `vars.name`. A `flow-ref` passes the whole event, so variables set before the reference are visible inside the referenced flow or sub-flow. Without a `target` variable, changes the referenced flow makes to the payload or variables persist after it returns; with a `target`, the result is stored in that variable and the original payload and variables are left unchanged. Use variables for correlation IDs and derived values that later processors need.

Example flow showing all three:

```xml
<flow name="demo-event-parts">
    <http:listener path="/demo" config-ref="HTTP_Listener_config"/>
    <set-variable variableName="correlationId" value="#[attributes.headers['x-correlation-id'] default uuid()]"/>
    <set-variable variableName="customerTier"
                  value="#[attributes.queryParams.tier default 'STANDARD']"/>
    <set-payload value='#[{"receivedAt": now(), "tier": vars.customerTier}]'/>
    <logger level="INFO" message="#['correlationId=' ++ vars.correlationId ++ ' payload=' ++ payload]"/>
</flow>
```

Note `#[ ... ]` is a **DataWeave 2.0 expression** — Mule 4 uses DataWeave everywhere expressions are allowed (no more MEL from Mule 3).

### 3.3 Event Processors Categories

| Category | Examples |
|---|---|
| Sources (triggers) | HTTP Listener, Scheduler, JMS/AMQ Listener, File on-new-or-modified, VM Listener, Anypoint MQ subscriber |
| Scopes | `<async>`, `<until-successful>`, `<try>`, `<foreach>`, `<parallel-foreach>`, `<batch:job>`, `<cache>`, `<transactional>` |
| Routers | `<choice>`, `<scatter-gather>`, `<first-successful>`, `<round-robin>`, `<split-aggregate>` |
| Components | `<transform>` (set payload/var/session), `<flow-ref>` (call another flow), `<raise-error>`, `<logger>`, `<parse-template>` |
| Connectors | Operations of HTTP, DB, JMS, AMQ, File, FTP, S3, Salesforce, Object Store, VM, Kafka, etc. |

> **Imagine:** A kitchen order slip. The slip enters at the pass (the source), then moves from station to station: a prep cook transforms ingredients (component), the expediter sends it to grill or fryer (router), a timer station wraps a step in a retry (scope), and the delivery person fetches stock from the supplier (connector). Every station gets the same slip and passes it on.

#### The picture: one event through five kinds of processors

```diagram
{"n":"S:Source: HTTP Listener:0:0|T:Component: transform:1:0|R:Router: choice:2:0|C:Connector: DB select:3:0|L:Component: logger:3:1","e":"S>T:event|T>R:event|R>C:when matches|C>L:event"}
```

A flow starts at one source, and the event then travels through components, routers, scopes and connector operations in order.

**`<flow-ref>` vs sub-flow semantics:**
- **Sub-flow (`<sub-flow>`):** no event source; executes *inline* within the caller's thread and event context; exceptions propagate to the caller's error handler.
- **Private flow (`<flow>` without source):** has its own **error handler**, so an error inside it can be handled there instead of by the caller. Mule 4 has no threading settings on a flow.

> **Imagine:** Borrowing a colleague's desk versus sending the work to another office. At the borrowed desk (`sub-flow`) you use the same phone line and report to the same manager. In the other office (private `flow`) the work has its own manager and its own rules for what to do when something goes wrong.

#### The picture: sub-flow versus private flow

```diagram
{"n":"C:Caller flow:0:0|S:Sub-flow: same thread, same error handling:1:0|P:Private flow: own error handling context:1:1","e":"C>S:flow-ref, inline|C>P:flow-ref, own context"}
```

Choose a private flow when the called logic needs its own error handling. Choose a sub-flow for simple reuse of a few processors (it cannot have an error handler).

### 3.4 Execution Engine & Threading

Mule 4 uses a **non-blocking execution engine** with proactor-style thread pools:

- **CPU Light pool** — small (default ≈ 2× cores) for non-blocking tasks: message routing, DataWeave on in-memory data, expression evaluation, non-blocking I/O processing.
- **CPU Intensive pool** — default ≈ cores for compute-heavy work (large transformations, crypto).
- **Blocking (I/O) pool** — for blocking operations (JDBC drivers, JMS, file I/O); sized heuristically, growable (`org.mule.runtime.default.scheduler.poolSize` etc.).
- **Custom pools** — define via `<configuration>`:

```xml
<configuration defaultErrorHandler-ref="global-error-handler">
    <scheduler-pools>
        <scheduler-pool name="myCustomPool" type="CUSTOM" poolSize="16" queueSize="256"/>
    </scheduler-pools>
</configuration>
```

> **Imagine:** A restaurant kitchen with three kinds of staff. Runners handle quick small jobs all day (`CPU Light`). A few chefs with heavy equipment do the big jobs (`CPU Intensive`). A larger crew stands waiting for slow deliveries (`Blocking I/O`). If you make a runner wait at the loading dock, small orders pile up.

#### The picture: three pools for three kinds of work

```diagram
{"n":"E:Event arrives:0:1|L:CPU Light pool: routing, expressions:1:0|I:CPU Intensive pool: heavy transforms, crypto:1:1|B:Blocking pool: JDBC, JMS, file I/O:1:2","e":"E>L:non-blocking work|E>I:compute-heavy work|E>B:blocking work"}
```

The runtime picks the pool from how each operation is declared, so a database `SELECT` lands on the blocking pool and the small CPU Light pool stays free.

Processor scheduling annotations (`@Execution`, `non-blocking`) determine which pool executes an operation. Practical implications:

- Don't block the CPU Light thread with synchronous `Thread.sleep` in custom Java; use non-blocking patterns or run in `<async>`/custom pool.
- Streaming (repeatable vs. non-repeatable) interacts with threading; a non-repeatable stream consumed once is gone.

### 3.5 Streaming

Mule 4 auto-manages streams. Strategies:

- **Repeatable file store stream** — spills to disk; allows re-reading; good for large payloads.
- **Repeatable in-memory stream** — re-read from memory.
- **Non-repeatable stream** — single pass, lowest memory; required for true streaming use cases (e.g., route without buffering).

> **Imagine:** Watching a film. Live TV is `non-repeatable`: you watch it once and it is gone, which costs nothing to store. A recording on disk is `repeatable file store`: rewind as often as you like, but the disk fills up. A short clip kept in your pocket is `repeatable in-memory`: quick to replay, but your pocket is small.

#### The picture: three ways to hold a stream

```diagram
{"n":"P:Payload from a source:0:1|M:Repeatable in-memory: re-read from heap:1:0|F:Repeatable file store: spills to disk:1:1|N:Non-repeatable: single pass, lowest memory:1:2","e":"P>M:small payload|P>F:large payload, re-read|P>N:read once"}
```

Pick non-repeatable only when you will read the payload exactly once, because a second read finds the stream already consumed.

Configure on the connector (e.g., HTTP listener advanced tab) or globally via `<configuration>`:

```xml
<configuration>
    <http:default-streaming-strategy initialBufferSize="256" bufferSizeIncrement="256"
        maxInMemorySize="1024" bufferUnit="KB" />
</configuration>
```

### 3.6 Classloading & Domain Projects

Mule 4 isolates application classloaders: each app loads its own connector JARs; apps cannot see each other's classes. Consequence: sharing configuration (e.g., one HTTP connector config, shared keystores) across apps requires a **Domain project** (`mule-domain-project`), deployed first, referenced via `<domain:name>` in apps, or **shared resources** mechanisms. In CloudHub, you can also use a domain deployed to the same workers.

> **Imagine:** An apartment building. Every flat has a locked door, so neighbours cannot wander into each other's rooms (separate classloaders). Shared things, like the lobby and the front door buzzer, belong to the building (a `domain project`) and every flat uses the same one.

#### The picture: isolated apps, one shared domain

```diagram
{"n":"D:!Domain project: shared HTTP listener config:1:0|A:App A: own classloader:0:1|B:App B: own classloader:2:1","e":"A>D:uses|B>D:uses"}
```

Deploy the domain first, then each app references it. Without a domain, each app must carry its own copy of the shared configuration.

```xml
<!-- domain config: src/main/mule/mule-domain-config.xml -->
<domain:mule-domain xmlns:domain="http://www.mulesoft.org/schema/mule/domain">
    <http:listener-config name="sharedHttpListenerConfig">
        <http:listener-connection host="0.0.0.0" port="8081"/>
    </http:listener-config>
</domain:mule-domain>
```

```xml
<!-- app references it -->
<http:listener config-ref="sharedHttpListenerConfig" path="/orders"/>
```

### 3.7 Application Structure (Maven-based)


A Mule project is a standard Maven project with Mule-specific folders and one descriptor file, `mule-artifact.json`.

> **Imagine:** Packing a suitcase from a checklist. The packing list (`pom.xml`) says what to bring, the airline tag (`mule-artifact.json`) says which rules apply, the clothes are the flows, and the weather-specific outfits are the per-environment config files. Everything goes into one case.

#### The picture: what goes into the application

```diagram
{"n":"P:pom.xml: dependencies and build:0:0|M:mule-artifact.json: minMuleVersion, secure properties:0:1|F:src/main/mule: the flows:1:0|R:src/main/resources: API spec, config per environment:1:1|K:!Deployable Mule application:2:0","e":"P>K:builds|M>K:describes|F>K:packaged|R>K:packaged"}
```

Properties such as `${db.host}` are filled from the yaml file for the environment, which is how one artifact runs unchanged in Sandbox and Production (the file is chosen by a property, shown below).

```
my-app/
├── pom.xml
├── mule-artifact.json          # the application descriptor
└── src/main/
    ├── mule/
    │   ├── global-configs.xml
    │   ├── api.xml             # APIKit scaffolding
    │   └── implementation.xml
    └── resources/
        ├── api/orders-api.raml
        ├── config/dev.yaml / sandbox.yaml / prod.yaml
        └── keystore.jks
```

Anypoint Studio and Anypoint Code Builder generate and maintain `mule-artifact.json`, and the docs say you usually edit it by hand only to troubleshoot a deployment (docs: Application Descriptor Reference). A complete descriptor for an application looks like this:

```json
{
  "name": "orders-api",
  "minMuleVersion": "4.9.0",
  "requiredProduct": "MULE_EE",
  "configs": ["global-configs.xml", "api.xml", "implementation.xml"],
  "redeploymentEnabled": true,
  "secureProperties": ["encryption.key", "db.password"],
  "classLoaderModelLoaderDescriptor": {
    "id": "mule",
    "attributes": { "exportedResources": [] }
  },
  "bundleDescriptorLoader": { "id": "mule", "attributes": {} }
}
```

| Field | What it says |
| --- | --- |
| `name`, `minMuleVersion`, `requiredProduct` | Required. The artifact's name, the minimum Mule runtime feature set it needs (a full `major.minor.patch`), and the product it targets: `MULE` for the Kernel (Community) or `MULE_EE` for the Enterprise runtime |
| `classLoaderModelLoaderDescriptor`, `bundleDescriptorLoader` | Required. How the runtime builds the class loader and finds the Maven coordinates of the artifact. Leave the id as `mule`, which reads the coordinates from the `pom.xml` |
| `configs` | The Mule configuration files that make up the application, so list all of them |
| `secureProperties` | Names of properties whose values Runtime Manager hides (CloudHub 1.0 and hybrid). CloudHub 2.0 ignores it: protect the values on the Properties tab in Runtime Manager |
| `redeploymentEnabled` | Whether the artifact can be redeployed, `true` by default. The two docs pages word this differently (hot redeploy of the artifact, or a redeploy when its configuration files change) |

**`minMuleVersion` is not the runtime you deploy to.** It declares the minimum feature set that the application requires (docs: Understanding minMuleVersion), and it has two effects. The runtime refuses to deploy an application whose `minMuleVersion` is later than itself, and it compares the full `major.minor.patch`, so an application that declares `4.12.2` does not deploy on a `4.12.1` runtime. It also selects feature flags: the runtime keeps switched off any new feature or bug fix that is not backward compatible with the version you declare, so a lower value turns off defaults that came later. Set it to the earliest version whose feature set the application needs, keep the patch at `.0` unless a backported fix needs more, and do not set it to the patch of whatever runtime you scaffolded with. Which runtime the application runs on is a separate choice, made when you deploy.

**Properties** are `${property.name}` placeholders. The runtime resolves them with this precedence (docs: Configuring Properties): deployment properties set in Runtime Manager, then system properties, then environment variables, then the application's own properties (`<configuration-properties file="..."/>` with a YAML or `.properties` file in `src/main/resources`, String values only), then `<global-property>`. To let one artifact choose the file for its environment, make the file name depend on a property:

```xml
<global-property name="env" value="dev"/>
<configuration-properties file="config/${env}.yaml"/>
```

The global property gives `dev` as the default. A deployment property, a system property or an environment variable named `env` overrides it, so Sandbox and Production deploy the same artifact with a different `env`. The docs add that `env` itself cannot be defined inside a configuration properties file.

#### Which Mule version? (quick reference)

| Feature | Applies from |
| --- | --- |
| Java 17 is the maximum Java version for running apps; runtime classes are modularized (JPMS); Java EE libraries removed from the runtime | Mule 4.6 |
| Run apps on Java 8, 11 or 17 | Mule 4.6 to 4.8 |
| Java 17 only (Java 8 and 11 no longer available) | Mule 4.9 |
| Compile a Mule project and its dependencies for Java 17 or lower | Mule 4.9.0 |
| `4.6 LTS` standard support ends / extended support ends | August 2026 / February 2027 |
| `4.9 LTS` standard support ends / extended support ends | August 2027 / February 2028 |

The dates above are from the docs (Java Adoption, and Edge and LTS Releases for Mule). As of December 2026 the 4.6 LTS line is in Extended Support, because its Standard Support ended in August 2026, and 4.9 LTS is the current LTS line. The docs schedule one LTS release a year, around February. Pick the **runtime** that a new application is deployed on from the versions in Standard Support, and check the docs table before you do. That choice is not the same thing as `minMuleVersion`.

### 3.8 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| Mutating attributes to change the response | Attributes are request metadata, so the caller never sees the change | Use the HTTP Listener's Response tab with DataWeave to set response headers |
| Relying on variables set inside `<async>` | The async scope copies the event, so variables set inside are not guaranteed to be visible after it | Pass data explicitly by publishing to VM or MQ |
| Sharing POJOs between apps | Two apps bundling different connector versions cannot share objects and throw `ClassCastException` | Design integrations around serializable payloads (JSON or XML) |

### 3.9 Self-Check

1. What are the three parts of a Mule event and which parts are read-only?
2. When should you use a private flow instead of a sub-flow?
3. Which scheduler pool runs a Database SELECT (a blocking operation) by default?

*(Answers: 1. Message (attributes + payload) and variables; attributes are read-only. 2. When you need independent error handling. 3. The Blocking (I/O) pool.)*

---
## Module 4: API Design & API-First Development

### 4.1 Learning Objectives

- Author a complete RAML 1.0 specification with data types, resource types, traits, and security schemes.
- Convert between RAML and OAS thinking; understand when each is appropriate.
- Use the mocking service, design API fragments, and publish versioned assets to Exchange.
- Scaffolding a Mule implementation with APIKit from the contract.

### 4.2 API-First Workflow


API-first means the contract is written and agreed before any flow exists, and everything else is built from it.

> **Imagine:** Building a bridge from two banks. Both teams agree the blueprint first, then each builds its own side to match. A cardboard model of the bridge lets drivers plan their routes long before the real one opens.

#### The picture: the API-first workflow

```diagram
{"n":"D:Design the contract:0:0|M:Mock it:1:0|P:Publish to Exchange:2:0|I:Implement with APIKit:2:1|G:!Manage in API Manager:1:1","e":"D>M:instant mock|M>P:versioned asset|P>I:scaffold flows|I>G:deploy and govern"}
```

The contract stays the source of truth through all five steps. If the implementation and the contract disagree, the implementation is wrong.

1. **Design** the contract (RAML 1.0 or OAS 3.x) collaboratively in Design Center — the contract is the source of truth.
2. **Mock** it instantly (mocking service) so consumer teams can develop against it before the backend exists.
3. **Publish** to Exchange with a version (`1.0.0`), lifecycle stage, and documentation.
4. **Implement** in Studio via APIKit (auto-scaffolds flows, request validation, error mapping).
5. **Manage** the deployed API in API Manager with Autodiscovery and policies.

### 4.3 Complete RAML 1.0 Example — Orders Process API

```yaml
#%RAML 1.0
title: Orders Process API
version: v1
baseUri: https://mock-server/orders/v1
mediaType: application/json
protocols: [HTTPS]
description: Orchestrates order creation across the order, inventory, and pricing system APIs.

uses:
  traitsLib: exchange_modules/acme/traits-library/1.0.0/traits.raml
  typesLib: exchange_modules/acme/types-library/1.0.0/types.raml

securedBy: [oauth_2_0]

securitySchemes:
  oauth_2_0:
    description: OAuth 2.0 client credentials grant issued by Acme IdP.
    type: OAuth 2.0
    describedBy:
      headers:
        Authorization:
          description: Bearer access token.
          type: string
      responses:
        401:
          description: Token missing, invalid, or expired.
        403:
          description: Token valid but lacks required scope.
    settings:
      accessTokenUri: https://idp.acme.com/oauth/token
      authorizationGrants: [ client_credentials ]
      scopes: [ orders:read, orders:write ]

resourceTypes:
  collection:
    get:
      description: Retrieve a list of <<resourcePathName>>.
      is: [ traitsLib.pageable ]
      responses:
        200:
          body:
            application/json:
              type: <<collectionResponseType>>
    post:
      description: Create a new <<resourcePathName | !singularize>>.
      is: [ traitsLib.hasRequestId ]
      body:
        application/json:
          type: <<createRequestType>>
      responses:
        201:
          body:
            application/json:
              type: <<itemResponseType>>
        400:
          body:
            application/json:
              type: traitsLib.ErrorResponse

/orders:
  type:
    collection:
      collectionResponseType: typesLib.OrderSummary[]
      createRequestType: typesLib.OrderRequest
      itemResponseType: typesLib.Order
  get:
    queryParameters:
      status?:
        enum: [ PENDING, CONFIRMED, SHIPPED, CANCELLED ]
        description: Filter by order lifecycle status.
      customerId?: string
  /{orderId}:
    uriParameters:
      orderId:
        type: string
        pattern: ^ORD-[0-9]{8}$
        description: Order identifier in format ORD-YYYYMMDD.
    get:
      description: Retrieve a single order with line items and totals.
      responses:
        200:
          body:
            application/json:
              type: typesLib.Order
        404:
          body:
            application/json:
              type: traitsLib.ErrorResponse
    /status:
      put:
        description: Transition order to a new lifecycle status (CONFIRMED or CANCELLED).
        body:
          application/json:
            type: typesLib.StatusUpdate
        responses:
          200:
            body:
              application/json:
                type: typesLib.Order
          409:
            body:
              application/json:
                type: traitsLib.ErrorResponse
```

A reusable **fragment — `traits.raml`**:

```yaml
#%RAML 1.0 Library

traits:
  pageable:
    queryParameters:
      offset?:
        type: integer
        default: 0
        minimum: 0
      limit?:
        type: integer
        default: 25
        maximum: 200
    responses:
      200:
        headers:
          X-Total-Count:
            type: integer

  hasRequestId:
    headers:
      X-Request-Id?:
        type: string
        pattern: ^[0-9a-fA-F-]{36}$

  acceptsJsonOnly:
    headers:
      Accept:
        enum: [ application/json ]

types:
  ErrorResponse:
    type: object
    properties:
      error:
        type: object
        properties:
          code: string
          message: string
          correlationId: string
          timestamp: datetime
```

A reusable **fragment — `types.raml`**:

```yaml
#%RAML 1.0 Library

types:
  Address:
    type: object
    properties:
      line1: string
      line2?: string
      city: string
      state: string
      postalCode: string
      country: string

  Money:
    type: object
    properties:
      amount:
        type: number
        minimum: 0
      currency:
        type: string
        enum: [ USD, EUR, GBP ]

  OrderLine:
    type: object
    properties:
      sku: string
      quantity:
        type: integer
        minimum: 1
      unitPrice: Money
      lineTotal: Money

  Order:
    type: object
    properties:
      orderId: string
      customerId: string
      status:
        enum: [ PENDING, CONFIRMED, SHIPPED, CANCELLED ]
      shippingAddress: Address
      lines: OrderLine[]
      subtotal: Money
      tax: Money
      total: Money
      createdAt: datetime

  OrderSummary:
    type: object
    properties:
      orderId: string
      status: string
      total: Money
      createdAt: datetime

  OrderRequest:
    type: object
    properties:
      customerId: string
      shippingAddress: Address
      lines:
        type: array
        minItems: 1
        items: OrderLine

  StatusUpdate:
    type: object
    properties:
      status:
        enum: [ CONFIRMED, CANCELLED ]
```

> **Imagine:** A box of Lego. Standard bricks (`types`) and standard connectors (`traits` and `resource types`) live in a shared box that every model borrows from. The model itself, the API file, only says which pieces it uses.

#### The picture: one API file built from shared pieces

```diagram
{"n":"T:types.raml: Order, Shipment, Error:0:0|R:traits.raml: pageable, hasRequestId:0:1|Q:resource types: collection:0:2|A:!orders-process-api.raml:1:1","e":"T>A:uses|R>A:is|Q>A:type"}
```

Change a trait once in the library and every API that uses it picks up the change at its next version.

Key RAML features exercised above: `uses` to compose libraries, **resource types** (`collection`) parameterized with `<<...>>` including filters (`!singularize`), **traits** (`pageable`, `hasRequestId`), **security schemes**, URI parameter validation via `pattern`, and rich data types with constraints that APIKit will enforce at runtime.

### 4.4 OpenAPI (OAS) Equivalents

OAS 3.x is JSON/YAML-first. Here is a slice of the same contract in OAS 3.0: the `GET /orders` operation, its types and the security scheme. Only a slice, because RAML resource types, traits and overlays have no OAS equivalent (docs: OpenAPI Specification 3.0 Support Release Notes):

```yaml
openapi: 3.0.0
info:
  title: Orders Process API
  version: v1
servers:
  - url: https://mock-server/orders/v1
paths:
  /orders:
    get:
      parameters:
        - name: status
          in: query
          schema: { type: string, enum: [PENDING, CONFIRMED, SHIPPED, CANCELLED] }
      responses:
        '200':
          description: Order list
          content:
            application/json:
              schema: { $ref: '#/components/schemas/OrderList' }
components:
  schemas:
    OrderList:
      type: array
      items: { $ref: '#/components/schemas/OrderSummary' }
    OrderSummary:
      type: object
      properties:
        orderId: { type: string }
        status: { type: string }
        total: { $ref: '#/components/schemas/Money' }
        createdAt: { type: string, format: date-time }
    Money:
      type: object
      required: [amount, currency]
      properties:
        amount: { type: number, minimum: 0 }
        currency: { type: string, enum: [USD, EUR, GBP] }
  securitySchemes:
    oauth_2_0:
      type: oauth2
      flows:
        clientCredentials:
          tokenUrl: https://idp.acme.com/oauth/token
          scopes:
            orders:read: Read orders
            orders:write: Create or update orders
```

> **Imagine:** The same house plan drawn in metric or in imperial. Both describe the same house, and the builder (`APIKit`) can read either. Choose the one your office already uses.

#### The picture: two languages, one implementation path

```diagram
{"n":"R:RAML 1.0: MuleSoft-native, strong reuse:0:0|O:OAS 3.x: broad tooling support:0:1|K:!APIKit scaffolds flows from either:1:0","e":"R>K:reads|O>K:reads"}
```

Design Center can convert between the two, so the choice is about your organisation's standards, not about what Mule can run.

APIkit scaffolds from RAML and from OAS, and from other contract types as well (docs: APIkit). API Designer and Exchange can produce a RAML version of an OAS 3.0 specification and an OAS version of a RAML one, but the docs call the conversion best effort, so review a converted file before you publish it. Anypoint Platform does not convert OAS 3.0 to OAS 2.0. Choose based on organizational standards (RAML is MuleSoft-native and more expressive for reuse; OAS has broader tooling adoption).

### 4.5 The Mocking Service

In Design Center, enable "Mocking service" — it serves a live endpoint like:

```
https://mocksvc.mulesoft.com/mocks/XXXX/orders/v1/orders
```

> **Imagine:** A show flat. Buyers walk through before the building exists, but only if the rooms are furnished. An empty room tells them nothing, and a mock without `examples` is an empty room.

#### The picture: a consumer calls the mock

```sequence
{"p":"C:Consumer team|M:Mocking service|S:Examples in the spec","m":"C>M:GET /orders|M>S:read the example response|S>M:~example order data|M>C:~200 with realistic data"}
```

The consumer team builds against this response today, while the real implementation is still being written.

Add examples to responses (use `examples:` on types or `body: example:`) so the mock returns realistic data. Consumers integrate against the mock immediately, enabling parallel development.

### 4.6 Publishing to Exchange & Consuming Fragments


Fragments and API specs are published as separate Exchange assets, each with its own version.

> **Imagine:** A parts catalogue. A builder does not photocopy a bolt design into every drawing. The drawing cites the part by name and version, so everyone using version 1.0.0 gets the same bolt.

#### The picture: publish fragments and specs separately

```diagram
{"n":"F:Fragment: acme/traits-library 1.0.0:0:0|X:Exchange:1:0|S:API spec: orders-process-api 1.0.0:2:0|L:!Studio caches the fragment locally:1:1","e":"F>X:publish|S>X:publish|X>L:referenced via exchange_modules"}
```

The API spec points at the fragment by path and version, so a new fragment version never changes an API unless you change that path.

- Publish each fragment with its own lifecycle (`acme/traits-library/1.0.0`), then reference via `exchange_modules/acme/traits-library/1.0.0/traits.raml` in the API spec — the fragment is cached locally in Studio (`src/main/resources/api/exchange_modules`).
- Publish the API as an "API Spec" asset with version `1.0.0`; tag it with categories (`orders`, `process-tier`) for discoverability.

### 4.7 APIKit Scaffolding

Import the published API (or a local RAML file) in Studio, then scaffold it: in **Package Explorer** right-click the API file and choose **Mule > Generate flows from Local REST API**, or select **Scaffold Flows From These API Specifications** in the New Mule Project wizard. APIKit generates:

- A **main flow**: an HTTP listener (`/api/*`), the APIKit Router and an `error-handler`.
- One flow per action, resource and content type, named `action:\resource:config-name` (e.g., `get:\orders:orders-process-api-config`; a nested resource continues with backslashes, as in `get:\users\userbyid:api-config`). Each has no source and a mock implementation that you replace with your logic.
- An `api-console` flow that serves interactive docs, with its own listener on `/console/*`.
- The main flow's **error handler**: one `on-error-propagate` for each of `APIKIT:BAD_REQUEST`, `NOT_FOUND`, `METHOD_NOT_ALLOWED`, `NOT_ACCEPTABLE`, `UNSUPPORTED_MEDIA_TYPE` and `NOT_IMPLEMENTED`. Each sets a JSON `message` and the `httpStatus` variable (400, 404, 405, 406, 415, 501), and the listener answers with `vars.httpStatus` (default 200, and 500 for errors).

> **Imagine:** A club doorman with a written list of rules: age, ID, dress code. Anyone who fails is turned away at the door with a clear reason, and the staff inside never have to deal with them.

#### The picture: contract enforcement at the edge

```sequence
{"p":"C:Client|R:APIKit router|F:Your flow","m":"C>R:POST /orders with a bad body|R>C:~400 Bad request|C>R:POST /orders with a valid body|R>F:validated request|F>R:~result|R>C:~201 Created (your flow sets it)"}
```

Messages 1 and 2 never reach your flow. Messages 3 to 6 do, and your flow can assume the request has passed those checks.

Runtime behavior: **APIKit validates** the request payload, headers, query parameters and URI parameters against the spec *before* your flow runs, and rejects a bad request with an `APIKIT:` error that your error handler turns into the response. It does not validate every element of the spec, and it does not check security: API gateway policies do that, before the request reaches the router. If no flow exists for the requested resource, the router answers *not implemented* (`APIKIT:NOT_IMPLEMENTED`). This is contract enforcement at the edge.

### 4.8 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| Spec drift | Renaming an APIKit flow, or the `apikit:config` that its name ends with, breaks the match: the router looks for `action:\resource:config-name` and answers 501 (`APIKIT:NOT_IMPLEMENTED`) when no flow has that name | Keep the flow names in step with the spec and the config name, or map a resource and action to any flow with `apikit:flow-mapping` |
| Missing examples | Mocks without `examples` return empty bodies and block consumer development | Add `examples:` on types or `body: example:` |
| Over-constraining with patterns | Production data violates a strict pattern, such as an over-strict `orderId` | Validate patterns against real data samples early |
| Chaining versions in one asset | A breaking change edited in place breaks existing consumers | Publish `v2` as a separate Exchange version |

### 4.9 Practice Exercise

Extend `orders-process-api`: add `GET /orders/{orderId}/shipments` returning a list of `Shipment` (define `Shipment` in `types.raml` with `carrier`, `trackingNumber`, `status`, `estimatedDelivery`), add the `acceptsJsonOnly` trait to the collection GET, add one realistic JSON example for `Order`, re-publish the spec as `1.1.0`, and verify the mock returns your example.

---
## Module 5: Core Flows, Routing & Scopes

### 5.1 Learning Objectives

- Choose correctly between flow, sub-flow, and private flow.
- Route with `<choice>`, fan out with `<scatter-gather>`, and implement failover with `<first-successful>` and load-spreading with `<round-robin>`.
- Use `<async>`, `<until-successful>`, `<try>`, `<foreach>`, `<parallel-foreach>`, and Batch for different processing semantics.

### 5.2 Flow vs. Sub-flow vs. Private Flow

```xml
<sub-flow name="map-order-subflow">        <!-- inline: caller's thread & error context -->
    <set-payload value="#[payload map (line) -> {...}]"/>
</sub-flow>

<flow name="order-orchestration-flow">      <!-- private: no source, can have its own error handler -->
    <flow-ref name="map-order-subflow"/>
</flow>

<flow name="orders-api-main">               <!-- public: has a source -->
    <http:listener path="/orders" config-ref="HTTP_Listener_config"/>
    <flow-ref name="order-orchestration-flow"/>
</flow>
```

> **Imagine:** Chores at home. Some chores start when the doorbell rings (a `public flow`, started by a source). Some you do yourself in the same room, using the same phone and answering to the same boss (a `sub-flow`). Some you hand to a housekeeper who has their own way of handling problems (a `private flow`).

#### The picture: who starts what, and who handles errors

```diagram
{"n":"S:Source event: HTTP, scheduler:0:0|F:Public flow: started by a source:1:0|B:Sub-flow: reuse, caller owns errors:2:0|P:Private flow: reuse plus own error handling:2:1","e":"S>F:starts|F>B:flow-ref|F>P:flow-ref"}
```

Use `flow-ref` to call either kind. The difference is whose `error-handler` catches a failure inside.

Decision guide:

- **Sub-flow:** pure reuse of steps; no source and no error handler, so the caller handles errors.
- **Private flow:** reuse *plus* its own `<error-handler>`, which sees its errors before the caller's handler does.
- **Public flow:** triggered by a source event.

### 5.3 Choice Router

Evaluates routes in order; first match wins; `<otherwise>` is the fallback.

> **Imagine:** A sorting-office clerk reading the postcode on each letter and dropping it into the first bag that matches. Letters that match no bag go into the "other" bag so nothing is lost.

#### The picture: first match wins

```diagram
{"n":"E:Event in:0:1|A:when route 1 matches:1:0|B:when route 2 matches:1:1|O:otherwise: the fallback:1:2","e":"E>A:checked first|E>B:checked second|E>O:checked last"}
```

Only one route runs. The first `when` that evaluates to true is taken and the rest are skipped, and `otherwise` runs only if none matched.

```xml
<flow name="route-by-channel">
    <http:listener path="/notifications" config-ref="HTTP_Listener_config">
        <http:response statusCode="#[vars.httpStatus default 200]"/>
    </http:listener>
    <choice>
        <when expression="#[attributes.queryParams.channel == 'sms']">
            <flow-ref name="send-sms-subflow"/>
        </when>
        <when expression="#[attributes.queryParams.channel == 'email']">
            <flow-ref name="send-email-subflow"/>
        </when>
        <when expression="#[attributes.queryParams.channel == 'push']">
            <flow-ref name="send-push-subflow"/>
        </when>
        <otherwise>
            <set-payload value='#[{"error": "Unsupported channel"}]'/>
            <set-variable variableName="httpStatus" value="#[400]"/>
        </otherwise>
    </choice>
</flow>
```

### 5.4 Scatter-Gather

Sends the event to **all** routes **in parallel** and aggregates the results into one payload that holds a `Message` object per route, keyed by route position (`0`, `1`, ...). Each route starts from a copy of the event, and the variables a route adds or changes are carried into the aggregated event (details below):

> **Imagine:** Asking three friends to check three shops for the same item at the same moment, and phoning you back with all three answers in the order you asked, however fast each one was.

#### The picture: fan out, then gather in route order

```sequence
{"p":"F:Your flow|S:scatter-gather|A:Customer API|B:Orders API","m":"F>S:event|S>A:copy of the event, route 1|S>B:copy of the event, route 2|A>S:~result 1|B>S:~result 2|S>F:~payload holds 2 messages, keys 0 and 1"}
```

Read the first result with `payload[0].payload`. The routes run in parallel, but the results are always keyed in route order.

**Variables:** every route starts with the same variable values. A variable that exactly one route adds or changes takes that route's value after aggregation; a variable that more than one route sets becomes a list of all the values those routes set. (Verified against the MuleSoft Scatter-Gather page, "Variable Propagation".)

```xml
<scatter-gather doc:name="Enrich from three systems">
    <route>
        <flow-ref name="get-customer-subflow"/>
    </route>
    <route>
        <flow-ref name="get-order-history-subflow"/>
    </route>
    <route>
        <flow-ref name="get-loyalty-subflow"/>
    </route>
</scatter-gather>
<set-payload value="#[
    {
        customer: payload[0].payload,
        orders:   payload[1].payload,
        loyalty:  payload[2].payload
    }
]"/>
```

**Error semantics:** by default a route failure fails the whole scatter-gather (rolled into a `MULE:COMPOSITE_ROUTING` error carrying route errors; its parent is `MULE:ROUTING`, so a handler for either type catches it). Use a `<try>` scope *inside* the failing route with its own error handler to produce a fallback result and keep the aggregate going.

```xml
<route>
    <try>
        <flow-ref name="get-loyalty-subflow"/>
        <error-handler>
            <on-error-continue type="APP:LOYALTY_UNAVAILABLE">
                <set-payload value="#[null]"/>
            </on-error-continue>
        </error-handler>
    </try>
</route>
```

### 5.5 First Successful

Try routes in order. When a route throws an error the router runs the next one, and the first route that *succeeds* provides the result while the remaining routes are skipped (docs: First Successful Router). That makes it a fit for primary/secondary failover:

```xml
<first-successful doc:name="Primary then fallback pricing">
    <route>
        <http:request method="GET" path="/pricing" config-ref="Pricing_Primary_HTTP_Request_config"/>
    </route>
    <route>
        <http:request method="GET" path="/pricing" config-ref="Pricing_Fallback_HTTP_Request_config"/>
    </route>
</first-successful>
```

> **Imagine:** Ringing the main number first. If nobody answers, ring the backup, and stop as soon as someone picks up. You never ring the backup if the main number answered.

#### The picture: failover in order

```diagram
{"n":"E:Event:0:0|P:Route 1: primary service:1:0|S:Route 2: secondary service:2:0|R:!First success is the result:1:1","e":"E>P:try first|P>S:fails, try next|P>R:succeeds|S>R:succeeds"}
```

This is real failover because a route that throws an error hands over to the next one. `round-robin` only alternates between its routes.

Two things to watch:

- **Any error counts.** The router moves on after any error in a route, not only after an outage. `http:request` raises an error for a 404 or a 400 as well as for a dead server, so a legitimate "not found" from the primary would be sent to the fallback too. When a route can fail for a reason that is really an answer, handle that case inside the route.
- **If no route succeeds, the router throws an error.** The docs page does not say which one, so do not write a handler that assumes it is the last route's error. Handle the error types you expect from every route.

### 5.6 Round Robin

Each time the flow reaches the router, exactly one route runs: the first, then the next, and the first again after the last (docs: Round Robin Router). The router keeps track of the previous route and never picks the same route twice in a row. Whatever a route changes in the event (payload, variables, attributes) continues to the processor after the router, and the router can throw `MULE:ROUTING`. The docs describe no health check and no failover in it, so it alternates whether or not a route works (unlike First Successful).

> **Imagine:** A dealer handing out cards one at a time around the table. Each player gets the next card whether or not they are ready for it.

#### The picture: one route per event, in turn

```diagram
{"n":"R:round-robin router:0:1|A:Route A: events 1, 3, 5:1:0|B:Route B: events 2, 4, 6:1:1","e":"R>A:odd events|R>B:even events"}
```

Each event goes to exactly one route, in turn. The docs describe no check of whether that route is healthy.

### 5.7 Async Scope

Processes the enclosed scope **without blocking** the main flow (fire-and-forget):

```xml
<async doc:name="Audit asynchronously">
    <logger level="INFO" message="#['AUDIT ' ++ correlationId]"/>
    <http:request method="POST" path="/audit" config-ref="Audit_HTTP_Request_config"/>
</async>
```

> **Imagine:** Dropping a postcard in the box and walking away. You do not wait to see it delivered, and if it gets lost the post office tells nobody at your front door.

#### The picture: the response does not wait for the async scope

```sequence
{"p":"C:Caller|M:Main flow|A:Async scope","m":"C>M:request|M>A:copy of the event|M>C:~response now, without waiting|A>A:side effect runs on another thread"}
```

Message 3 is sent before message 4 finishes. That is why an error inside the scope can never become the caller's response.

The main flow does not wait. An error inside the scope is logged and never reaches the flow's error handler, so put a `try` scope inside if you need to react to it. Use async for side effects (logging, metrics) only, never for things the response depends on.

### 5.8 Until Successful

Retries an operation until it succeeds or max attempts are exhausted, with a delay between attempts:

```xml
<until-successful maxRetries="5" millisBetweenRetries="2000">
    <http:request method="POST" path="/payments" config-ref="Payments_HTTP_Request_config"/>
</until-successful>
```

> **Imagine:** Redialling a busy number every two seconds. After the first call you redial up to five more times, then give up and tell somebody. You keep the same number and the same message every time.

#### The picture: retry with a fixed delay

```sequence
{"p":"F:Your flow|U:until-successful|P:Payment service","m":"F>U:event|U>P:attempt 1|P>U:~fails|U>P:attempt 2 after the delay|P>U:~succeeds|U>F:~continue with the result"}
```

`maxRetries` counts the retries, so `5` means up to six attempts. If the last one fails, the scope raises `MULE:RETRY_EXHAUSTED` and your error handler takes over.

`millisBetweenRetries` is the minimum wait between attempts (default 60000, one minute). Each retry runs **all** the processors in the scope again, starting with the variables that existed before the scope, so make sure that repeating them is safe.

### 5.9 Try Scope

Gives any block its own error handler *and* can demarcate transactions:

```xml
<try transactionalAction="ALWAYS_BEGIN" transactionType="LOCAL">
    <db:update config-ref="Database_Config">...</db:update>
    <db:insert config-ref="Database_Config">...</db:insert>
    <error-handler>
        <on-error-propagate type="DB:QUERY_EXECUTION">
            <logger level="ERROR" message="Order update failed, transaction rolled back"/>
        </on-error-propagate>
    </error-handler>
</try>
```

> **Imagine:** A safety net under one trapeze act. If the performer falls, the net catches them locally and the rest of the show goes on. A different act has a different net, or relies on the big one stretched under the whole circus.

#### The picture: a local error handler

```diagram
{"n":"F:Flow:0:0|T:try scope: block with its own error handler:1:0|H:on-error-continue: recover locally:2:0|P:on-error-propagate: error goes up:2:1","e":"F>T:event|T>H:error handled here|T>P:error rethrown"}
```

With `on-error-continue` the flow carries on after the scope. With `on-error-propagate` the error continues to the next handler up.

A `LOCAL` transaction covers **one resource**: every operation in it must use the same connector configuration, as the two database operations above do. To commit a database change and a JMS message together you need an **XA** transaction (see the messaging lesson in Module 7).

### 5.10 ForEach vs Parallel-ForEach vs Batch

**ForEach:** iterates sequentially; payload becomes one item per iteration; the final payload is the *original* payload (processors inside see items). Use for ordered, dependent processing.

```xml
<foreach collection="#[payload.lines]" batchSize="50">
    <set-variable variableName="line" value="#[payload]"/>
    <http:request method="POST" path="/inventory/reserve" config-ref="Inventory_HTTP_Request_config">
        <http:body>#[{sku: vars.line.sku, qty: vars.line.quantity}]</http:body>
    </http:request>
</foreach>
```

> **Imagine:** Ticking items off a shopping list with a pen, one at a time and in order. When you finish, the list is exactly as it was handed to you.

#### The picture: foreach, one after another

```diagram
{"n":"L:Payload: a list of items:0:0|I1:Item 1:1:0|I2:Item 2:2:0|I3:Item 3:3:0|R:!Original payload after the loop:3:1","e":"L>I1:start|I1>I2:then|I2>I3:then|I3>R:done"}
```

Each iteration sees one item, and the payload after the scope is the original one.

**Parallel-ForEach:** same as foreach but concurrent with a configurable `maxConcurrency`; the aggregate payload is an array of item results (order preserved). Note: shared mutable `vars` across threads need care — avoid writing the same variable from parallel threads.

> **Imagine:** Three cashiers serving three customers at once. It is faster, but if all three scribble on the same notepad (a shared `vars` entry) they overwrite each other.

#### The picture: parallel-foreach

```diagram
{"n":"L:Array of items:0:1|A:Item 1 on thread A:1:0|B:Item 2 on thread B:1:1|C:Item 3 on thread C:1:2|R:!Array of results, order preserved:2:1","e":"L>A:maxConcurrency limits how many run at once|L>B:|L>C:|A>R:|B>R:|C>R:"}
```

The results come back as an array in the original order, even if item 3 finished first.

**Batch Job:** for *large* volumes (thousands to millions) with chunked processing, three phases (Load and Dispatch, Process, On Complete, which reports statistics), and built-in failure handling:

```xml
<batch:job jobName="sync-customers-batch" maxFailedRecords="10">
    <batch:process-records>
        <batch:step name="validate">
            <choice>
                <when expression="#[payload.email == null]">
                    <set-variable variableName="valid" value="#[false]"/>
                </when>
                <otherwise>
                    <set-variable variableName="valid" value="#[true]"/>
                </otherwise>
            </choice>
        </batch:step>
        <batch:step name="push-to-crm" acceptExpression="#[vars.valid == true]">
            <salesforce:create config-ref="Salesforce_Config" type="Contact">
                <salesforce:records>#[ [{ Name: payload.name, Email: payload.email }] ]</salesforce:records>
            </salesforce:create>
        </batch:step>
        <batch:step name="report-failures" acceptPolicy="ONLY_FAILURES">
            <logger level="WARN" message="#['Could not sync a record: ' ++ Batch::getLastError().description]"/>
        </batch:step>
    </batch:process-records>
    <batch:on-complete>
        <logger level="INFO" message="#['Batch finished: loaded=' ++ (payload.loadedRecords as String) ++ ' failed=' ++ (payload.failedRecords as String) ++ ' processed=' ++ (payload.processedRecords as String)]"/>
    </batch:on-complete>
</batch:job>
```

Mule splits the input into **records**, queues them, and hands them to the steps in blocks of `blockSize` (100 by default). Each step decides which records it takes:

| `acceptPolicy` | The step takes |
| --- | --- |
| `NO_FAILURES` (the default) | only records that have not failed in an earlier step |
| `ONLY_FAILURES` | only records that failed in an earlier step, to report or repair them |
| `ALL` | every record |

`acceptExpression` is checked after the policy and must return `true` for the record to be taken. (Mule 3's `filter-expression`, `recordVars` and `batch:commit` became `acceptExpression`, plain `vars` and `batch:aggregator`.) Things the docs stress:

- **The job runs asynchronously.** The flow carries on, and may finish before the job does. Each record gets a copy of the variables the flow had when the job started; changes made while processing stay with that record and do not reach the flow or `on-complete`. `batchJobInstanceId` is available in every step and in `on-complete`, and attributes are not available inside the job.
- **`maxFailedRecords` defaults to `0`:** the job stops at the first failed record (instance status `FAILED_PROCESS_RECORDS`) and runs `on-complete`. `-1` never stops. Pick the number on purpose.
- **The input must be something Mule can split**, such as a JSON array. A String payload fails the whole event with `MULE:EXPRESSION` ("Expecting Array or Object but got String").
- **`on-complete` receives a report** as its payload: `batchJobInstanceId`, `totalRecords`, `loadedRecords`, `processedRecords`, `successfulRecords`, `failedRecords` and `elapsedTimeInMillis`.
- **Inside a step** `Batch::isFailedRecord()`, `Batch::isSuccessfulRecord()`, `Batch::getLastError()`, `Batch::getFirstError()`, `Batch::getStepErrors()` and `Batch::failureErrorForStep('name')` tell you whether and why the record failed.
- **A `batch:aggregator`** with `size` hands a step arrays of that many records (for a bulk insert); with `streaming` it hands over all of them. Set `size` or `streaming`, never both.

> **Try it in the lab:** the **Batch job: import a CSV and keep the rejects** lab turns a CSV import that fails on one bad row into a batch job that imports the good rows, writes the bad ones to `rejects.csv`, and logs the report counts.

> **Imagine:** A postal sorting centre. Millions of parcels are loaded onto a belt, processed in stages by groups, failures are set aside for a special desk, and a final report says how many were delivered and how many were not.

#### The picture: a batch job

```diagram
{"n":"L:Load phase: records into the queue:0:0|P:Process phase: steps over record groups:1:0|F:Step for failed records: ONLY_FAILURES:1:1|C:!onComplete: statistics:2:0","e":"L>P:records|P>F:a record fails|P>C:all done|F>C:all done"}
```

Use a batch job to sync data in volume. It is not meant for answering an API request that is waiting for a response.

### 5.11 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| Assuming the payload shape after scatter-gather | The payload holds a `Message` per route (keys `0`, `1`, ...), not your data | Access results as `payload[N].payload` |
| Using `<async>` for required work | The response cannot wait for it, and its errors never reach the caller | Use request-reply (VM or HTTP) when the response needs the result |
| Using round-robin for failover | It takes the next route in turn, not the next route that works, and the docs describe no failover in it | Use First Successful |
| Using batch for request-reply | Batch is designed to trigger data-sync jobs, not synchronous API processing | Keep batch for volume jobs and answer API calls with ordinary flows |
| Expecting `vars` set inside parallel-foreach to survive | Each route gets its own copy, and new or changed variables are gone after the scope | Return the values in each route's payload and read them from the result |

### 5.12 Self-Check

1. After `<scatter-gather>` with 2 routes, what does the payload hold and how do you read the first route's result?
2. Which scope retries a failing HTTP call with a fixed delay?
3. Why does an exception inside `<async>` not reach the caller's error handler?

*(Answers: 1. One `Message` per route, keyed `0`, `1`, ...; `payload[0].payload`. 2. `<until-successful>`. 3. Async runs on a different thread with its own exception handling.)*

---
## Module 6: DataWeave 2.0 Mastery

### 6.1 Learning Objectives

- Read and write DataWeave in all its contexts (transform, expressions, body/headers builders).
- Master selectors, functions, higher-order functions, pattern matching, and modules.
- Transform JSON ↔ XML ↔ CSV ↔ Java objects with full type control.
- Apply performance and correctness best practices.

### 6.2 Where DataWeave Lives


DataWeave is the one expression language in Mule 4, so you meet it in many more places than the Transform Message processor.

> **Imagine:** A universal translator that also works as a calculator. The same language is spoken at every counter in the building: reception, accounts, shipping and the post room. You learn it once and use it everywhere.

#### The picture: one language in six places

```diagram
{"n":"T:Transform Message: full scripts:0:0|E:Expressions with #[...]:0:1|C:Connector paths, headers, query params:0:2|Q:Conditions and the logger:2:0|M:MUnit assertions:2:1|D:!DataWeave 2.0:1:1","e":"T>D:script|E>D:inline|C>D:parameters|Q>D:conditions|M>D:expected values"}
```

Wherever Mule 4 accepts an expression it is DataWeave, and the output format comes from the context the expression runs in.

| Context | Example |
|---|---|
| Transform Message processor | full multi-line script defining output |
| Expression `#[...]` | `<set-payload value="#[payload.name]"/>` |
| HTTP/connector params | `path="#['/customers/' ++ vars.id]"`, headers, query params |
| Foreach/choice conditions | `#[payload.amount > 1000]` |
| Logger | `#[payload]` |
| MUnit assertions | expected value expressions |

Output format comes from the target context: Transform sets the MIME type (e.g., `application/json`); `set-payload` with a string keeps `text/plain` unless you add `output application/json --- ...`.

#### Which Mule version? (quick reference)

| Feature | Applies from |
| --- | --- |
| DataWeave 2.6 is bundled with Mule 4.6 (`2.6.0` shipped with `4.6.0`, and patch releases raise it, for example `2.6.27` with `4.6.31`) | Mule 4.6 |
| Scripts keep the `%dw 2.0` header: it names the language, not the engine release | All Mule 4 versions |
| Java 17 support in the DataWeave Java format | DataWeave 2.6.0, Mule 4.6 |

### 6.3 Syntax Fundamentals

```dataweave
%dw 2.0
output application/json

var input = {
  "customer": { "id": "C-1001", "name": "Ada Lovelace", "vip": true },
  "orders": [
    { "id": "O-1", "total": 199.99, "currency": "USD" },
    { "id": "O-2", "total": 55.50,  "currency": "EUR" }
  ]
}

---
{
  customerId: input.customer.id,
  displayName: upper(input.customer.name),
  isVip: input.customer.vip,
  orderCount: sizeOf(input.orders),
  grandTotal: sum(input.orders map $.total)
}
```

> **Imagine:** A recipe card. The ingredients and the equipment you need are listed at the top. A line is drawn. Under it is the finished dish, described in one go.

#### The picture: header, separator, body

```diagram
{"n":"H:Header: %dw version, output, vars, functions:0:0|S:--- separator:1:0|B:Body: the output expression:2:0|O:!Result in the chosen output format:3:0","e":"H>S|S>B|B>O:evaluated"}
```

Everything above the three dashes prepares things. Everything below them is a single expression that produces the output.

Core facts:

- Body after `---` is the output expression; everything is an expression.
- `var name = value` defines variables (order matters — no forward references).
- Object construction: `{ key: value, "complex key": value }`.
- Arrays: `[1, 2, 3]`, and range `[1 to 5]`.
- Field access: `.name` for one value, `.*name` for every matching value as an array, `[(expression)]` for a key that is worked out at run time, and `$.field` shorthand inside functions.
- There is no `? :` operator. `if (test) a else b` is the conditional, and every `if` needs its `else`. To leave a field out altogether, write it as a conditional element: `{ (errorCode: vars.err.code) if (vars.err != null) }`.
- Coercion: `payload as String`, `"42" as Number`, `payload as Date {format: "yyyy-MM-dd"}`.

### 6.4 Selectors Deep Dive

```dataweave
%dw 2.0
output application/json
var doc = {
  "store": {
    "book": [
      { "title": "A", "price": 10, "tags": ["x","y"] },
      { "title": "B", "price": 20, "tags": ["z"] }
    ]
  }
}
---
{
  single:        doc.store.book[0].title,        // "A"
  multi:         doc.store.book.title,           // ["A","B"]  (multi-value selector)
  filter:        doc.store.book[?($.price > 15)], // book B object
  index:         doc.store.book[-1],              // last element
  navigation:    doc.store.*book[0].*tags[0],    // "x"
  defaulting:    doc.missingField default "N/A"
}
```

Key selectors: `.` single value; `.*` multi-value (returns array); `[?()]` filter selector; `[n]` index; `..` descendants search.

> **Imagine:** A filing cabinet. You can ask for one folder by its label, every folder with the same label, the third folder in a drawer, only the folders with a red tab, or search every drawer for anything that matches.

#### The picture: five ways to reach into a payload

```diagram
{"n":"P:payload:0:1|A:. one single value:1:0|B:.* all matching values as an array:1:1|C:[?()] keep elements that match a test:1:2|D:.. search every level:1:3","e":"P>A:|P>B:|P>C:|P>D:"}
```

Choose the narrowest selector that works. The descendant selector `..` reads the whole document, so use it on small ones.

### 6.5 Higher-Order Functions: map, filter, reduce, pluck, groupBy

```dataweave
%dw 2.0
output application/json

var lines = [
  { "sku": "A1", "qty": 2, "price": 10.0 },
  { "sku": "B2", "qty": 1, "price": 5.5 },
  { "sku": "A1", "qty": 3, "price": 10.0 }
]
---
{
  // map: transform each element (index available as $$)
  priced: lines map (line, idx) -> {
    lineNo: idx + 1,
    sku: line.sku,
    lineTotal: line.qty * line.price
  },

  // filter: keep matching elements
  cheapLines: lines filter ($.price < 10),

  // reduce: fold to single value (acc, item)
  orderTotal: lines reduce ((line, acc = 0) -> acc + line.qty * line.price),

  // pluck: turn object values into array
  objectToArray: { a: 1, b: 2 } pluck { key: $$, value: $ },

  // groupBy: partition into object keyed by function result
  groupedBySku: lines groupBy $.sku
}
```

> **Imagine:** A factory line. One station throws out the bad items (`filter`), the next stamps each remaining item (`map`), another packs everything into a single box (`reduce`), and a sorting station puts items into bins by label (`groupBy`).

#### The picture: a pipeline of higher-order functions

```diagram
{"n":"L:Array of orders:0:0|F:filter: keep matching items:1:0|M:map: reshape each item:2:0|R:reduce: fold into one value:3:0|G:groupBy: bins by key:2:1","e":"L>F:|F>M:|M>R:|M>G:or"}
```

Filtering before mapping means the later stations handle less data.

Also essential, built in: `orderBy`, `distinctBy`, `flatMap`, `flatten`, `splitBy`, `joinBy`, `zip`, `unzip`, `sum`, `min`, `max`, `avg`, `sizeOf`, `isEmpty`, `trim`, `lower`, `upper`, `replace`, `mod`, `abs`, `round`, `ceil`, `floor`, `uuid`, `now`, and `++` to join two arrays. Some need an import: `splitWhere`, `take`, `takeWhile` and `drop` from `dw::core::Arrays`; `capitalize` and `substring` from `dw::core::Strings`.

### 6.6 Pattern Matching (match...case)

```dataweave
%dw 2.0
output application/json
fun statusLabel(s) = s match {
  case "PENDING"   -> "Awaiting payment"
  case "CONFIRMED" -> "Being prepared"
  case "SHIPPED"   -> "On the way"
  case s if (s startsWith "CANCEL") -> "Cancelled order"
  else -> "Unknown status: " ++ s
}
---
{
  label: statusLabel("SHIPPED"),
  numberType: 42 match {
    case n if (n mod 2 == 0) -> "even"
    else -> "odd"
  }
}
```

Guarded cases and literal matching give readable business rules without nested ternaries.

> **Imagine:** A railway signal box. The type of train decides which track it takes, the first rule that fits sets the points, and one last track is kept for everything unexpected.

#### The picture: cases are tried in order

```diagram
{"n":"V:Value to match:0:1|A:case: literal or pattern, tried first:1:0|B:case with an if guard:1:1|D:else: the default:1:2","e":"V>A:first|V>B:next|V>D:otherwise"}
```

Guards let you write business rules in a readable list instead of nested ternaries.

### 6.7 Functions & Recursion

```dataweave
%dw 2.0
output application/json

fun factorial(n: Number): Number =
  if (n <= 1) 1 else n * factorial(n - 1)

fun paginate(items: Array, page: Number, size: Number) = do {
  var start = (page - 1) * size
  ---
  {
    page: page,
    size: size,
    total: sizeOf(items),
    items: items[start to (start + size - 1)] default []
  }
}

fun cents(amount: Number): Number = round(amount * 100)
---
{ fact5: factorial(5), centsValue: cents(19.995) }
```

Define functions in the header section (before `---`), optionally typed. `do { var ... --- expr }` creates local scopes.

> **Imagine:** A set of Russian dolls. You open one doll and find a smaller copy of the same doll inside, and you stop when you reach the smallest. A recursive function calls a smaller version of itself until it hits that smallest case.

#### The picture: a recursive function

```diagram
{"n":"F:factorial(n):0:0|B:Base case: n is 1 or less, answer 1:1:0|R:Recursive case: n times factorial(n - 1):1:1","e":"F>B:n <= 1|F>R:otherwise|R>F:calls itself"}
```

Every recursive function needs a base case, or it never stops. For simple loops over arrays prefer `map` and `reduce`.

### 6.8 Modules: Importing & Namespaces

DataWeave ships with modules. `dw::Core` is imported for you; others must be imported, for example `dw::core::Arrays`, `dw::core::Strings`, `dw::util::Values`, `dw::util::Tree`, `dw::Crypto` and `dw::Runtime`. You can also write your own in a `modules/` folder.

```dataweave
%dw 2.0
output application/json
import dw::Crypto
import sumBySku from modules::OrderUtils
---
{
  hash: Crypto::MD5("secret" as Binary),   // MD5 takes binary input
  totals: sumBySku(payload.lines)
}
```

> **Imagine:** A shared toolbox in a company cupboard. Nobody buys their own hammer for each job. The job sheet lists the tools it needs at the top, and you borrow them.

#### The picture: write once, import everywhere

```diagram
{"n":"M:OrderUtils.dwl in the modules folder:0:0|I:import in your script header:1:0|S:!Call the function in the body:2:0","e":"M>I:imported|I>S:used"}
```

The same module can be used by every transform in the project, and a fix to it reaches all of them.

And a custom module `src/main/resources/modules/OrderUtils.dwl`:

```dataweave
%dw 2.0
fun sumBySku(lines) =
  (lines groupBy $.sku) mapObject ((grouped, sku) ->
    (sku): grouped reduce ((l, acc = 0) -> acc + l.qty * l.price)
  )
```

### 6.9 Working with Dates & Times

```dataweave
%dw 2.0
output application/json
---
{
  now: now(),                                  // DateTime
  today: now() as Date,                        // date part only
  plusDays: now() + |P3D|,                       // period arithmetic
  plusTime: now() + |PT2H30M|,
  parseDate: "2026-12-02" as Date {format: "yyyy-MM-dd"},
  formatOut: (now() as String {format: "dd MMM yyyy HH:mm:ss"}),
  epoch: now() as Number {unit: "milliseconds"},
  fromEpoch: 1762032000000 as DateTime {unit: "milliseconds", format: "yyyy-MM-dd'T'HH:mm:ss"},
  weekday: now().dayOfWeek
}
```

Types: `Date`, `Time`, `DateTime`, `LocalDateTime`, `LocalTime`, `Period`, `TimeZone`. Period literals: `|P1Y2M3D|`, `|PT4H30M|`.

> **Imagine:** Calendars and clocks. A `Date` is a calendar page, a `Time` is a clock face, a `LocalDateTime` is both with no country attached, and a `DateTime` adds a time zone. A `Period` is just a length of time, like "two weeks and a day".

#### The picture: how the date and time types build up

```diagram
{"n":"D:Date:0:0|T:Time:0:1|L:LocalDateTime: date and time, no zone:1:0|Z:DateTime: date, time and zone:2:0|P:Period: a length of time:2:1","e":"D>L:add a time|T>L:add a date|L>Z:add a zone|P>Z:added or subtracted"}
```

Be explicit about the zone when you cross systems, because a `LocalDateTime` means different instants in different places.

### 6.10 JSON ↔ XML ↔ CSV Transformations

**JSON to XML:**

```dataweave
%dw 2.0
output application/xml
---
{
  order: {
    orderId: payload.orderId,
    (lines: { line: payload.lines map {
      sku: $.sku,
      qty: $.qty,
      price: $.price as String
    }}) if (sizeOf(payload.lines) > 0)
  }
}
```

> **Imagine:** Translating between three languages. JSON is brackets, XML is tags and CSV is rows in a table. The meaning stays the same and only the writing changes, and the translator (DataWeave) needs to know which language to write.

#### The picture: one input, different output formats

```diagram
{"n":"J:JSON object or array:0:0|D:DataWeave script: the output line picks the language:1:0|X:XML: tags and attributes:2:0|C:CSV: header row and data rows:2:1","e":"J>D:input|D>X:output application/xml|D>C:output application/csv"}
```

Check the output directive first when a result looks wrong, because the same expression gives very different text in each format.

XML specifics: single-child objects become elements; arrays must be wrapped in a parent element (`line: payload.lines map ...` produces repeated `<line>` elements under `<lines>`); attributes are written after the key in parentheses, for example `order @(id: o.id): {...}`; repeated elements of different shapes require consistent naming. Numbers/strings in XML are always strings — coerce explicitly (`as Number`) on the way in.

**CSV handling:**

```dataweave
%dw 2.0
output application/csv header=true, headerLineNumber=0
---
payload.orders map {
  order_id: $.id,
  customer: $.customerId,
  total: $.total.amount,
  currency: $.total.currency
}
```

Reading CSV input: `input payload application/csv` with `header=true` gives an array of objects keyed by column names. Large CSV: set the reader property `streaming=true` on the input (for example `outputMimeType="application/csv; streaming=true; header=true"` on the file read) and read the rows in order. To stream the output, the writer property is `deferred=true`.

**JSON to flattened CSV with nested data:**

```dataweave
%dw 2.0
output application/csv header=true
---
payload map (o) -> {
  orderId: o.orderId,
  status: o.status,
  totalAmount: o.total.amount,
  totalCurrency: o.total.currency,
  lineCount: sizeOf(o.lines default []),
  skuList: o.lines map $.sku joinBy ";"
}
```

### 6.11 Multi-Output & Dynamic Keys

```dataweave
%dw 2.0
output application/json
---
(payload mapObject ((v, k) -> { (upper(k)): v }))           // dynamic keys via (expr)
```

`(keyExpr): value` — wrapping the key in parentheses evaluates it. Combine with `mapObject` to reshape arbitrary payloads.

> **Imagine:** A label printer that reads its text from a list instead of using pre-printed names. The label for each item is worked out when it is printed, not decided in advance.

#### The picture: computed keys

```diagram
{"n":"I:Input object:0:0|M:mapObject with value and key:1:0|K:(keyExpr): value computes the key:2:0|O:!Output with computed keys:3:0","e":"I>M:each pair|M>K:build|K>O:result"}
```

Parentheses around the key make DataWeave evaluate it instead of treating it as plain text.

### 6.12 Error Handling & Null Safety in DataWeave

```dataweave
%dw 2.0
output application/json
import try from dw::Runtime
---
{
  safe1: payload.a.b.c default null,                      // default for null/missing
  hasC: payload.a.b.c?,                                   // true or false: is the key there?
  safe3: (payload.items filter ($.qty > 0)) default [],    // collections with fallback
  coalesce: payload.nick default payload.name default "Anonymous",
  attempt: try(() -> payload.qty as Number)               // { success, result } or { success, error }
}
```

`default` swallows `null` and absent; it does not catch coercion errors — wrap risky coercions in `try()` or validate first.

> **Imagine:** A spare tyre fixes a flat, but it cannot fix a missing engine. `default` is the spare tyre for `null` and absent values. A coercion error needs a mechanic who checks first, which is `try()` or validation.

#### The picture: which tool catches which problem

```diagram
{"n":"X:Risky expression:0:1|N:null or absent value:1:0|C:Cannot coerce error:1:1|D:default supplies a fallback:2:0|T:try or validate first:2:1","e":"X>N:may produce|X>C:may produce|N>D:caught by|C>T:needs"}
```

Use `default` for missing data and `try()` for values that might not convert.

### 6.13 Performance Tips


Most DataWeave slowness comes from touching more data than the output needs.

> **Imagine:** Packing for a trip. You throw out what you will not wear before you fold anything, instead of folding everything and then throwing half of it away.

#### The picture: shrink the data early

```diagram
{"n":"A:Big input:0:0|F:filter first: fewer items:1:0|M:then map: less work:2:0|O:!Smaller output, streamed if huge:3:0","e":"A>F:|F>M:|M>O:"}
```

The same idea applies to selectors: a precise path is cheaper than searching every level.

- Reuse `var` results instead of recomputing the same deep path repeatedly.
- Filter *before* map to shrink data.
- For huge payloads, stream: `streaming=true` is set on the **reader** of the input and `deferred=true` on the writer of the output. Both work best when the script goes through the records once, in order.
- Avoid `..` descendant selectors on massive documents — they traverse everything.
- Prefer `mapObject`/`filterObject` over object→array→object conversions when the shape stays an object.
- Cache external lookups in variables; do not call HTTP from DataWeave (impossible) — do it in the flow and pass data in.

### 6.14 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| "Cannot coerce" errors | JSON numbers arrive as strings | Coerce explicitly: `payload.qty as Number` |
| Treating null and missing as the same | `payload.x == null` differs from an absent key depending on the parser | Use `default` for a fallback and `payload.x?` to test that the key is there |
| XML attribute access by child name | Attributes and child elements are different things | Attributes live under `payload.order.@orderId`, child elements under `payload.order.orderId` |
| CSV output losing columns | Rows that emit different keys produce a ragged table | Make every row emit the same keys, or use `header=true` with a canonical header (map over `keysOf(first)`) |
| Money with too many decimals | A calculation can give more decimals than the currency has | Round on purpose, for example `round(x * 100) / 100`, or `decimalRound` from `dw::util::Math` |

### 6.15 Self-Check

1. Given `payload.items` (array), produce the total of `(qty * price)` in one expression using `reduce`.
2. Write DataWeave that outputs XML `<orders><order id="O1">...</order></orders>` with `id` as an attribute and a nested repeated `<line>` element.
3. What is the difference between `.*` selector and `filter`?

*(Answers: 1. `payload.items reduce ((i, acc=0) -> acc + i.qty*i.price)`. 2. `{ orders: { (payload map (o) -> { order @(id: o.id): { (o.lines map (l) -> { line: l.sku }) } }) } }` with `output application/xml`. 3. `.*` selects values of matching keys across siblings; `filter [?()]` keeps array elements matching a predicate.)*

---
## Module 7: Connectors & External Systems

### 7.1 Learning Objectives

- Configure HTTP Listener/Request with dynamic targets, auth, and connection management.
- Use the Database connector with parameterized queries (no injection, no string concatenation).
- Integrate File, FTP/SFTP for polling and writing.
- Choose and configure JMS / Anypoint MQ / Kafka for messaging patterns.
- Persist state with Object Store v2.

### 7.2 HTTP Listener & Request

**Listener** (inbound) — accepts requests:

```xml
<http:listener-config name="HTTP_Listener_config">
    <http:listener-connection host="0.0.0.0" port="8081"/>
</http:listener-config>

<flow name="orders-experience-api">
    <http:listener config-ref="HTTP_Listener_config" path="/api/v1/orders/{orderId}"
                   allowedMethods="GET" responseStreamingMode="AUTO">
        <http:response statusCode="#[vars.httpStatus default 200]">
            <http:headers>#[{'X-Correlation-Id': vars.correlationId}]</http:headers>
        </http:response>
        <http:error-response statusCode="#[vars.httpErrorStatus default 500]">
            <http:body>#[{error: error.description}]</http:body>
        </http:error-response>
    </http:listener>
</flow>
```

Reading request data in DataWeave: `attributes.method`, `attributes.headers['x-api-key']`, `attributes.queryParams.page`, `attributes.uriParams.orderId`, `attributes.requestUri`.

**Request** (outbound) — calling other APIs:

```xml
<http:request-config name="Orders_System_API_Config">
    <http:request-connection host="${orders.system.host}" port="${orders.system.port}"
                               protocol="HTTPS" connectionIdleTimeout="30000">
        <http:authentication>
            <oauth:client-credentials-grant-type
                tokenUrl="${idp.tokenUrl}"
                clientId="${secure::orders.clientId}"
                clientSecret="${secure::orders.clientSecret}"/>
        </http:authentication>
        <http:default-headers>
            <http:default-header key="X-Correlation-Id" value="#[vars.correlationId]"/>
            <http:default-header key="Accept" value="application/json"/>
        </http:default-headers>
    </http:request-connection>
</http:request-config>

<http:request config-ref="Orders_System_API_Config" method="GET"
              path="/orders/{orderId}" responseTimeout="10000">
    <http:uri-params>#[{orderId: vars.orderId}]</http:uri-params>
    <http:query-params>#[{include: 'lines,tax'}]</http:query-params>
</http:request>
```

Connection management: tune `maxConnections` (default −1 = unlimited) and `connectionIdleTimeout`; for high-throughput fan-out set `responseTimeout` and use retries via `<until-successful>` or the connector's built-in reconnection strategy:

```xml
<http:reconnection>
    <http:reconnect-forever frequency="2000"/>
</http:reconnection>
```

Never concatenate user input into `path` — use `uri-params`/`query-params`; the connector encodes them.

> **Imagine:** A reception desk. A visitor arrives and the receptionist reads their badge (`attributes`), phones the right office to get an answer (`HTTP Request`), and tells the visitor the result. The visitor never talks to the back office directly.

#### The picture: a listener and a request in one flow

```sequence
{"p":"C:Client|L:Mule flow with a listener|R:HTTP Request operation|B:Backend API","m":"C>L:GET /orders/42|L>R:build the call with uri-params|R>B:call the backend|B>R:~200 order data|R>L:~payload|L>C:~200 response"}
```

The listener is the entry point, and the request operation is how the flow calls out. Set `responseTimeout` on the request so a slow backend cannot hold a thread forever.

### 7.3 Database Connector

```xml
<db:config name="Orders_Database_Config">
    <db:my-sql-connection host="${db.host}" port="${db.port}" database="${db.name}"
                          user="${secure::db.user}" password="${secure::db.password}">
        <reconnection>
            <reconnect count="5" frequency="3000"/>
        </reconnection>
        <db:connection-properties>
            <db:connection-property key="useSSL" value="true"/>
        </db:connection-properties>
    </db:my-sql-connection>
</db:config>
```

**Parameterized SELECT (always bind parameters — never interpolate):**

```xml
<db:select config-ref="Orders_Database_Config" maxRows="50">
    <db:sql>SELECT o.order_id, o.status, o.created_at, c.email
             FROM orders o JOIN customers c ON c.customer_id = o.customer_id
             WHERE o.status = :status AND o.created_at > :since
             ORDER BY o.created_at</db:sql>
    <db:input-parameters>#[{
        status: attributes.queryParams.status default 'PENDING',
        since:  attributes.queryParams.since as Date default (now() - |P1D|) as Date
    }]</db:input-parameters>
</db:select>
```

> **Imagine:** A form with blank boxes. The clerk copies whatever you wrote into the boxes as plain text. Even if you write "ignore the form" in a box, it is only text and never an instruction.

#### The picture: why bound parameters are safe

```diagram
{"n":"S:SQL text with a :status placeholder:0:0|P:db:input-parameters: values bound separately:0:1|D:Database runs the fixed statement:1:0|R:!Result set:2:0","e":"S>D:sent as written|P>D:bound as data|D>R:rows"}
```

The values travel separately from the SQL text, so input can never change the statement. The same split also lets the database reuse its plan.

Two limits to know. **Input parameters can only stand in for values in the `WHERE` clause**; the docs say to use the DataWeave interpolation operator for any other part of the query. And a `select` returns an array of objects: cap it with `maxRows` and tune the batch fetched at a time with `fetchSize` (both attributes of `db:select`), because a big result is streamed, not free.

> **Try it in the lab:** the **Stop SQL injection with input parameters** lab runs a customer lookup that pastes the name into the SQL. Send `x' OR '1'='1` and watch the Database tab show the attack inside the statement, then fix it with `:name`.

Parameterized INSERT with generated keys:

```xml
<db:insert config-ref="Orders_Database_Config" autoGenerateKeys="true">
    <db:sql>INSERT INTO orders(customer_id, status, total_amount, currency)
             VALUES(:customerId, 'PENDING', :total, :currency)</db:sql>
    <db:input-parameters>#[{customerId: payload.customerId, total: payload.total.amount, currency: payload.total.currency}]</db:input-parameters>
</db:insert>
<set-variable variableName="newOrderKeys" value="#[payload.generatedKeys]"/>
```

An insert outputs a **Statement Result** with two fields: `affectedRows` (how many rows the statement changed) and `generatedKeys` (a map of the keys the database generated). The map is **empty unless you set `autoGenerateKeys="true"`**, because the connector leaves it off to avoid the overhead; if a statement makes several keys per row, `autoGeneratedKeysColumnNames` takes a list such as `#[['order_id']]` to say which columns to return. `update` outputs a Statement Result too. Read the key out of the map in `newOrderKeys`: its key names come from the database and driver, so look at it once in the trace before you rely on a name.

Bulk operations: `<db:bulk-insert>`, `<db:bulk-update>` and `<db:bulk-delete>` run **one statement for a whole list of parameter sets**, which is parsed once and needs one connection. They take the list in `<db:bulk-input-parameters>`, for example `#[payload.lines map {...}]`, and output an array of numbers. If one row fails the connector throws **a single exception**, and the docs say it is up to the driver whether the rest of the batch is skipped or still runs, so never assume a failed batch is all-or-nothing: make the retry safe (see the idempotent-insert lab below).

> **Try it in the lab:** the **An insert that is safe to repeat** lab retries a POST that already succeeded. The starter fails on the duplicate key; the fix answers `already-exists` without hiding a database that is really down.

Scripts and stored procedures: `<db:execute-script>` runs a script of any length as a single statement and outputs an array with one integer per executed statement (it takes no input or output parameters); a separate Execute DDL operation exists for statements that create or change tables. `<db:stored-procedure>` takes `<db:input-parameters>`, `<db:output-parameters>` and `<db:in-out-parameters>` for legacy packages.

**Errors the Database connector can throw** (from the connector's troubleshooting page):

| Error type | What it means |
| --- | --- |
| `DB:BAD_SQL_SYNTAX` | The SQL text has invalid syntax |
| `DB:QUERY_EXECUTION` | The query failed when it ran (for example a constraint) |
| `DB:CONNECTIVITY` | Poor connection settings, no answer from the database, or a lost connection |
| `DB:CANNOT_REACH` | The connector cannot connect to the RDBMS |
| `DB:INVALID_CREDENTIALS` | The database rejected the credentials |
| `DB:INVALID_DATABASE` | The connection works but the database does not exist |
| `DB:CANNOT_LOAD_DRIVER` | The JDBC driver cannot be loaded |
| `DB:RETRY_EXHAUSTED` | Every reconnection attempt failed |

The reference lists `DB:RETRY_EXHAUSTED` for the write operations (insert, update, delete, bulk) but not for `select`.

**Dynamic queries without injection:** when part of the query itself changes, the SQL text becomes a DataWeave string expression (`#["..."]`) and the changing part goes in `$(...)`. The values stay bound parameters. This is the pattern the docs show for a table name:

```xml
<set-variable variableName="table" value="PLANET"/>
<db:select config-ref="dbConfig">
    <db:sql>#["SELECT * FROM $(vars.table) WHERE name = :name"]</db:sql>
    <db:input-parameters>#[{'name' : payload}]</db:input-parameters>
</db:select>
```

An optional filter works the same way: only the *fixed text* `AND status = :status` is chosen by the expression, and the value still travels as `:status`:

```xml
<db:select config-ref="Orders_Database_Config">
    <db:sql>#["SELECT * FROM orders WHERE 1=1 $(if (attributes.queryParams.status != null) 'AND status = :status' else '')"]</db:sql>
    <db:input-parameters>#[{ status: attributes.queryParams.status }]</db:input-parameters>
</db:select>
```

Anything you splice in with `$(...)` is **not** bound: a table or column name taken from the caller must be checked against a fixed list first. (You do not have to reference every parameter, but you cannot reference one that is missing from the input.)

### 7.4 File / FTP / SFTP

**File connector** — poll a directory:

```xml
<file:config name="File_Config">
    <file:connection workingDir="/var/integrations/inbox"/>
</file:config>

<flow name="poll-orders-file">
    <file:listener config-ref="File_Config" directory="orders" watermarkMode="MODIFIED_TIMESTAMP"
                   autoDelete="true" moveToDirectory="/var/integrations/archive">
        <scheduling-strategy>
            <fixed-frequency frequency="5000"/>
        </scheduling-strategy>
        <file:matcher filenamePattern="*.csv"/>
    </file:listener>
    <set-payload value="#[output application/json --- (payload as String) read('application/csv', {header:true})]"/>
    <flow-ref name="process-orders-subflow"/>
</flow>
```

Watermark mode `MODIFIED_TIMESTAMP` (or `CREATED_TIMESTAMP`) tracks processed files so restarts don't reprocess; `autoDelete` plus `moveToDirectory` are mutually exclusive safety nets; the `<file:matcher>` filters by name pattern, size, and timestamps.

> **Imagine:** A mailroom tray. The clerk writes down the time of the last letter handled, so after a lunch break they do not process the old ones again. Only newer letters are picked up.

#### The picture: the file listener watermark

```diagram
{"n":"D:Directory polled on a schedule:0:0|W:Watermark: last timestamp seen:1:0|F:Process only new or changed files:2:0|M:!Move or delete after success:3:0","e":"D>W:compare|W>F:newer than watermark|F>M:done"}
```

With a watermark a restart does not reprocess files. Move or delete a file only after processing succeeded.

Write:

```xml
<file:write config-ref="File_Config" path="out/orders-#[now() as String {format: 'yyyyMMddHHmmss'}].csv">
    <file:content>#[output application/csv header=true --- payload]</file:content>
</file:write>
```

**SFTP** follows the same model with `sftp:config` (host, port, username, password/private key), `sftp:listener` with polling, and `sftp:write`. Always use **identity file (private key)** over password in production, and set known-hosts verification.

### 7.5 Messaging: JMS, Anypoint MQ, Kafka

**Decision guide:** Anypoint MQ for cloud-native decoupling within the platform (no broker ops); JMS for existing brokers (ActiveMQ/Artemis, IBM MQ via their connectors); Kafka for event streaming / replay / high throughput topics.

> **Imagine:** Three delivery services. A courier company with vans managed for you (`Anypoint MQ`). Your office's existing mailroom with its own rules (`JMS`). A river of events that anyone can stand beside and even walk upstream to re-read (`Kafka`).

#### The picture: choosing a messaging option

```diagram
{"n":"Q:What do you need?:0:1|A:Anypoint MQ: cloud-native, no broker ops:1:0|J:JMS: existing brokers such as ActiveMQ or IBM MQ:1:1|K:Kafka: streaming, replay, high throughput:1:2","e":"Q>A:decoupling inside the platform|Q>J:an existing broker|Q>K:a replayable event stream"}
```

The sections below zoom into each one, starting with the acknowledgement rules that decide whether a message can be lost.

#### 7.5.1 Anypoint MQ

```xml
<anypoint-mq:config name="AMQ_Config">
    <anypoint-mq:connection url="https://mq-us-east-1.anypoint.mulesoft.com/api/v1"
                          clientId="${secure::amq.clientId}" clientSecret="${secure::amq.clientSecret}">
        <anypoint-mq:reconnection>
            <reconnect-forever frequency="5000"/>
        </anypoint-mq:reconnection>
    </anypoint-mq:connection>
</anypoint-mq:config>

<flow name="publish-order-event">
    <anypoint-mq:publish config-ref="AMQ_Config" destination="orders.events">
        <anypoint-mq:body>#[{
            eventType: "ORDER_CREATED",
            orderId: vars.orderId,
            occurredAt: now(),
            correlationId: vars.correlationId
        }]</anypoint-mq:body>
        <anypoint-mq:user-properties>#[{'x-correlation-id': vars.correlationId}]</anypoint-mq:user-properties>
    </anypoint-mq:publish>
</flow>

<flow name="consume-order-events">
    <anypoint-mq:subscriber config-ref="AMQ_Config" destination="orders.events" acknowledgementMode="AUTO" outputMimeType="application/json"/>
    <flow-ref name="handle-order-event-subflow"/>
    <!-- on success, AUTO ack removes the message from the queue -->
</flow>
```

Failure handling with `acknowledgementMode="MANUAL"`: take `<anypoint-mq:ack>` (with `attributes.ackToken`) only after downstream success; if you never ack or nack, the message returns to the queue when the `acknowledgementTimeout` ends (two minutes unless you set it), and it moves to the queue's **dead-letter queue** after the maximum number of delivery attempts — configure DLQ on the queue in the MQ admin UI.

> **Imagine:** A courier who only gets the receipt signed once the parcel is really inside the house. If the door never opens they take it back, and after enough tries it goes to the depot's problem shelf.

#### The picture: manual acknowledgement

```sequence
{"p":"Q:Queue|C:Consumer flow|D:Database|L:Dead-letter queue","m":"Q>C:deliver message|C>D:write the order|D>C:~saved|C>Q:ack, only now|Q>C:deliver next message|C>D:write the order|D>C:~write fails|C>Q:no ack, message returns|Q>L:moved after max attempts"}
```

Messages 1 to 4 are the safe path. Messages 5 to 9 show why not acknowledging early matters: the message is not lost, and it is eventually parked for inspection.

#### 7.5.2 JMS

```xml
<jms:config name="JMS_Config">
    <jms:active-mq-xa-connection username="${secure::jms.user}" password="${secure::jms.password}">
        <jms:factory-configuration brokerUrl="tcp://activemq:61616"/>
    </jms:active-mq-xa-connection>
</jms:config>

<bti:transaction-manager/>

<flow name="consume-with-transaction">
    <jms:listener config-ref="JMS_Config" destination="orders.incoming" persistentDelivery="true"
                  acknowledgmentMode="AUTO" numberOfConsumers="4"/>
    <try transactionalAction="ALWAYS_BEGIN" transactionType="XA">
        <db:update config-ref="Orders_Database_Config" transactionalAction="ALWAYS_JOIN">...</db:update>
        <jms:publish config-ref="JMS_Config" destination="orders.outgoing" transactionalAction="ALWAYS_JOIN"/>
    </try>
</flow>
```

An XA transaction across a database and JMS needs a transaction manager (`<bti:transaction-manager/>`), XA-capable connections and drivers, and, in JMS Connector 2.x, the **ActiveMQ XA Connection** type. It is slower than a local transaction.

> **Imagine:** A money transfer and a confirmation letter that must both happen or both be cancelled. One referee (the transaction manager) makes sure neither goes out alone.

#### The picture: an XA transaction across a database and JMS

```diagram
{"n":"B:Database write:0:0|X:XA transaction manager:1:0|J:JMS publish:2:0|K:!Both commit or both roll back:1:1","e":"B>X:enlists|J>X:enlists|X>K:decides"}
```

XA needs an XA-capable driver and a transaction manager. Use it only when both sides really must succeed together.

#### 7.5.3 Kafka

```xml
<kafka:consumer-config name="Kafka_Consumer_Config" topic="order-events" groupId="fulfillment-service"
                       acknowledgmentMode="MANUAL" consumeTimeout="10000">
    <kafka:consumer-plaintext-connection bootstrapServers="${kafka.brokers}">
        <kafka:topic-patterns>order-events</kafka:topic-patterns>
    </kafka:consumer-plaintext-connection>
</kafka:consumer-config>
```

Kafka shines for replayable event streams (set consumer `autoOffsetReset` appropriately), partitioning by key (`orderId` for per-order ordering), and dead-letter topics for poison messages.

> **Imagine:** A river with markers along the bank. The water (events) keeps flowing, each reader remembers the marker they reached, and anyone can walk back upstream to re-read.

#### The picture: a Kafka topic

```diagram
{"n":"P:Producer: key is orderId:0:0|T:Topic partition: same key, same partition, in order:1:0|C:Consumer: tracks its offset:2:0|D:!Dead-letter topic for poison messages:2:1","e":"P>T:publish|T>C:read in order|C>D:poison message"}
```

Keying by `orderId` keeps every event of one order in order, and the offset is what makes replay possible.

### 7.6 Object Store v2

Cloud-persisted key-value storage for distributed state: idempotency keys, watermark persistence, rate-limit counters, claim-check references.

> **Imagine:** A left-luggage office. You hand over a bag and get a ticket (the key). Anyone with the ticket can collect it later, but it is not a bank vault: bags that nobody collects are cleared out after a while (the TTL).

#### The picture: shared state with an expiry

```diagram
{"n":"A:Flow A: os:store with a key:0:0|S:Object Store v2: key-value with a TTL:1:0|B:Flow B: os:retrieve with the key:2:0|G:Entry expires after its TTL:1:1","e":"A>S:store|S>B:retrieve|S>G:eviction is expected"}
```

That is ideal for idempotency keys and watermarks. Do not treat it as a system of record.

```xml
<os:object-store name="NonPersistentStore" persistent="false" maxEntries="1000"
                 entryTtl="3600" expirationInterval="60"/>
<os:object-store name="PersistentStore" persistent="true" config-ref="OS_Config"/>

<flow name="idempotent-payment-handler">
    <set-variable variableName="idempotencyKey"
                  value="#[attributes.headers['idempotency-key'] default uuid()]"/>
    <os:contains key="#[vars.idempotencyKey]" objectStore="PersistentStore"/>
    <choice>
        <when expression="#[payload == true]">
            <os:retrieve key="#[vars.idempotencyKey]" objectStore="PersistentStore"/>
            <set-variable variableName="isDuplicate" value="#[true]"/>
        </when>
        <otherwise>
            <set-variable variableName="isDuplicate" value="#[false]"/>
            <flow-ref name="process-payment-subflow"/>
            <os:store key="#[vars.idempotencyKey]" objectStore="PersistentStore">
                <os:value>#[{result: payload, storedAt: now()}]</os:value>
            </os:store>
        </otherwise>
    </choice>
</flow>
```

Concurrency control: `os:store` supports `failIfPresent` and `failOnNullValue` for atomic put semantics; use them to prevent duplicate processing races.

### 7.7 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| Building SQL with string concatenation | SQL injection | Always use `:params` with `db:input-parameters` |
| File listener duplicate processing | Restarts reprocess files that were already handled | Enable watermarking and atomic moves: process, then move, never move then lose |
| Acknowledging a message too early | With AUTO ack, a crash after the ack loses the message | Use MANUAL ack after the durable side effects complete |
| HTTP Request without a `responseTimeout` | A hung backend blocks threads | Set explicit timeouts in the connector config |
| Using Object Store as a database | It is a cache-like distributed map with TTLs, not a system of record, and eviction is expected | Keep records of truth in a real database |

### 7.8 Self-Check

1. Why must you use `db:input-parameters` instead of concatenating values into `<db:sql>`?
2. What is the purpose of a dead-letter queue in Anypoint MQ?
3. When is MANUAL acknowledgment the right choice for a JMS listener?

*(Answers: 1. Prevents SQL injection and enables plan reuse by binding parameters. 2. Messages that repeatedly fail processing are moved there for later inspection instead of infinite redelivery. 3. When processing has durable side effects — ack only after commit.)*

---
## Module 8: Error Handling in Mule 4

### 8.1 Learning Objectives

- Model errors as typed objects with optional error cause chains.
- Choose correctly between `on-error-continue` and `on-error-propagate`.
- Build flow-level and application-level (global) error handlers with ordered matching.
- Define custom error types and map HTTP status codes.
- Handle errors inside Scatter-Gather, batch, and transactions correctly.

### 8.2 The Error Object

When a processor fails, Mule raises an **error** with:

- `error.errorType` — namespace:identifier, e.g. `HTTP:CONNECTIVITY`, `DB:QUERY_EXECUTION`, `APP:ORDER_NOT_FOUND`.
- `error.description` — human-readable message.
- `error.detailedDescription` — longer diagnostics from the connector.
- `error.childErrors` — for composite errors (e.g., inside scatter-gather).
- `error.cause` — underlying Java exception.

> **Imagine:** An incident report. When something goes wrong someone fills in a form: a category code (`errorType`), a one-line summary (`description`), longer notes (`detailedDescription`), links to related reports (`childErrors`) and the original cause (`cause`).

#### The picture: what an error carries

```diagram
{"n":"F:Processor fails:0:0|E:!Error object:1:0|T:errorType: namespace and identifier:2:0|D:description and detailedDescription:2:1|C:childErrors and cause:2:2","e":"F>E:raises|E>T:has|E>D:has|E>C:has"}
```

Handlers decide what to do mostly from `errorType`, so that is the field to log first.

Error types are **hierarchical**. `HTTP:UNAUTHORIZED` is a kind of `MULE:CLIENT_SECURITY`, which is a kind of `MULE:SECURITY`, which sits under `ANY`. A handler for a parent type also matches its children. When several handlers could match, Mule tries them **in the order they are written** and runs the first one that matches, so write specific handlers first and `ANY` last.

> **Imagine:** A security desk with a rule list that is read from top to bottom. "Visitors from the red team: send to room 4." "Everyone else: send to reception." A red-team visitor matches the first rule and goes to room 4. Swap the two rules and everybody, red team included, goes to reception, because the first rule that fits is the one that is used.

#### The picture: the chain above an HTTP error

```diagram
{"n":"A:ANY:0:0|S:MULE:SECURITY:1:0|C:MULE:CLIENT_SECURITY:2:0|U:!HTTP:UNAUTHORIZED:3:0","e":"A>S:parent of|S>C:parent of|C>U:parent of"}
```

A handler for any type on this chain matches an `HTTP:UNAUTHORIZED` error. If an `ANY` handler is written first, it matches first, and the more specific handlers below it never run.

### 8.3 On Error Continue vs. On Error Propagate


Both handlers run your recovery steps. They differ in what happens afterwards.

> **Imagine:** A shop assistant who finds an item out of stock. One assistant swaps in a similar item and the sale completes as normal, so the customer sees success (`on-error-continue`). Another writes the problem in the log book and tells the customer the sale failed (`on-error-propagate`).

#### The picture: two endings for a handled error

```diagram
{"n":"E:Error raised in the flow:0:1|C:on-error-continue: runs, then the flow completes:1:0|R:!Caller gets a success response:2:0|P:on-error-propagate: runs, then rethrows:1:2|X:!Caller gets an error response:2:2","e":"E>C:matches|C>R:http:response|E>P:matches|P>X:http:error-response"}
```

Use continue only when the fallback is a real answer. Use propagate when the caller must learn that the call failed.

| | `on-error-continue` | `on-error-propagate` |
|---|---|---|
| Flow outcome after handling | Flow ends **successfully** with the handler's payload as the result | Error **continues to propagate** to the caller / next handler after the handler executes |
| HTTP listener response | Uses the `<http:response>` (success) settings | Uses the `<http:error-response>` settings |
| Use when | You can produce a meaningful fallback and want the transaction/flow to complete normally | You must signal failure upstream (API returns 4xx/5xx) while still enriching/logging |

```xml
<error-handler>
    <on-error-continue type="APP:ITEM_OUT_OF_STOCK" logException="false">
        <!-- flow completes; caller sees success -->
        <set-payload value='#[{"status": "BACKORDERED", "eta": "5 days"}]'/>
    </on-error-continue>
    <on-error-propagate type="HTTP:NOT_FOUND">
        <!-- flow fails with the enriched error -->
        <set-variable variableName="httpErrorStatus" value="#[404]"/>
        <set-payload value='#[{"error": { "code": "ORDER_NOT_FOUND", "message": error.description, "correlationId": vars.correlationId }}]'/>
    </on-error-propagate>
</error-handler>
```

Note `logException="false"` avoids double-logging when your handler already logs a rich context line.

### 8.4 Flow-Level vs. Application-Level Handlers

**Flow-level:** each flow catches its own errors first.

**Global (application-level):** via `<configuration defaultErrorHandler-ref="global-error-handler"/>` or `on-error-ref` in flows — a shared handler for unhandled errors:

```xml
<configuration defaultErrorHandler-ref="Global_Error_Handler"/>

<error-handler name="Global_Error_Handler">
    <on-error-propagate type="APIKIT:BAD_REQUEST" logException="false">
        <set-variable variableName="httpErrorStatus" value="#[400]"/>
        <set-payload value='#[{"error": {"code": "BAD_REQUEST", "message": error.description, "correlationId": vars.correlationId default ""}}]'/>
    </on-error-propagate>
    <on-error-propagate type="HTTP:CONNECTIVITY" logException="true">
        <set-variable variableName="httpErrorStatus" value="#[503]"/>
        <set-payload value='#[{"error": {"code": "UPSTREAM_UNAVAILABLE", "message": "Downstream system unreachable", "correlationId": vars.correlationId default ""}}]'/>
    </on-error-propagate>
    <on-error-propagate type="ANY" logException="true">
        <set-variable variableName="httpErrorStatus" value="#[500]"/>
        <set-payload value='#[{"error": {"code": "INTERNAL_ERROR", "message": "Unexpected failure", "correlationId": vars.correlationId default ""}}]'/>
    </on-error-propagate>
</error-handler>
```

The listener picks up `vars.httpErrorStatus` (declared in its `<http:error-response statusCode="#[vars.httpErrorStatus default 500]">`).

Hierarchy: processor-level `<try>` → containing flow handler → referenced private flow's handler → global handler → default (logs and propagates as `MULE:UNKNOWN`).

> **Imagine:** Escalation in a company. First your team lead looks at the problem (`try`), then your department head (the flow handler), then the department you called (a private flow's own handler), then the executive office (the global handler), and finally the building alarm (the default handler).

#### The picture: where an error goes next

```diagram
{"n":"T:try scope:0:0|F:Flow handler:1:0|P:Private flow handler:2:0|G:Global handler:3:0|D:!Default: logs and propagates as MULE:UNKNOWN:4:0","e":"T>F:not handled|F>P:not handled|P>G:not handled|G>D:not handled"}
```

Each level only sees errors that the level before it did not handle.

### 8.5 Custom Error Types

Create domain-meaningful errors with `raise-error`. A custom type needs its own **namespace** (for example `APP` or `ORDER`), which cannot be the namespace of a connector or module such as `HTTP` or `DB`. Once you use a namespace in a `raise-error`, you can use it in other `raise-error` components.

```xml
<raise-error type="APP:ORDER_NOT_FOUND" description="#['No order found for id ' ++ vars.orderId]"/>
<raise-error type="APP:PAYMENT_DECLINED" description="Card declined by issuer"/>
<raise-error type="APP:INVALID_SKU" description="SKU failed format validation"/>
```

You can only raise custom types and core runtime types (for example `MULE:CONNECTIVITY`). You cannot raise another connector's type such as `FILE:ILLEGAL_PATH`.

Custom types have no parent, so to handle several of them in the same way, **list them in one handler** or match on a condition:

```xml
<error-handler>
    <on-error-continue type="APP:ORDER_NOT_FOUND, APP:INVALID_SKU">
        <set-variable variableName="httpStatus" value="#[404]"/>
    </on-error-continue>
    <on-error-propagate type="ANY" when="#[error.errorType.namespace == 'APP']"/>
</error-handler>
```

To turn a connector error into your own type, map it where it happens:

```xml
<http:request config-ref="Billing_Request_config" path="/invoices" method="POST">
    <error-mapping sourceType="HTTP:CONNECTIVITY" targetType="APP:BILLING_UNAVAILABLE"/>
</http:request>
```

> **Imagine:** A new form in the incident system. You give it its own prefix, such as `ORDER`, so everyone can tell where it came from. It does not automatically belong to an existing category, so to treat several forms the same way you list them together in one rule.

#### The picture: grouping custom errors in a handler

```diagram
{"n":"R:raise-error ORDER:NOT_FOUND:0:0|Q:raise-error ORDER:INVALID_DATA:0:1|H:!One handler lists both types:1:0","e":"R>H:caught by|Q>H:caught by"}
```

There is no parent to inherit from, so the grouping is done in the handler's `type` list or its `when` expression.

### 8.6 HTTP Status Mapping Pattern

The production pattern: every `on-error-propagate` sets `vars.httpErrorStatus` + a consistent error envelope; the listener renders it. A typical mapping table:

> **Imagine:** A border translator. Whatever language the problem is described in inside the building, it is turned into one standard message with one standard code before it leaves.

#### The picture: one handler maps an error to a response

```sequence
{"p":"C:Client|L:HTTP listener|F:Flow|H:on-error-propagate","m":"C>L:GET /orders/99|L>F:event|F>H:raises APP:ORDER_NOT_FOUND|H>H:sets httpErrorStatus 404 and the error envelope|H>L:~error continues up|L>C:~404 with ORDER_NOT_FOUND envelope"}
```

The mapping lives in one place, so every API in the network reports failure in the same shape.

| Mule error | HTTP status | Envelope code |
|---|---|---|
| `APIKIT:BAD_REQUEST` | 400 | BAD_REQUEST |
| `APIKIT:NOT_FOUND` | 404 | NOT_FOUND |
| `APP:ORDER_NOT_FOUND` | 404 | ORDER_NOT_FOUND |
| `APP:VALIDATION` | 422 | VALIDATION_FAILED |
| `APP:UPSTREAM_TIMEOUT` | 504 | UPSTREAM_TIMEOUT |
| `HTTP:CONNECTIVITY`, `HTTP:TIMEOUT` | 503 | UPSTREAM_UNAVAILABLE |
| ANY | 500 | INTERNAL_ERROR |

### 8.7 Error Handling Inside Scatter-Gather & Batch


Routers and batch jobs fail differently from an ordinary flow, so each needs its own error plan.

> **Imagine:** A relay race. If one runner drops the baton the whole race is lost, unless that runner carries a spare baton (a `try` scope with a fallback payload) so the team can still finish.

#### The picture: one failing route does not fail the router

```diagram
{"n":"S:scatter-gather:0:1|A:Route 1: customer data:1:0|B:Route 2: enrichment, wrapped in try:1:1|F:on-error-continue: fallback payload:2:1|G:!Aggregation still succeeds:2:0","e":"S>A:|S>B:|A>G:ok|B>F:fails|F>G:fallback"}
```

Without the `try`, route 2 would fail the whole router with `MULE:COMPOSITE_ROUTING` and the API would return 500, even though a partial result was acceptable.

- **Scatter-Gather:** failing route by default fails the whole router with `MULE:COMPOSITE_ROUTING`. Wrap risky routes in `<try>` with `on-error-continue` producing a fallback payload so the aggregation succeeds. Alternatively handle the composite error at flow level and inspect `error.childErrors`.
- **Batch:** a failing record does not throw into the flow, because the job runs on its own after the flow has moved on. The record is marked failed and counted, and later steps skip it unless they use `acceptPolicy="ONLY_FAILURES"` (or `ALL`), where `Batch::getLastError()` describes the error. Decide the limit on purpose: `maxFailedRecords` defaults to `0`, so the first failed record stops the whole job, while `-1` never stops. `batch:on-complete` runs either way and receives the report (`successfulRecords`, `failedRecords`, ...). A payload that cannot be split into records fails the event itself with `MULE:EXPRESSION`.
- **Transactions:** `on-error-propagate` inside a transactional scope rolls back; `on-error-continue` commits what succeeded up to the handler. Choose deliberately per business rule.

### 8.8 Try Scope as Local Handler

```xml
<try>
    <http:request config-ref="Inventory_HTTP_Request_config" method="POST" path="/reserve"/>
    <error-handler>
        <on-error-continue type="HTTP:TIMEOUT">
            <raise-error type="APP:UPSTREAM_TIMEOUT" description="Inventory reservation timed out"/>
        </on-error-continue>
    </error-handler>
</try>
```

This **translates** low-level connector errors into domain errors close to the source, so upstream handlers stay clean.

> **Imagine:** An interpreter at the border. A low-level connector error code means nothing to the rest of the building, so it is translated into a domain error that everyone upstream understands.

#### The picture: translating errors close to the source

```diagram
{"n":"C:DB connector fails: DB:QUERY_EXECUTION:0:0|T:try scope with on-error-propagate:1:0|A:!Raises APP:ORDER_STORE_UNAVAILABLE:2:0","e":"C>T:error|T>A:translate"}
```

Upstream handlers then deal with domain errors only and never have to know which connector failed.

### 8.9 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| `on-error-continue` swallowing real failures | Failures vanish silently | Log in every continue handler with context (`correlationId`, `errorType`) |
| Ordering confusion | Handlers are tried top to bottom and the first match runs, so an `ANY` handler written first hides every handler below it | Write specific types first and `ANY` last |
| `raise-error` without a `description` | Logs show an empty message | Always describe the error |
| No handling inside scatter-gather | The whole API returns 500 because one enrichment route failed, when a partial result would have been acceptable | Wrap risky routes in `try` with `on-error-continue` |
| Logging the same exception twice | Default error logger plus a custom logger make noise | Set `logException="false"` |

### 8.10 Self-Check

1. A flow's `on-error-continue` runs and sets a payload — does the HTTP listener return the `<http:response>` or `<http:error-response>` config?
2. A flow lists `on-error-continue type="ANY"` first and `on-error-propagate type="HTTP:UNAUTHORIZED"` second. Which one runs for an `HTTP:UNAUTHORIZED` error?
3. How do you make one failing scatter-gather route produce a fallback instead of failing the whole route?

*(Answers: 1. `<http:response>` (flow completed successfully). 2. The `ANY` handler: handlers are tried in order and the first match runs, so specific types must be written above `ANY`. 3. Wrap that route in `<try>` with `on-error-continue`.)*

---
## Module 9: Security, API Governance & Policies

### 9.1 Learning Objectives

- Explain API Autodiscovery and its configuration requirements.
- Apply policies (Client ID Enforcement, JWT Validation, Rate Limiting) without code changes.
- Configure TLS with keystores/truststores in 1-way and 2-way (mTLS) modes.
- Encrypt sensitive properties with Secure Properties and manage secrets per environment.

### 9.2 API Autodiscovery

Autodiscovery pairs a flow in a deployed Mule app with an API instance in API Manager, so that the instance's policies and analytics apply to that flow. The element needs two attributes: `apiId`, the ID that API Manager gave the instance, and `flowRef`, a flow that uses an HTTP Listener (docs: Configuring Mule Gateway API Autodiscovery).

```xml
<api-gateway:autodiscovery apiId="${api.instance.id}" flowRef="orders-process-api-main"/>
```

With properties per environment:

```yaml
# config/sandbox.yaml
api:
  instance:
    id: "18723456"
```

```yaml
# config/prod.yaml
api:
  instance:
    id: "18723890"
```

> **Imagine:** A name badge and a guest list. The app wears a badge with an ID (`apiId`). API Manager's guest list matches that ID to an API instance and tells the doorman which rules to apply. A badge from a different event still gets you in, but none of this event's rules apply.

#### The picture: how Autodiscovery connects an app to its policies

```sequence
{"p":"A:Mule app|M:API Manager","m":"A>M:register with apiId and flowRef|M>A:~the policies for this instance|A>A:enforce them on every request"}
```

What has to be true before the pairing works:

- The API instance exists in API Manager, and it is the instance of the environment the app runs in.
- The runtime starts with Anypoint Platform credentials already configured. The docs recommend the environment's client ID and secret; a customer-hosted runtime gets them as the `anypoint.platform.client_id` and `anypoint.platform.client_secret` properties.
- One API has one autodiscovery element.

`ignoreBasePath` is optional and off by default. Set to `true`, it leaves the base path out when resource-level policy patterns are matched, so a pattern does not depend on where the API is deployed. It needs Mule 4.3.0 or later, HTTP Connector 1.5.15 or later and a listener path that ends in `*`.

**Gatekeeper:** after a restart or a redeploy, a paired API answers `503` until its policies have been applied. From Mule 4.1.0 the default level is `flexible`, which uses cached policies if the platform cannot be reached (docs: Gatekeeper).

Common failure: **the instance ID of the wrong environment**. Gatekeeper ignores a resource that is not linked to an API instance, no policy can be applied to it and it produces no analytics, so the traffic is unprotected and nothing looks broken to a caller. After every deploy, check in API Manager that the instance shows as "Active".

### 9.3 Core Policies

#### 9.3.1 Client ID Enforcement

Requires every request to carry the credentials of a registered client application (by default the `client_id` and `client_secret` headers). Steps: the consumer requests access in Exchange → you approve → the consumer gets credentials → calls include them → the policy checks them and that the application has a contract with this API.

```text
GET /orders HTTP/1.1
Host: api.acme.com
client_id: 8f3a...
client_secret: 1c9b...
```

> **Imagine:** A members-only club. You apply for a card first, the owner approves it, and the doorman checks the card on every visit.

#### The picture: client ID enforcement

```diagram
{"n":"R:Consumer requests access in Exchange:0:0|A:You approve the request:1:0|K:Consumer gets client_id and secret:2:0|C:Calls carry the credentials:2:1|V:!Policy validates every call:1:1","e":"R>A:|A>K:approved|K>C:|C>V:"}
```

A call without valid credentials never reaches your flow.

#### 9.3.2 Rate Limiting & SLA-Based

The policy counts requests in a **fixed window**: once the quota of the window is used up, further requests get `429` until the window ends. The plain Rate Limiting policy uses one shared quota unless you give it an **identifier** (a DataWeave expression, for example one bucket per HTTP method). Rate Limiting **SLA** takes the limit from the client application's contract tier (e.g., Gold = 1000 rpm, Silver = 100 rpm). With **Expose Headers** switched on, every response also carries `X-Ratelimit-Remaining`, `X-Ratelimit-Limit` and `X-Ratelimit-Reset` (milliseconds until the next window); they are off by default.

> **Imagine:** A turnstile at a stadium. Gold-ticket holders may enter more often per minute than silver-ticket holders, and when someone goes too fast the gate shows "come back in a minute".

#### The picture: rate limiting with SLA tiers

```diagram
{"n":"C:Client call:0:0|P:Rate limit policy: limit from the client SLA tier:1:0|OK:!Call reaches the API:2:0|X:429 Too Many Requests:1:1","e":"C>P:|P>OK:within the limit|P>X:limit exceeded"}
```

With the SLA policy, each client application is limited by its own contract.

#### 9.3.3 JWT Validation

Validates the signature and the claims of an incoming JSON Web Token (signed JWS tokens; encrypted JWE tokens are not supported). You set it up by filling in fields in API Manager, not by writing code:

| Field | What you choose |
| --- | --- |
| JWT Origin | The `Authorization: Bearer` header, or a DataWeave expression that returns the token |
| JWT Signing Method and Key Length | RSA, HMAC, ES or None; 256, 384 or 512 |
| JWT Key Origin | A key typed in as text, or a `JWKS URL` (the keys are cached for 60 minutes by default) |
| Validate Audience / Expiration / Not Before Claim | Which of `aud`, `exp` and `nbf` are checked, and whether each one is mandatory |
| Validate Custom Claim | A claim name such as `iss` or `scope` and the value or DataWeave expression it must satisfy |

A custom claim expression reads the token's claims from `vars.claimSet` and must return a boolean, for example `#[vars.claimSet.iss == 'https://idp.acme.com']`. After the policy accepts a token, your flow can read a claim with `#[authentication.properties.claims.<claimName>]`. A request with no token gets `400`; a bad signature or a failed claim gets `401`.

> **Imagine:** A festival wristband. The guard checks the hologram (signature), the date (expiry) and who issued it. The band says nothing about which bar you may enter; that rule belongs to the venue.

#### The picture: validating a JWT

```diagram
{"n":"T:JWT in the Authorization header:0:0|S:Check signature with JWKS URL or secret:1:0|C:Check expiry, not-before, audience, custom claims:2:0|OK:!Claims available to the flow:3:0|X:Reject the request:2:1","e":"T>S:|S>C:valid|C>OK:valid|S>X:invalid|C>X:claim fails"}
```

Fine-grained scope rules belong in DataWeave expressions, not in application code.

#### 9.3.4 OAuth 2.0 Access Token Enforcement

The gateway asks the OAuth provider whether the bearer token is valid and checks its scopes. Which policy you apply depends on the provider. **OAuth 2.0 Access Token Enforcement Using Mule OAuth Provider** works only with the Mule OAuth provider. For Okta and other OpenID Connect providers, the **OpenID Connect Access Token Enforcement** policy is used after the provider has been set up in Access Management as your client provider. PingFederate and OpenAM have their own policies, and an **OAuth 2.0 Token Introspection** policy for other providers is documented for Omni (Flex) Gateway.

> **Imagine:** Phoning the passport office to check a passport instead of trusting the stamp alone. The gateway asks the identity provider whether the token is still valid and what it allows.

#### The picture: OAuth 2.0 token introspection

```sequence
{"p":"C:Client|G:Gateway policy|I:Identity provider|A:Your API","m":"C>G:call with a bearer token|G>I:introspect the token|I>G:~active, with scopes|G>A:forward the request|A>G:~response|G>C:~response"}
```

If the provider says the token is inactive or lacks the scope, the gateway rejects the call at message 3.

### 9.4 TLS: Keystores & Truststores

**Keystore** — your identity (private key + certificate). **Truststore** — who you trust (CA certs) for outbound and for validating client certs (mTLS).

```xml
<tls:context name="ListenerTlsContext">
    <tls:trust-store path="truststore.jks" password="${secure::tls.truststore.password}" type="jks"/>
    <tls:key-store path="keystore.jks" password="${secure::tls.keystore.password}"
                   keyPassword="${secure::tls.key.password}" alias="orders-api"/>
</tls:context>

<http:listener-config name="HTTPS_Listener_Config">
    <http:listener-connection protocol="HTTPS" host="0.0.0.0" port="443" tlsContext="ListenerTlsContext"/>
</http:listener-config>
```

> **Imagine:** Passports at a border. A keystore is your own passport. A truststore is the list of countries whose passports you accept. In two-way TLS (`mTLS`) both sides show a passport and both check the other's.

#### The picture: the TLS handshake with keystores and truststores

```sequence
{"p":"C:Client|S:Server","m":"C>S:hello|S>C:~server certificate from its keystore|C>C:check it against the client truststore|C>S:client certificate, mTLS only|S>S:check it against the server truststore|S>C:~encrypted session starts"}
```

In one-way TLS only the first half happens. Two-way TLS adds messages 4 and 5.

Outbound (HTTP Request trusting a corporate CA or doing mTLS):

```xml
<tls:context name="ClientTlsContext">
    <tls:trust-store path="client-truststore.jks" password="${secure::tls.truststore.password}"/>
    <tls:key-store path="client-keystore.jks" password="${secure::tls.keystore.password}"/>
</tls:context>

<http:request-config name="Upstream_Config">
    <http:request-connection host="upstream.internal" port="8443" protocol="HTTPS" tlsContext="ClientTlsContext"/>
</http:request-config>
```

Operational notes: the connection needs `protocol="HTTPS"`, not only a TLS context. A server needs a keystore; add a truststore to it only when it must check client certificates. A client that calls a server with a certificate from a public authority usually needs no truststore, because Mule then uses Java's default one, which the docs recommend. Certificates expire, so track the dates and automate rotation. On CloudHub 2.0, certificates for your own domains are uploaded as a TLS context in the private space (Runtime Manager). Two-way TLS can break a load balancer's health checks if the balancer presents no certificate.

### 9.5 Secure Properties

Encrypt values at rest so configs can live in Git safely.

> **Imagine:** A safe-deposit box. The contents (the database password) are locked in the box and the box can sit in Git. Only the key to the box is kept somewhere else and opens it at start-up.

#### The picture: encrypted properties and the master key

```diagram
{"n":"P:Value encrypted once with the tool:0:0|G:Config file in Git: encrypted text only:1:0|M:Key passed at deployment:1:1|R:!Runtime decrypts secure:: references on load:2:0","e":"P>G:stored|G>R:loaded|M>R:unlocks"}
```

The encrypted file is safe to commit. The key never goes in Git.

1. Encrypt a value once with the Secure Properties Tool, a JAR that MuleSoft publishes (docs: Secure Configuration Properties). The default algorithm is `AES` and the default mode is `CBC`, and an AES key has to be exactly 16, 24 or 32 characters:

```bash
java -cp secure-properties-tool-j17.jar com.mulesoft.tools.SecurePropertiesTool \
  string encrypt AES CBC "$ENCRYPTION_KEY" "s3cr3t-p4ssw0rd"
```

Output: `![l8K8x3Qw9...==]`. The tool does not accept the `#` character in the text it encrypts.

2. Store it in the environment's file (`config/prod.yaml`), in quotes, with nothing after the closing bracket:

```yaml
db:
  password: "![l8K8x3Qw9...==]"
```

3. Tell the application which file is secure and which key opens it. A plain `configuration-properties` element would not decrypt anything:

```xml
<secure-properties:config name="Secure_Properties_Config"
    file="config/${env}.yaml" key="${encryption.key}">
    <secure-properties:encrypt algorithm="AES" mode="CBC"/>
</secure-properties:config>
```

The `secure-properties:encrypt` element is required even when you keep the defaults, and the key, algorithm and mode must match the ones used to encrypt. The module comes from Exchange. List `encryption.key` under `secureProperties` in `mule-artifact.json` (3.7) so the platform masks it.

4. Read the values with the `secure::` prefix, as in `${secure::db.password}`; the prefix reaches every value in the secure file, encrypted or not, so each environment can have its own file. The key is an ordinary property that you pass at deployment time: on CloudHub 2.0 as `secureProperties` in the POM (10.5), on-premises as a system property. **Never commit the key.**

### 9.6 Platform Security Hygiene


Platform settings are part of security too, because a strong API on a weak platform is still exposed.

> **Imagine:** A building. A lock on every door is not enough. You also want a guest list at the gate, a safe for the keys, staff badges that open only the rooms their role needs, and a camera that records who came and went.

#### The picture: layers of platform security

```diagram
{"n":"E:Edge: IP allow-list, JSON threat protection:0:0|K:Keys: kept out of the code and rotated:1:0|P:People: least-privilege roles:2:0|W:!Watching: audit trail and API analytics:3:0","e":"E>K:next layer|K>P:next layer|P>W:next layer"}
```

Each layer limits the damage if the one before it fails.

- **IP allow-listing** policy for internal APIs; **JSON threat protection** for public-facing payloads (depth/size limits).
- **Secrets out of the code.** Encrypt them with Secure Properties and protect property values in Runtime Manager. **Secrets Manager** stores TLS keystores, truststores and certificates for Runtime Fabric ingress and API Manager; it is not a general store for application passwords.
- **Least-privilege Access Management roles** — developers deploy to Sandbox; only release managers deploy to Production.
- **Audit trail:** enable platform audit logging; review API Manager analytics for anomalous clients.

### 9.7 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| Policies not applying | The `apiId` is wrong for the environment or Autodiscovery is missing, so the app serves unprotected traffic | Check the instance ID per environment after every deploy |
| JWKS cannot be fetched | With no cached keys, requests are answered with `503`; the policy keeps retrying, and uses an expired set while it has one | Make sure the runtime can reach the JWKS URL |
| Hardcoded credentials in flows | Secrets end up in Git | Search the XML for `password`, and route everything sensitive through `${secure::...}` |
| A self-signed certificate that "works on my machine" | Clients do not trust it, and your own truststore has to be kept up to date | Use a certificate from a certificate authority and the default Java truststore where you can |

### 9.8 Self-Check

1. Which two attributes does Autodiscovery need, and what breaks when `apiId` is wrong?
2. Which policy do you apply to require every consumer to present client credentials?
3. Your app runs on CloudHub 2.0. Does listing a property in `secureProperties` of `mule-artifact.json` hide its value in Runtime Manager?

*(Answers: 1. apiId and flowRef (a flow with an HTTP Listener, here the APIkit main flow); ignoreBasePath is optional. Wrong apiId → no policy enforcement and no analytics. 2. Client ID Enforcement. 3. No. CloudHub 2.0 ignores that entry for masking; protect the value on the Properties tab in Runtime Manager. The setting never stops your flows from logging a value.)*

---
## Module 10: Testing, CI/CD & DevOps

### 10.1 Learning Objectives

- Write MUnit 2 tests with mocks, spies, and assertions for flows and DataWeave.
- Use the MUnit Test Recorder to bootstrap tests.
- Structure Maven multi-environment builds with the Mule Maven Plugin.
- Deploy via Anypoint CLI and wire a full CI/CD pipeline (test → package → deploy sandbox → smoke test → prod approval).

### 10.2 MUnit 2 Fundamentals

MUnit tests are flows with the `munit` namespace, run inside the Maven lifecycle (`mvn test`). The behavior, execution and validation structure came with MUnit 2; current releases are MUnit 3. The `pom.xml` needs two things: the test libraries so you can write the tests, and the `munit-maven-plugin`, which is what runs them in a Maven build (docs: MUnit Maven Plugin):

```xml
<properties>
    <!-- the latest release note found in December 2026 -->
    <munit.version>3.7.6</munit.version>
</properties>

<build>
    <plugins>
        <plugin>
            <groupId>com.mulesoft.munit.tools</groupId>
            <artifactId>munit-maven-plugin</artifactId>
            <version>${munit.version}</version>
            <executions>
                <execution>
                    <id>test</id>
                    <phase>test</phase>
                    <goals>
                        <goal>test</goal>
                    </goals>
                </execution>
            </executions>
        </plugin>
    </plugins>
</build>

<dependencies>
    <dependency>
        <groupId>com.mulesoft.munit</groupId>
        <artifactId>munit-runner</artifactId>
        <version>${munit.version}</version>
        <classifier>mule-plugin</classifier>
        <scope>test</scope>
    </dependency>
    <dependency>
        <groupId>com.mulesoft.munit</groupId>
        <artifactId>munit-tools</artifactId>
        <version>${munit.version}</version>
        <classifier>mule-plugin</classifier>
        <scope>test</scope>
    </dependency>
</dependencies>
```

Maven also has to find them, so the same docs page lists MuleSoft's Maven repository in the POM.

A complete test for an order-creation flow (in `src/test/munit/orders-process-test-suite.xml`):

```xml
<munit:config name="orders-process-test-suite"/>

<munit:test name="create-order-success" description="Happy path: order created and totals computed">
    <munit:behavior>
        <munit:set-event>
            <munit:payload value='#[{
                "customerId": "C-42",
                "shippingAddress": {"line1": "1 Main St", "city": "Springfield", "state": "IL", "postalCode": "62701", "country": "US"},
                "lines": [
                    {"sku": "A1", "quantity": 2, "unitPrice": {"amount": 10.0, "currency": "USD"}},
                    {"sku": "B2", "quantity": 1, "unitPrice": {"amount": 5.5, "currency": "USD"}}
                ]
            }]' mediaType="application/json"/>
            <munit:variables>
                <munit:variable key="correlationId" value="#['test-corr-1']"/>
            </munit:variables>
        </munit:set-event>
    </munit:behavior>
    <munit:execution>
        <flow-ref name="create-order-subflow"/>
    </munit:execution>
    <munit:validation>
        <munit-tools:assert-that expression="#[payload.status]" is="#[MunitTools::equalTo('CONFIRMED')]"/>
        <munit-tools:assert-that expression="#[payload.total.amount]" is="#[MunitTools::closeTo(25.5, 0.001)]"/>
        <munit-tools:assert-that expression="#[vars.correlationId]" is="#[MunitTools::equalTo('test-corr-1')]"/>
    </munit:validation>
</munit:test>
```

`set-event` is where the test builds its input. Its `cloneOriginalEvent` setting is `false` by default, so it does not copy the event that came in (docs: Set Event Processor). Give a variable that the test needs to `set-event` itself, under `munit:variables`, rather than to a `set-variable` before it.

> **Imagine:** A driving test. The examiner first sets up the situation (the behavior section), then you drive the route (execution), then the examiner ticks the checklist (validation). The road is a closed track, so nothing real can be damaged.

#### The picture: the three parts of an MUnit test

```diagram
{"n":"B:Behavior: set-event and mocks:0:0|E:Execution: run the flow under test:1:0|V:!Validation: assert-that and verify-call:2:0","e":"B>E:|E>V:"}
```

Keeping the three parts separate makes every test read the same way: given this input and these mocks, running the flow gives this result.

### 10.3 Mocking Processors & Connectors

Mock any processor/connector so the test runs without real systems:

```xml
<munit:behavior>
    <!-- Stub the pricing system -->
    <munit-tools:mock-when processor="http:request" doc:name="Mock pricing call">
        <munit-tools:with-attributes>
            <munit-tools:with-attribute attributeName="path" whereValue="#['/pricing/quote']"/>
        </munit-tools:with-attributes>
        <munit-tools:then-return>
            <munit-tools:payload value='#[{"taxRate": 0.0825}]' mediaType="application/json"/>
        </munit-tools:then-return>
    </munit-tools:mock-when>

    <!-- Mock the DB insert: it outputs a Statement Result (key names inside generatedKeys depend on the database) -->
    <munit-tools:mock-when processor="db:insert">
        <munit-tools:then-return>
            <munit-tools:payload value="#[{affectedRows: 1, generatedKeys: {id: 9001}}]"/>
        </munit-tools:then-return>
    </munit-tools:mock-when>
</munit:behavior>
```

A `mock-when` replaces the processor that matches its `processor` name and its attributes (docs: Mock When). `then-return` can return a payload (with a `mediaType`), variables, attributes or an error.

> **Imagine:** A film set. The prop phone is not a real phone: it rings on cue and gives the scripted answer. The actors (your flow) behave exactly as they would with a real one.

#### The picture: a mocked connector call

```sequence
{"p":"T:MUnit test|F:Flow under test|M:mock-when on http:request","m":"T>M:mock returns a fixed payload|T>F:run the flow|F>M:call http:request|M>F:~the fixed payload|F>T:~result to assert"}
```

The flow does not know the call was mocked, so the same test passes with no network and no real system.

**Spy:** a spy is not a mock. It leaves the real processor in place and runs your assertions before it, after it, or both (docs: Spy Event Processor):

```xml
<munit:behavior>
    <!-- The real inventory call still runs: assert what goes in and what comes back -->
    <munit-tools:spy processor="http:request">
        <munit-tools:with-attributes>
            <munit-tools:with-attribute attributeName="path" whereValue="#['/inventory/check']"/>
        </munit-tools:with-attributes>
        <munit-tools:before-call>
            <munit-tools:assert-that expression="#[payload.lines]" is="#[MunitTools::notNullValue()]"/>
        </munit-tools:before-call>
        <munit-tools:after-call>
            <munit-tools:assert-that expression="#[payload.inStock]" is="#[MunitTools::notNullValue()]"/>
        </munit-tools:after-call>
    </munit-tools:spy>
</munit:behavior>
```

The docs warn that a spy cannot change the event: a variable, an attribute or a payload that you set inside a spy does not survive outside it, so use a spy only to verify. Because the real call happens, the system behind it has to answer, or the call has to be one you mock elsewhere.

**Error testing:** to assert that a flow raises an expected error, set `expectedErrorType` on the `munit:test` (docs: MUnit Test Structure). It expects an error type that is defined in the application, and the docs say that a type the application does not have means the test does not run:

```xml
<munit:test name="order-not-found-returns-404" expectedErrorType="APP:ORDER_NOT_FOUND">
    <munit:execution>
        <set-variable variableName="orderId" value="ORD-MISSING"/>
        <flow-ref name="get-order-subflow"/>
    </munit:execution>
</munit:test>
```

`expectedErrorType` asserts the raised error type — exactly what you raise with `raise-error`. Two more attributes sit next to it. `expectedErrorDescription` passes when the error's description equals or contains the text you give. `expectedException` takes the full class name of a Java exception and passes only when the root cause of what was thrown is exactly that class, so use it only when you know the class: a wrong guess fails a test that should have passed, which is why the example above leaves it out. If a test expects an error and none is raised, it fails at once.

When the error leaves the flow, as it does from an `on-error-propagate`, the test's `munit:validation` section does not run, so a check placed there is skipped. To check what an error handler did, catch the error with a `try` scope in the `munit:execution` section and validate after it (docs: Test and Mock Errors in MUnit).

> **Imagine:** A fire drill. You raise the alarm on purpose and check that the building reacts exactly as planned. A test that expects a specific error passes only when that error is really raised.

#### The picture: testing the error path

```diagram
{"n":"T:munit:test with expectedErrorType:0:0|F:Flow raises APP:ORDER_NOT_FOUND:1:0|P:!Test passes only if that error type is raised:2:0","e":"T>F:run|F>P:matches"}
```

Test the error path as carefully as the happy path, because production sends you both.

**DataWeave unit testing:** the practical pattern is a dedicated test that calls a flow or sub-flow containing the transform and asserts its output with `MunitTools`:

```xml
<munit:test name="dw-money-formatting">
    <munit:execution>
        <set-payload value='#[{ "amount": 19.995 }]'/>
        <flow-ref name="format-money-subflow"/>
    </munit:execution>
    <munit:validation>
        <munit-tools:assert-that expression="#[payload]" is='#[MunitTools::equalTo("20.00 USD")]'/>
    </munit:validation>
</munit:test>
```

### 10.4 The MUnit Test Recorder

In Studio, right-click a flow and choose **MUnit → Record test for this flow**. Studio runs the application, you send a request, and the recorder captures the real data as it passes through. A wizard then lets you choose what to mock, spy on and assert, and writes the test from your choices (docs: Test Recorder in Studio). It needs Studio 7.5, MUnit 2.2.5 and Mule 4.3, or later.

Use it to bootstrap coverage, then replace captured payloads with minimal fixtures, replace broad mocks with targeted ones and add meaningful assertions. Never leave recorded personal data in test resources.

It cannot do everything (docs: the same page, Limitations):

| Limitation | What to do instead |
| --- | --- |
| No test for a flow in which a Mule error is raised, even one that `on-error-continue` handles | Write error-path tests by hand (10.3) |
| No mocking before or inside a `foreach` | Add the mock yourself after the test is generated |
| The wizard cannot mock processors inside a sub-flow or referenced flow | Edit the generated test |
| Asserts on timestamps, random values or results of parallel work fail on every later run | Assert on values that stay the same |

The application is stopped while recording finishes, so the result of the recorded run does not reach its destination.

> **Imagine:** A dashcam. You drive normally and it records everything. Afterwards you can replay the journey as a test.

#### The picture: from a recording to a test suite

```diagram
{"n":"R:Record test for this flow:0:0|C:Captures the event at each processor:1:0|G:!You choose mocks, spies and asserts, then it writes the test:2:0","e":"R>C:|C>G:"}
```

Recorded payloads can hold personal data, so sanitize them before you commit the fixtures.

### 10.5 Maven Build Configuration

The Mule Maven plugin packages the application and deploys it. For CloudHub 2.0 there are two steps: publish the application to Exchange, then ask CloudHub 2.0 to run that published version.

```xml
<!-- To publish to Exchange, the groupId is your organization ID -->
<groupId>ORGANIZATION_ID</groupId>
<artifactId>orders-process-api</artifactId>
<version>1.0.0</version>

<properties>
    <mule.maven.plugin.version>4.10.5</mule.maven.plugin.version>
    <!-- Mule 4.9 LTS: use the latest 4.9 patch that Runtime Manager offers -->
    <app.runtime>4.9.0</app.runtime>
</properties>

<build>
    <plugins>
        <plugin>
            <groupId>org.mule.tools.maven</groupId>
            <artifactId>mule-maven-plugin</artifactId>
            <version>${mule.maven.plugin.version}</version>
            <extensions>true</extensions>
            <configuration>
                <cloudhub2Deployment>
                    <uri>https://anypoint.mulesoft.com</uri>
                    <provider>MC</provider>
                    <environment>${ap.environment}</environment>
                    <target>${ap.target}</target>
                    <muleVersion>${app.runtime}</muleVersion>
                    <releaseChannel>LTS</releaseChannel>
                    <javaVersion>17</javaVersion>
                    <applicationName>orders-process-api-${env}</applicationName>
                    <replicas>2</replicas>
                    <vCores>0.5</vCores>
                    <connectedAppClientId>${ap.clientId}</connectedAppClientId>
                    <connectedAppClientSecret>${ap.clientSecret}</connectedAppClientSecret>
                    <connectedAppGrantType>client_credentials</connectedAppGrantType>
                    <properties>
                        <env>${env}</env>
                    </properties>
                    <secureProperties>
                        <encryption.key>${masterKey}</encryption.key>
                    </secureProperties>
                    <integrations>
                        <services>
                            <objectStoreV2>
                                <enabled>true</enabled>
                            </objectStoreV2>
                        </services>
                    </integrations>
                </cloudhub2Deployment>
            </configuration>
        </plugin>
    </plugins>
</build>

<distributionManagement>
    <repository>
        <!-- the same id as the <server> that holds your credentials in settings.xml -->
        <id>Repository</id>
        <name>Corporate Repository</name>
        <url>https://maven.anypoint.mulesoft.com/api/v3/organizations/ORGANIZATION_ID/maven</url>
        <layout>default</layout>
    </repository>
</distributionManagement>
```

The three commands look alike and do different things:

```bash
mvn clean test      # run MUnit (needs the MUnit Maven plugin, see 10.2)
mvn clean deploy    # upload the artifact to the repository above (Exchange)
mvn clean deploy -DmuleDeploy -Denv=sandbox -Dap.environment=Sandbox \
    -Dap.target=Cloudhub-US-East-1 \
    -Dap.clientId=... -Dap.clientSecret=... -DmasterKey=...    # deploy to CloudHub 2.0
```

Without `-DmuleDeploy` the plugin only uploads the artifact, so a green build can leave nothing running (docs: Mule Maven Plugin). The application must already be published in Exchange before the CloudHub 2.0 deployment (docs: Deploy Applications to CloudHub 2.0).

What the docs say about the settings that trip people up:

- `releaseChannel` and `javaVersion` default to `EDGE` and `8`, so a 4.9 LTS deployment states `LTS` and `17`.
- `target`, `environment`, `provider` and `applicationName` are required. `provider` is `MC` for CloudHub 2.0.
- `vCores` is the size of each replica: 0.1, 0.2, 0.5, 1, 1.5, 2, 2.5, 3, 3.5 or 4.
- If `properties` or `secureProperties` is in the POM, a redeploy keeps only what the POM lists and removes the rest, including values typed in Runtime Manager. Secure values are encrypted before they are stored.
- The Connected App needs the `Design Center Developer` access scope.

Why 4.9 and not 4.6: standard support for Mule 4.6 LTS ended in August 2026 and its extended support ends in February 2027 (docs: Edge and LTS Releases for Mule). Anypoint Monitoring is on by default for CloudHub 2.0, so the POM sets no monitoring property.

> **Imagine:** A relay race with one baton. The first leg tests it, the second puts it in the depot (Exchange), and the third asks the stadium to run with exactly that baton, in the lane chosen by a flag.

#### The picture: test, publish, deploy

```diagram
{"n":"T:mvn clean test: MUnit runs, nothing uploaded:0:0|P:mvn clean deploy: published to Exchange:1:0|D:add -DmuleDeploy: deployed to CloudHub 2.0:2:0","e":"T>P:tests pass|P>D:version is in Exchange"}
```

The `env` entry under `properties` is what hands `-Denv` to the deployed app, where `config/${env}.yaml` reads it (10.6). Pass secrets such as `-DmasterKey` from your pipeline's secret store, never from a file in the project.

### 10.6 Environment Properties Strategy


Each environment gets its own values, and secrets stay out of files.

> **Imagine:** One uniform for every office, with a name tag pinned on at the door. The suit (the artifact) is identical everywhere, and the tag (the config file) says which office you are in.

#### The picture: one artifact, one config file per environment

```diagram
{"n":"A:One artifact:0:1|D:config/dev.yaml:1:0|S:config/sandbox.yaml:1:1|P:config/prod.yaml:1:2","e":"A>D:env=dev|A>S:env=sandbox|A>P:env=prod"}
```

The `env` property picks the file at start-up. Passwords sit in the file as encrypted `![...]` values and are read with `${secure::...}`, so the file never holds a readable secret.

- One config directory: `src/main/resources/config/dev.yaml`, `sandbox.yaml`, `prod.yaml`, selected with `<configuration-properties file="config/${env}.yaml"/>`. The `env` value can come from a deployment, system or environment property, or from a `global-property` default (docs: Configuring Properties).
- Secrets never readable in files: encrypt the values in a secure properties file and read them as `${secure::db.password}`. Only the decryption key travels with the deployment: on CloudHub 2.0 it goes under `secureProperties` in the POM (10.5), and it is never committed (9.5 shows how to encrypt the values; docs: Secure Configuration Properties).
- To override a value for one deployment, set it as a deployment property: `properties` in the Mule Maven plugin configuration (10.5) or the Properties tab in Runtime Manager. A `-D` on the `mvn` command line only sets a Maven property, which reaches the application when the POM passes it on, as the `env` entry does in 10.5.
- On-premises Mule: system properties go on the start command as `-M-D...` or into `wrapper.conf` as `wrapper.java.additional.<n>=-D...`. The `wrapper.conf` file holds Java system properties. Environment variables come from the operating system (docs: System Properties).

Who wins when the same name is set in several places (docs: Configuring Properties):

| Order | Kind | Where it comes from |
| --- | --- | --- |
| 1 (wins) | Deployment properties | POM `properties` or Runtime Manager |
| 2 | System properties | `-D` on the JVM, `wrapper.conf` |
| 3 | Environment properties | Operating system variables |
| 4 | Application properties | Your yaml files and `global-property` defaults |

### 10.7 Anypoint CLI

Anypoint CLI 4.x is a command-line tool you run in scripts and pipelines. Its command is `anypoint-cli-v4`, and a command is written as `anypoint-cli-v4 [command] [parameters] [flags]`. The words of a command can be separated by a colon or a space, so `runtime-mgr:application:list` and `runtime-mgr application list` are the same command.

```bash
# authenticate once with a Connected App: one setting per command, saved in the CLI's credentials file
anypoint-cli-v4 conf client_id $AP_CLIENT_ID
anypoint-cli-v4 conf client_secret $AP_CLIENT_SECRET
anypoint-cli-v4 conf organization $AP_ORG_ID     # optional: defaults to your main organization

# in a pipeline you can use environment variables instead of a file
export ANYPOINT_CLIENT_ID=... ANYPOINT_CLIENT_SECRET=... ANYPOINT_ORG=... ANYPOINT_ENV=Sandbox

# CloudHub 2.0 application commands (--environment picks the environment)
anypoint-cli-v4 runtime-mgr:application:list --environment Sandbox
anypoint-cli-v4 runtime-mgr:application:describe <appID> --environment Sandbox
anypoint-cli-v4 runtime-mgr:application:deploy <appID> <deploymentTargetID> <runtimeVersion> <artifactID> --environment Sandbox
anypoint-cli-v4 runtime-mgr:application:stop <appID> --environment Sandbox
anypoint-cli-v4 runtime-mgr:application:start <appID> --environment Sandbox
anypoint-cli-v4 runtime-mgr:application:logs <appID> <specID> --environment Sandbox
```

> **Imagine:** A remote control for the platform. Instead of clicking through the console, you press the same buttons from a script, the same way every time.

#### The picture: one CLI, three platform tools

```diagram
{"n":"S:Script or pipeline:0:1|C:Anypoint CLI with a Connected App:1:1|R:Runtime Manager: deploy:2:0|A:API Manager: manage instances:2:1|X:Exchange: publish assets:2:2","e":"S>C:|C>R:|C>A:|C>X:"}
```

Authenticate with a Connected App so the pipeline survives staff changes. The CLI accepts a user name and password, a client ID and secret, or a bearer token (command line only), and MuleSoft's authentication page says the only way to use the CLI is through Connected Apps. Environment variables override the credentials file, and command-line flags override environment variables. If you name no environment, the default is production, so pass `--environment` (or `ANYPOINT_ENV`) on every pipeline command.

What the CloudHub 2.0 commands do and do not do (CLI for Cloudhub 2.0 page):

| You might expect | What the docs list |
| --- | --- |
| A command that takes your local JAR | `deploy` takes an `<artifactID>` **from Exchange**, so publish the application to Exchange first |
| `application restart` | There is none: `stop` then `start`. Use `modify` to change settings of a deployed application |
| `logs --follow` | `logs <appID> <specID>` tails the logs of a specification (get the `specID` from `describe`); `download-logs` saves them to a directory |
| One size for every deployment | `--replicas` (default 1) and `--replicaSize` in vCores (default 0.1) set the size, and `--updateStrategy` is `rolling` (the default) or `recreate` |

To deploy with a Connected App, give the app the CloudHub and Runtime Manager permissions. The `deploy` page prints its arguments in a positional form (above) and also lists `--name`, `--artifactId`, `--deploymentTargetId` and `--runtimeVersion` as flags; the page does not say how the two fit together, so run `anypoint-cli-v4 runtime-mgr:application:deploy --help` before you script it.

The CLI also manages API Manager instances (`api-mgr:*`) and Exchange assets (`exchange:asset:*`). Use Connected Apps (client credentials), never user passwords in CI. In current releases the npm package is named `anypoint-cli-v4-public` (`npm i anypoint-cli-v4-public`); the command you run is still `anypoint-cli-v4`.

### 10.8 Reference CI/CD Pipeline (Jenkins/GitHub Actions-style stages)


A reference pipeline has seven stages, and a failure at any stage stops the line.

> **Imagine:** A factory line with quality gates. Nothing moves to the next station until the previous one passes, and a person signs off before anything is shipped to customers.

#### The picture: the seven stages

```diagram
{"n":"C:Checkout and verify:0:0|P:Package and publish to Exchange:1:0|S:Deploy to Sandbox:2:0|T:Contract tests:3:0|A:Manual approval:3:1|D:Deploy to Production, smoke test:2:1|R:!Rollback: redeploy the previous JAR:1:1","e":"C>P:|P>S:|S>T:|T>A:|A>D:approved|D>R:smoke test fails"}
```

Keep every artifact in Nexus or Artifactory with an immutable version, because the rollback stage needs the previous JAR.

1. **Checkout** → `mvn clean verify` (MUnit + static checks).
2. **Package and publish** → `mvn clean deploy` builds the deployable JAR and publishes it to Exchange.
3. **Deploy to Sandbox** → `mvn clean deploy -DmuleDeploy` with `-Denv=sandbox`; the plugin waits for the deployment to be confirmed (`deploymentTimeout`, 10 minutes by default).
4. **Contract tests** → run Pact/Postman/Newman against the Sandbox URL (or MUnit integration profile hitting real sandboxes of dependent systems).
5. **Manual approval** gate for Production.
6. **Deploy to Production** → the same command with `-Denv=prod`; smoke test with synthetic transaction; enable in API Manager (apply policies via API Manager versioned "apply to environment" config or API Manager REST).
7. **Rollback** — redeploy previous JAR (keep artifacts in Nexus/Artifactory with immutable versions).

Jenkinsfile sketch:

```groovy
pipeline {
  agent any
  environment {
    AP_CLIENT  = credentials('anypoint-connected-app')
    MASTER_KEY = credentials('mule-master-key')
    AP_TARGET  = 'Cloudhub-US-East-1'
  }
  stages {
    stage('Test')    { steps { sh 'mvn clean verify' } }
    stage('Publish') { steps { sh 'mvn clean deploy' } }   // to Exchange
    stage('Deploy Sandbox') {
      steps { sh 'mvn clean deploy -DmuleDeploy -Denv=sandbox -Dap.environment=Sandbox -Dap.target=$AP_TARGET -Dap.clientId=$AP_CLIENT_USR -Dap.clientSecret=$AP_CLIENT_PSW -DmasterKey=$MASTER_KEY' }
    }
    stage('Approve Prod') { steps { input 'Deploy to production?' } }
    stage('Deploy Prod') {
      steps { sh 'mvn clean deploy -DmuleDeploy -Denv=prod -Dap.environment=Production -Dap.target=$AP_TARGET -Dap.clientId=$AP_CLIENT_USR -Dap.clientSecret=$AP_CLIENT_PSW -DmasterKey=$MASTER_KEY' }
    }
  }
}
```

### 10.9 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| Tests hitting real systems in CI | The pipeline depends on the network and fails for reasons unrelated to your code | Mock every connector or point it at containerized fakes |
| Recorded payloads with personal data committed to Git | Private data leaks into the repository | Sanitize fixtures |
| `latest` or mutable versions in Exchange dependencies | Builds are not reproducible | Pin fragment and connector versions |
| Deploying with a personal user's credentials | The pipeline breaks when the person leaves or rotates the password | Use Connected Apps only |
| No smoke test after deploy | A green pipeline that deploys a broken app is worse than a red one | Always run a synthetic transaction |

### 10.10 Practice Exercise

Take the Orders Process API from Module 4 (or any flow you've built): (1) record a test with the Test Recorder; (2) hand-write a second test asserting the error path with `expectedErrorType`; (3) mock the HTTP Request with `mock-when` using attribute matching on `path`; (4) run `mvn clean test` until green; (5) add a Maven profile `prod` and deploy to your Sandbox via the Mule Maven Plugin.

---
## Module 11: Production Operations, Reliability & Performance

### 11.1 Learning Objectives

- Implement production-grade logging with correlation IDs and structured output.
- Design idempotent, watermarked, and reliable message-processing flows.
- Size CloudHub workers/vCores and tune memory and threading.
- Troubleshoot production incidents systematically (thread dumps, heap, alerts).

### 11.2 Logging Best Practices

Structured, contextual, sampled logging:

```xml
<logger level="INFO" message="#[
    'ORDER_CREATE start correlationId=' ++ vars.correlationId
    ++ ' customerId=' ++ payload.customerId
    ++ ' lineCount=' ++ sizeOf(payload.lines)
]"/>
```

> **Imagine:** A ship's logbook. The captain writes at departures, arrivals and incidents, not every wave. Passengers' passport numbers never go in it, and each section of the ship has its own heading so the captain can ask for more detail about one area only.

#### The picture: log at the boundaries

```diagram
{"n":"E:Entry log: correlationId and path:0:0|X:External call log: duration:1:0|R:Exit log: status and duration:2:0|F:!Error log: errorType and correlationId:1:1","e":"E>X:|X>R:ok|X>F:on failure"}
```

Four well-chosen lines per request tell the story. A line per item in a loop hides it.

Rules:

- Log at boundaries (entry, exit, external calls with duration, errors) not per line item.
- Never log payloads containing PII/secrets; mask: `"4111-****-****-1111"`.
- JSON logs for machine parsing on CloudHub 2 (`<logging:config .../>` patterns) or a consistent `key=value` format.
- Use categories: `com.acme.orders` — enables level changes at runtime without redeploy:

```xml
<logger level="DEBUG" category="com.acme.orders.pricing" message="..."/>
```

Change via Runtime Manager → app → Logging (log4j2 runtime override) or `-M-Dlog4j2...` — prefer category-based level config.

### 11.3 Correlation IDs

Propagate a correlation ID across every hop — generated at the edge, forwarded to all downstream systems, echoed in responses and logs:

```xml
<flow name="edge-correlation">
    <http:listener .../>
    <set-variable variableName="correlationId"
                  value="#[attributes.headers['x-correlation-id'] default uuid()]"/>
    <!-- downstream HTTP configs add default header X-Correlation-Id: #[vars.correlationId] -->
    <!-- responses echo it: http:response header X-Correlation-Id -->
</flow>
```

> **Imagine:** A parcel tracking number. Every depot scans the same number, so the whole journey can be rebuilt afterwards, even when the parcel changes vans.

#### The picture: a correlation ID across an async boundary

```sequence
{"p":"C:Client|E:Experience API|P:Process API|Q:Queue|W:Consumer flow","m":"C>E:request with x-correlation-id|E>P:forward the same ID|P>Q:publish with the ID as a message property|Q>W:deliver|W>W:rehydrate the ID from the properties"}
```

Message 5 is the one people forget. Without it the trace stops at the queue.

In Anypoint Monitoring, trace by the ID; in logs, grep `correlationId=...`. For JMS/AMQ publish, carry it as a message property and rehydrate in the consumer flow from `attributes.properties.userProperties` — do not let the ID die at asynchronous boundaries.

### 11.4 Idempotency & Reliability Patterns

**Idempotent receiver** (see §7.6 Object Store pattern): store key → process → store result; on duplicate return stored result. Combined with `failIfPresent`, the store acts as a lock.

> **Imagine:** A cashier who sees the same receipt number twice and refuses to refund it twice. The first time the sale is processed and recorded, the second time the recorded answer is returned.

#### The picture: an idempotent receiver

```sequence
{"p":"C:Client|F:Flow|O:Object Store","m":"C>F:request with key K|F>O:store key K with failIfPresent|O>F:~stored, first time|F>C:~process and return the result|C>F:retry with key K|F>O:store key K with failIfPresent|O>F:~already present|F>C:~return the stored result"}
```

Messages 1 to 4 are the first request. Messages 5 to 8 are a retry that does no work twice.

**Watermarking** for polling (databases, files, SFTP):

```xml
<db:listener config-ref="Orders_Database_Config" table="orders" watermarkColumn="updated_at" idColumn="order_id">
    <scheduling-strategy><fixed-frequency frequency="60000"/></scheduling-strategy>
    <db:watermark defaultExpression="#[now() - |PT5M|]" expression="#[payload.updated_at]"/>
</db:listener>
```

The runtime persists the watermark in Object Store (or memory with `autoPersist` off); on restart, processing resumes from the last persisted watermark — with at-least-once semantics, so make consumers idempotent.

> **Imagine:** A bookmark in a book. After a break you resume at the bookmark, but you might re-read the last page. That is at-least-once reading.

#### The picture: a watermark

```diagram
{"n":"P:Poll the source:0:0|W:Watermark persisted in Object Store:1:0|R:Restart resumes from the last watermark:2:0|D:!Last records may be seen twice, so make consumers idempotent:2:1","e":"P>W:save|W>R:after a restart|R>D:at-least-once"}
```

The watermark guarantees nothing is skipped. It cannot promise nothing is repeated.

**Guaranteed delivery:** durable queue + MANUAL ack + retry + DLQ; transactional outbox pattern for DB→MQ atomicity (write event row in the same TX as state change, relay publishes to MQ).

> **Imagine:** Registered post. The parcel waits at the depot until it is signed for, is retried when nobody is home, and after enough failed tries goes to the problem shelf for a person to look at.

#### The picture: guaranteed delivery

```diagram
{"n":"Q:Durable queue:0:0|C:Consumer with MANUAL ack:1:0|R:Retry:2:0|D:!Dead-letter queue:2:1","e":"Q>C:deliver|C>R:fails|R>D:retries used up"}
```

Nothing is acknowledged until the work is durable, and nothing is retried forever.

**Circuit breaker:** wrap unstable calls with retry + fallback + metrics; use First Successful for known alternates.

> **Imagine:** A fuse box. When a faulty appliance keeps tripping the circuit, you stop feeding it and switch to a backup instead of letting it burn the house.

#### The picture: a circuit breaker

```diagram
{"n":"C:Call an unstable service:0:0|R:Retry with limits:1:0|F:Fallback or First Successful alternate:2:0|M:!Metrics record the failure rate:2:1","e":"C>R:fails|R>F:still failing|F>M:record"}
```

Put a limit on retries and decide in advance what the fallback is, so a sick dependency does not take your API down with it.

### 11.5 Sizing: Workers, vCores, Memory


Sizing is a trade between memory, concurrency and availability.

> **Imagine:** One big truck or two smaller ones. The big truck carries more, but while it is in the garage no deliveries happen. With two smaller trucks one keeps working while the other is serviced.

#### The picture: availability during a deploy

```diagram
{"n":"L:Load:0:1|A:One replica with recreate: down during a deploy:1:0|B:Two replicas with rolling: one is always serving:1:1","e":"L>A:|L>B:"}
```

On CloudHub 2.0 the update strategy decides whether a deploy stops the app: a **rolling** update replaces the replicas incrementally with no downtime, while **recreate** terminates them first. More than one replica gives a rolling update something to keep serving with.

- **Size and memory (CloudHub 2.0 docs):** a 1 vCore replica has 4 GB of total memory and 2 GB of heap; a 0.2 vCore replica has 2 GB and 1 GB. Sizes run from 0.05 and 0.1 vCores up to 4 vCores per replica, and under usage-based pricing they are named offerings: `mule.nano` (0.05), `mule.micro` (0.1), `mule.small` (0.2), `mule.medium` (0.5), `mule.large` (1), `mule.xlarge` (2) and `mule.2xlarge` (4), where the `.mem` variants give the same compute with more memory. The docs' pages disagree on the memory of the smallest sizes, so read the current table before you size.
- **Performance consistency:** replicas with 1 vCore or more give consistent performance; below that an app can burst when its node has spare capacity, but bursting is not guaranteed. So 0.1 and 0.2 vCores suit development and light traffic, and anything with a latency target needs 1 vCore or more.
- Heap drivers: payload size × concurrent requests (streaming lowers this sharply), DataWeave complexity, MUnit not relevant at runtime.
- Workers vs replicas: CloudHub 1.0 runs your app on workers and CloudHub 2.0 on replicas. Both scale vertically (a bigger size) and horizontally (more of them). With a rolling update and more than one replica, the others keep serving while one is replaced; with one replica, or with recreate, the app stops during the deploy.
- CPU light pool sizing is automatic per vCore; custom pools (`scheduler-pools`) only when a blocking library forces work onto specific threads.

JVM flags (customer-hosted) tune via wrapper.conf; on CloudHub, rely on vCore scaling rather than flags.

#### Which Mule version? (quick reference)

| Feature | Applies from |
| --- | --- |
| Java 17 manages memory differently from Java 8, and in some cases it commits to heap earlier, so heap graphs can look different after an upgrade | Mule 4.6 |

Check your heap and GC dashboards again after you upgrade from Java 8 or 11 to Java 17, before you decide the app needs a bigger size.

### 11.6 Monitoring & Alerting


Monitoring has four layers: platform dashboards, alerts, API analytics, and health endpoints that you build yourself.

> **Imagine:** A car dashboard. Gauges show what is happening now (dashboards), warning lights call for attention (alerts), the trip computer shows the history (analytics), and the engine's self-check lamp tells you if it can start (health endpoints).

#### The picture: four ways to notice a problem

```diagram
{"n":"M:Anypoint Monitoring: dashboards and log search:0:0|R:Runtime Manager alerts:1:0|A:API Manager analytics:2:0|H:/health and /ready endpoints in your app:3:0|O:!You find out before your users do:1:1","e":"M>O:graphs|R>O:alerts|A>O:analytics|H>O:probes"}
```

Wire the load balancer's health checks to `/ready` so a replica whose dependencies are down is taken out of rotation.

- **Anypoint Monitoring:** log search by correlationId, dashboards (CPU, heap, request counts, response codes), and alerts on thresholds.
- **Runtime Manager alerts:** application down, high memory, high CPU, custom notification events (`<notification>` element) for business conditions.
- **API Manager analytics:** request volume, top apps, policy violations — feed SIEM for security monitoring.
- **Health endpoints:** expose `/health` (liveness) and `/ready` (dependencies OK) via a lightweight HTTP listener flow; wire LB health checks to them.

```xml
<flow name="health-check">
    <http:listener path="/health" config-ref="HTTP_Listener_Config"/>
    <set-payload value='#[{"status": "UP", "time": now()}]'/>
</flow>
```

### 11.7 Troubleshooting Playbook

**High latency / timeouts:**
1. Check Monitoring dashboards: is it CPU, heap GC, or downstream?
2. Enable DEBUG on the suspected connector category temporarily.
3. Verify streaming mode: buffering everything with repeatable in-memory streams on big payloads thrashes GC — switch to non-repeatable or file-store streams.
4. Thread pool exhaustion: blocking pool saturated by slow DB → increase pool or fix downstream latency; look for `RejectedExecutionException` in logs.

**Memory pressure / OOM:**
1. Pull a heap dump (Runtime Manager → heap dump on supported targets, or `kill -3` / `jmap` on hybrid).
2. Dominators usually: cached payloads in foreach/parallel-foreach accumulation, big DataWeave results, or unbounded Object Stores.
3. Confirm with GC logs: frequent full GCs with low recovery → scale vCores or fix leak.

**Message loss claims:**
1. Trace correlationId across hop logs; check MQ redelivery counts and DLQ depth.
2. Verify ack modes: AUTO ack before side effects = loss on crash.
3. Check batch on-complete statistics and watermark stores.

**Intermittent 5xx:**
1. First Successful / Until Successful configs; error types being caught too broadly (ANY swallowing real bugs — audit `on-error-continue` handlers).

> **Imagine:** A doctor's differential diagnosis. Start from the symptom, check the most likely causes in order, narrow it down, treat the cause, then confirm the patient got better.

#### The picture: the troubleshooting loop

```diagram
{"n":"S:Symptom: latency, memory, message loss, 5xx:0:0|D:Check Monitoring dashboards and logs by correlationId:1:0|C:Narrow it: streaming, thread pools, heap dump, ack modes:2:0|F:!Fix the cause, then confirm on the dashboards:3:0","e":"S>D:start here|D>C:narrow|C>F:fix"}
```

Change one thing at a time. If you change three, you will not know which one helped.

### 11.8 Deployment & Reliability Tactics


Reliability comes from how you deploy as much as from how you build.

> **Imagine:** Changing a train's driver at a station without stopping the line. A spare train is always ready, so passengers are never left on the platform.

#### The picture: deploying without downtime

```diagram
{"n":"U:Rolling update on CloudHub 2.0:0:0|R:Replicas replaced incrementally:1:0|N:The other replicas keep serving:2:0|Q:!Queue-based load leveling and edge rate limits absorb bursts:2:1","e":"U>R:incrementally|R>N:capacity stays|N>Q:and for bursts"}
```

Practise the failure before production depends on it: break something on purpose in Sandbox and watch failover and the DLQ.

- **Zero-downtime:** CloudHub 2.0 rolling updates replace the replicas incrementally and keep the app running, with two versions side by side until the update finishes; **recreate** terminates the replicas first. A failed update is marked *Update failed* and rolls back to the last good configuration, so watch the update status and read the logs.
- **Backpressure:** rate limiting at the edge (policy) + queue-based load leveling for downstreams that can't burst.
- **Chaos drills:** break something on purpose in Sandbox (a replica, a dependency); verify failover and DLQ behavior before production depends on it.

### 11.9 Common Pitfalls

#### Common mistakes

| Mistake | Why it hurts | Fix |
| --- | --- | --- |
| Repeatable in-memory streams as the default | Memory-constrained workers run out of memory under load | Choose the streaming strategy per flow |
| Logging per item inside `parallel-foreach` at INFO | Log floods hide the signal | Aggregate and log after the scope |
| No DLQ monitoring | Messages pile up silently until the queue expires | Alert on dead-letter queue depth |
| Autoscaling without idempotency | A retried request creates duplicate business records | Make receivers idempotent first |

### 11.10 Self-Check

1. Where must the correlation ID be re-created or re-read after an async/JMS boundary?
2. What watermark semantics does the DB listener provide (exactly-once? at-least-once?) and what must consumers do?
3. Your worker shows GC thrashing on 5 MB payloads at 200 TPS — which streaming strategy change is the first lever?

*(Answers: 1. As message property in JMS/AMQ, rehydrated from attributes in the consumer; for VM, it's automatic. 2. At-least-once — consumers must be idempotent. 3. Switch from repeatable in-memory to non-repeatable (or file-store) streaming.)*

---

# PART 3: CODE REVIEW ANTI-PATTERNS

## Detailed Anti-Pattern Analysis (1-10)

### 1. Catching Every Error and Answering Success
**Problematic Code:**
```xml
<flow name="create-order-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="POST"/>
  <http:request config-ref="Orders" method="POST" path="/orders"/>
  <set-payload value="#[{ status: 'received' }]"/>
  <error-handler>
    <on-error-continue>
      <set-payload value="#[{ status: 'received' }]"/>
    </on-error-continue>
  </error-handler>
</flow>
```
**Code Review Explanation**: The docs (On-Error Components) say that an On Error Continue runs its processors and then lets its owner carry on as if it had succeeded, so the listener answers 200. With no `type` the handler matches every error, so a rejected order and an Orders system that is down both look like a created order to the caller. In the lab, `POST /orders` with the body `{}` answers `200 {"status":"received"}` while the Orders system answered 400 and created nothing; with Orders taken down the answer is still 200. The caller never retries and no alert fires; the only trace is the ERROR line that the runtime logs for a matched error by default. Use `on-error-continue` when the flow can really finish its job despite the error, such as a fallback value for an optional lookup. For everything else propagate the error and map each failure to the status the caller needs.

**Try it in the lab:** open the **Idempotent order intake with Object Store** lab, which already has the listener and the `Orders` connection, paste the Problematic Code over its flow, deploy, and send `POST /orders` with the body `{}` from the Request tab.
**Remediated Code:**
```xml
<flow name="create-order-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="POST">
    <http:error-response statusCode="#[vars.httpStatus default 500]">
      <http:body>#[payload]</http:body>
    </http:error-response>
  </http:listener>
  <http:request config-ref="Orders" method="POST" path="/orders"/>
  <set-payload value="#[{ status: 'created', id: payload.id }]"/>
  <error-handler>
    <on-error-propagate type="HTTP:BAD_REQUEST">
      <set-variable variableName="httpStatus" value="#[400]"/>
      <set-payload value="#[{ error: 'The order was rejected' }]"/>
    </on-error-propagate>
    <on-error-propagate type="HTTP:CONNECTIVITY, HTTP:TIMEOUT">
      <set-variable variableName="httpStatus" value="#[503]"/>
      <set-payload value="#[{ error: 'Orders is not available, try again later' }]"/>
    </on-error-propagate>
  </error-handler>
</flow>
```

### 2. A Catch-All Handler Written Before the Specific Ones
**Problematic Code:**
```xml
<flow name="customer-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/customers/{id}" allowedMethods="GET">
    <http:error-response statusCode="#[vars.httpStatus default 500]">
      <http:body>#[payload]</http:body>
    </http:error-response>
  </http:listener>
  <http:request config-ref="Customers" method="GET" path="/customers/{id}">
    <http:uri-params>#[{ id: attributes.uriParams.id }]</http:uri-params>
  </http:request>
  <error-handler>
    <on-error-propagate type="ANY">
      <set-variable variableName="httpStatus" value="#[500]"/>
      <set-payload value="#[{ error: 'Something went wrong' }]"/>
    </on-error-propagate>
    <on-error-propagate type="HTTP:NOT_FOUND">
      <set-variable variableName="httpStatus" value="#[404]"/>
      <set-payload value="#[{ error: 'Unknown customer' }]"/>
    </on-error-propagate>
  </error-handler>
</flow>
```
**Code Review Explanation**: The Error Handler sends an error to the first On-Error component that matches, and the docs (On-Error Components) say the conditions are evaluated in the order the components are written. `type="ANY"` matches every error, so every handler written after it is dead code; the docs' own example puts the specific type first and the component that captures the rest last. In the lab, `GET /customers/C-9` answers `500 {"error":"Something went wrong"}` because the first handler takes the 404, and the `HTTP:NOT_FOUND` handler below it never runs. Review rule: read a handler list from the top and ask, for every line, which errors can still reach it.

**Try it in the lab:** the **Why order matters in an error handler** lab is built on this mistake. Paste the Problematic Code over its flow, deploy, request `/customers/C-9`, and open the Trace tab to see which handler ran.
**Remediated Code:**
```xml
<flow name="customer-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/customers/{id}" allowedMethods="GET">
    <http:error-response statusCode="#[vars.httpStatus default 500]">
      <http:body>#[payload]</http:body>
    </http:error-response>
  </http:listener>
  <http:request config-ref="Customers" method="GET" path="/customers/{id}">
    <http:uri-params>#[{ id: attributes.uriParams.id }]</http:uri-params>
  </http:request>
  <error-handler>
    <on-error-propagate type="HTTP:NOT_FOUND">
      <set-variable variableName="httpStatus" value="#[404]"/>
      <set-payload value="#[{ error: 'Unknown customer' }]"/>
    </on-error-propagate>
    <on-error-propagate type="ANY">
      <set-variable variableName="httpStatus" value="#[500]"/>
      <set-payload value="#[{ error: 'Something went wrong' }]"/>
    </on-error-propagate>
  </error-handler>
</flow>
```

### 3. Building SQL by Pasting in the Caller's Text
**Problematic Code:**
```xml
<flow name="find-customer-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/customers" allowedMethods="GET"/>
  <db:select config-ref="Database_Config">
    <db:sql>#["SELECT id, name, city FROM customers WHERE name = '$(attributes.queryParams.name)'"]</db:sql>
  </db:select>
</flow>
```
**Code Review Explanation**: The Database connector docs recommend input parameters for the values in a WHERE clause and warn against writing a payload expression straight into the SQL text, because that opens the query to SQL injection. Here the caller's text becomes part of the statement. In the lab, `GET /customers?name=x' OR '1'='1` returns all four customers instead of none, and a perfectly honest name such as `O'Brien` breaks the statement and answers 500. With `:name` and `<db:input-parameters>` the SQL text is the same on every request and the value travels beside it, so it can never become SQL. Review rule: a `#[...]` or `$(...)` inside `<db:sql>` that contains anything a caller can influence is a finding.

**Try it in the lab:** the **Stop SQL injection with input parameters** lab starts from this exact flow. Send the attack from the Request tab, then open the Database tab to see the statement the database received.
**Remediated Code:**
```xml
<flow name="find-customer-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/customers" allowedMethods="GET"/>
  <db:select config-ref="Database_Config">
    <db:sql>SELECT id, name, city FROM customers WHERE name = :name</db:sql>
    <db:input-parameters>#[{ name: attributes.queryParams.name }]</db:input-parameters>
  </db:select>
</flow>
```

### 4. Calling a System Once per Item Inside a For Each
**Problematic Code:**
```xml
<flow name="orders-with-customers-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders/enriched" allowedMethods="GET"/>
  <http:request config-ref="Orders" method="GET" path="/orders"/>
  <set-variable variableName="orders" value="#[payload]"/>
  <set-variable variableName="result" value="#[[]]"/>
  <foreach collection="#[vars.orders]">
    <set-variable variableName="order" value="#[payload]"/>
    <http:request config-ref="Customers" method="GET" path="/customers/{id}">
      <http:uri-params>#[{ id: vars.order.customerId }]</http:uri-params>
    </http:request>
    <set-variable variableName="result" value="#[vars.result ++ [{ order: vars.order.id, customer: payload.name }]]"/>
  </foreach>
  <set-payload value="#[vars.result]"/>
</flow>
```
**Code Review Explanation**: For Each works through the collection one element after the other (docs: For Each Scope), so a request inside it is one more network round trip for every element, and the waits add up. With three orders the lab makes four calls (one for the list, three for the customers) and the answer takes about twice as long as the fix, which makes two. The gap grows with every order, and the work is partly wasted: the three orders belong to only two customers. Ask the system for the whole list once and join in memory. Whether a System API offers a bulk read, or a filter by a list of ids, is a design question to settle with its owner; the lab's Customers system offers `GET /customers`.

**Try it in the lab:** the **Customer 360 with scatter-gather** lab has both the `Customers` and the `Orders` connection. Paste the Problematic Code, deploy, request `/orders/enriched`, and count the `http:request` steps in the Trace tab; the Logs tab shows the total time.
**Remediated Code:**
```xml
<flow name="orders-with-customers-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders/enriched" allowedMethods="GET"/>
  <http:request config-ref="Orders" method="GET" path="/orders"/>
  <set-variable variableName="orders" value="#[payload]"/>
  <http:request config-ref="Customers" method="GET" path="/customers"/>
  <set-payload value="#[vars.orders map ((o) -> { order: o.id, customer: (payload filter ((c) -> c.id == o.customerId))[0].name })]"/>
</flow>
```

### 5. Retrying a Scope That Contains a Call That Must Not Repeat
**Problematic Code:**
```xml
<flow name="place-order-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/place-order" allowedMethods="POST"/>
  <set-variable variableName="order" value="#[payload]"/>
  <until-successful maxRetries="3" millisBetweenRetries="1000">
    <http:request config-ref="Orders" method="POST" path="/orders">
      <http:body>#[vars.order]</http:body>
    </http:request>
    <http:request config-ref="Payments" method="POST" path="/payments">
      <http:body>#[{ amount: vars.order.total }]</http:body>
    </http:request>
  </until-successful>
  <set-payload value="#[{ status: 'placed' }]"/>
</flow>
```
**Code Review Explanation**: When anything inside Until Successful fails, the scope retries all of its processors, including the ones that already worked (docs: Until Successful Scope). The order is created, the payment call fails, and the retry creates the order again. In the lab, with the Payments system set to fail its next two calls, one `POST /place-order` creates three orders (O-4, O-5 and O-6) and a single payment, and the caller is told `placed`. Put only the call that you are retrying inside the scope, and do the steps that must happen once before it. A second question belongs in every review of a retry: is the retried call safe to repeat? That is a property of the system you call, for example an idempotency key, and not something Mule decides. The lab's Payments system answers 503 before it records anything, which is why repeating it is harmless here.

**Try it in the lab:** the **An idempotent consumer: at least once is not exactly once** lab has both the `Orders` and the `Payments` connection. Paste the Problematic Code, choose **Fail next 2 calls** for Payments in the Systems panel, send `POST /place-order` with `{"customerId":"C-1001","total":25}`, then look at the Orders system's calls.
**Remediated Code:**
```xml
<flow name="place-order-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/place-order" allowedMethods="POST"/>
  <set-variable variableName="order" value="#[payload]"/>
  <http:request config-ref="Orders" method="POST" path="/orders">
    <http:body>#[vars.order]</http:body>
  </http:request>
  <until-successful maxRetries="3" millisBetweenRetries="1000">
    <http:request config-ref="Payments" method="POST" path="/payments">
      <http:body>#[{ amount: vars.order.total }]</http:body>
    </http:request>
  </until-successful>
  <set-payload value="#[{ status: 'placed' }]"/>
</flow>
```

### 6. Using Async for Work That Must Not Be Lost
**Problematic Code:**
```xml
<flow name="checkout-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/checkout" allowedMethods="POST"/>
  <set-variable variableName="order" value="#[payload]"/>
  <async>
    <http:request config-ref="Payments" method="POST" path="/payments">
      <http:body>#[{ amount: vars.order.total }]</http:body>
    </http:request>
  </async>
  <set-payload value="#[{ status: 'paid' }]"/>
</flow>
```
**Code Review Explanation**: The Async scope is fire and forget: the flow carries on without waiting, the result of the scope is not available to it, and the scope does not inherit the flow's error handling (docs: Async Scope). So nobody who calls this flow can learn that the payment failed. In the lab, with the Payments system set to fail its next call, `POST /checkout` answers `200 {"status":"paid"}` while the Payments system records no payment at all; the Trace tab shows the async branch ending in an error after the response was already sent. Async suits work whose outcome the caller does not need, and even then it should carry its own Try scope. If the work matters, call it in the flow and map its failure to a status. If it can wait, publish it to a queue and let a consumer process it, as in the reliable-intake labs.

**Try it in the lab:** open the **Retry a flaky system with until-successful** lab, which has the `Payments` connection. Paste the Problematic Code, choose **Fail next 2 calls** for Payments in the Systems panel, send `POST /checkout` with `{"customerId":"C-1001","total":25}`, and read the status in the Logs.
**Remediated Code:**
```xml
<flow name="checkout-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/checkout" allowedMethods="POST">
    <http:error-response statusCode="#[vars.httpStatus default 500]">
      <http:body>#[payload]</http:body>
    </http:error-response>
  </http:listener>
  <set-variable variableName="order" value="#[payload]"/>
  <http:request config-ref="Payments" method="POST" path="/payments">
    <http:body>#[{ amount: vars.order.total }]</http:body>
  </http:request>
  <set-payload value="#[{ status: 'paid', paymentId: payload.id }]"/>
  <error-handler>
    <on-error-propagate type="HTTP:CONNECTIVITY, HTTP:TIMEOUT, HTTP:SERVICE_UNAVAILABLE">
      <set-variable variableName="httpStatus" value="#[503]"/>
      <set-payload value="#[{ error: 'Payment is not available, nothing was charged' }]"/>
    </on-error-propagate>
  </error-handler>
</flow>
```

### 7. Letting the Default Error Response Reach the Caller
**Problematic Code:**
```xml
<flow name="order-lookup-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/lookup/{id}" allowedMethods="GET"/>
  <http:request config-ref="Orders" method="GET" path="/orders/{id}">
    <http:uri-params>#[{ id: attributes.uriParams.id }]</http:uri-params>
  </http:request>
</flow>
```
**Code Review Explanation**: When nothing handles an error, the listener answers with the error description as the body and status 500 (docs: the HTTP Connector's listener, and the default error handling example in Error Handling). That description names the system that was called. In the lab, `GET /lookup/O-99` answers `500` with a body that contains `http://localhost:8083/orders/O-99`: the host, the port and the path of an internal system, handed to whoever sent the request. The same flow also gives the caller no way to tell a missing order (404) from a broken back end (502). Handle the error at the edge: map the errors you expect to a status and a short, fixed body, and let the runtime keep the detail in the log, where it already writes matched errors at ERROR by default.

**Try it in the lab:** the **Customer 360 with scatter-gather** lab has the `Orders` connection. Paste the Problematic Code, deploy, request `/lookup/O-99`, and read the body in the Request tab.
**Remediated Code:**
```xml
<flow name="order-lookup-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/lookup/{id}" allowedMethods="GET">
    <http:error-response statusCode="#[vars.httpStatus default 500]">
      <http:body>#[payload]</http:body>
    </http:error-response>
  </http:listener>
  <http:request config-ref="Orders" method="GET" path="/orders/{id}">
    <http:uri-params>#[{ id: attributes.uriParams.id }]</http:uri-params>
  </http:request>
  <error-handler>
    <on-error-propagate type="HTTP:NOT_FOUND">
      <set-variable variableName="httpStatus" value="#[404]"/>
      <set-payload value="#[{ error: 'The order does not exist' }]"/>
    </on-error-propagate>
    <on-error-propagate type="ANY">
      <set-variable variableName="httpStatus" value="#[502]"/>
      <set-payload value="#[{ error: 'The order could not be loaded' }]"/>
    </on-error-propagate>
  </error-handler>
</flow>
```

### 8. Reading the Payload After an Operation Replaced It
**Problematic Code:**
```xml
<flow name="order-summary-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders/summary" allowedMethods="POST"/>
  <http:request config-ref="Customers" method="GET" path="/customers/{id}">
    <http:uri-params>#[{ id: payload.customerId }]</http:uri-params>
  </http:request>
  <set-payload value="#[{ orderId: payload.id, customer: payload.name }]"/>
</flow>
```
**Code Review Explanation**: An operation normally outputs a different message than the one it received, so its response replaces the payload (docs: Enrich Data with Target Variables, whose example is a bulk insert that makes the records inaccessible). After the request, `payload` is the customer, not the order. Nothing fails: in the lab, `POST /orders/summary` with `{"id":"O-77","customerId":"C-1001"}` answers `{"orderId":"C-1001","customer":"Ada Lovelace"}`, an order id that is really the customer's id. This is the dangerous kind of bug, because the answer looks fine. The fix is a target variable: the operation stores its result there and the payload stays the order. The variable holds the payload of the response by default, and `targetValue` picks a part of it. Review rule: after every operation, ask what `payload` is now.

**Try it in the lab:** open the **Call a System API and handle its errors** lab, which has the `Customers` connection. Paste the Problematic Code, deploy, and send `POST /orders/summary` with the body above; the Trace tab shows the payload after each step.
**Remediated Code:**
```xml
<flow name="order-summary-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders/summary" allowedMethods="POST"/>
  <http:request config-ref="Customers" method="GET" path="/customers/{id}" target="customer">
    <http:uri-params>#[{ id: payload.customerId }]</http:uri-params>
  </http:request>
  <set-payload value="#[{ orderId: payload.id, customer: vars.customer.name }]"/>
</flow>
```

### 9. Two Scatter-Gather Routes Writing the Same Variable
**Problematic Code:**
```xml
<flow name="health-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/health" allowedMethods="GET"/>
  <scatter-gather>
    <route>
      <http:request config-ref="Customers" method="GET" path="/customers/C-1001"/>
      <set-variable variableName="status" value="UP"/>
    </route>
    <route>
      <http:request config-ref="Orders" method="GET" path="/orders"/>
      <set-variable variableName="status" value="UP"/>
    </route>
  </scatter-gather>
  <choice>
    <when expression="#[vars.status == 'UP']">
      <set-payload value="#[{ status: 'UP' }]"/>
    </when>
    <otherwise>
      <set-payload value="#[{ status: 'DEGRADED' }]"/>
    </otherwise>
  </choice>
</flow>
```
**Code Review Explanation**: Every route starts with the same variables and runs on its own, and when more than one route sets a variable, the value after the router is a list of all the values (docs: Scatter-Gather, Variable Propagation). So `vars.status` here is a list with two entries, a list is never equal to the text `'UP'`, and the health check says DEGRADED while both systems are fine. The docs do not say in which order the list is built, so code must not index into it either. In the lab, both systems up, `GET /health` answers `{"status":"DEGRADED"}`, and the Trace tab shows `status` holding two values. Give every route its own variable name and combine them after the router, or read the router's own output, which holds one result per route.

**Try it in the lab:** the **Customer 360 with scatter-gather** lab has both connections. Paste the Problematic Code, deploy, request `/health`, and look at the `choice` step in the Trace tab.
**Remediated Code:**
```xml
<flow name="health-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/health" allowedMethods="GET"/>
  <scatter-gather>
    <route>
      <http:request config-ref="Customers" method="GET" path="/customers/C-1001"/>
      <set-variable variableName="customersStatus" value="UP"/>
    </route>
    <route>
      <http:request config-ref="Orders" method="GET" path="/orders"/>
      <set-variable variableName="ordersStatus" value="UP"/>
    </route>
  </scatter-gather>
  <choice>
    <when expression="#[vars.customersStatus == 'UP' and vars.ordersStatus == 'UP']">
      <set-payload value="#[{ status: 'UP' }]"/>
    </when>
    <otherwise>
      <set-payload value="#[{ status: 'DEGRADED' }]"/>
    </otherwise>
  </choice>
</flow>
```

### 10. Logging the Whole Payload
**Problematic Code:**
```xml
<flow name="payment-intake-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/pay" allowedMethods="POST"/>
  <logger level="INFO" message="#[payload]"/>
  <http:request config-ref="Payments" method="POST" path="/payments">
    <http:body>#[{ amount: payload.amount }]</http:body>
  </http:request>
  <set-payload value="#[{ status: 'approved' }]"/>
</flow>
```
**Code Review Explanation**: The docs (Tuning Logging) tell you to be careful with logging the payload, because it bypasses streaming and causes a lot of disk I/O for large payloads. There is a second reason that the docs do not cover: a log line lives much longer than the request and is read by many more people. In the lab, `POST /pay` with a card number in the body writes the card number and the security code into the INFO log, because the logger writes whatever its expression returns. The second point is a security and compliance rule, not a Mule fact. Log identifiers and outcomes (the order id, the amount, the status), never whole bodies, and decide per field what may reach a log.

**Try it in the lab:** the **Retry a flaky system with until-successful** lab has the `Payments` connection. Paste the Problematic Code, deploy, send `POST /pay` with `{"orderId":"O-7","amount":25,"cardNumber":"4111111111111111","cvv":"123"}`, and read the Logs tab.
**Remediated Code:**
```xml
<flow name="payment-intake-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/pay" allowedMethods="POST"/>
  <logger level="INFO" message="#['Payment request for order ' ++ payload.orderId ++ ', amount ' ++ payload.amount]"/>
  <http:request config-ref="Payments" method="POST" path="/payments">
    <http:body>#[{ amount: payload.amount }]</http:body>
  </http:request>
  <set-payload value="#[{ status: 'approved' }]"/>
</flow>
```


## Anti-Pattern Matrix (11-50)

| # | Domain | Anti-Pattern | Severity | Root Cause & Impact | Remediation |
| --- | --- | --- | --- | --- | --- |
| **11** | Error handling | A shared global Error Handler made of one untyped `on-error-continue` | Critical | Every error that no flow handles ends as a success answer, because On Error Continue lets the flow finish as if it had succeeded (docs: Error Handling shows a 200). | Make the shared handler an `on-error-propagate` and map the error types to statuses. |
| **12** | Error handling | On-error components written to catch a connection that fails at startup | Medium | Startup and lost-connection failures are system errors: Mule logs them and runs the reconnection strategy, and system error handlers are not configurable. | Configure a reconnection strategy, and `failsDeployment` where the app cannot work without the connection. |
| **13** | Error handling | `logException="false"` with no log line of your own | Medium | A matched error is logged at ERROR by default; turning that off leaves the failure unrecorded. | Keep the default, or log the error type and `error.description` yourself. |
| **14** | Error handling | An optional call (enrichment, notification) with no `try` around it | Medium | Unhandled messaging errors are propagated, so a nice-to-have call that fails fails the whole request. | Wrap it in `try` with an `on-error-continue` for its error types and a fallback value. |
| **15** | Error handling | Deciding what to do by testing the text of `error.description` | Medium | The decision depends on message wording; the error type is what a handler is meant to match. | Match with the `type` attribute (a comma-separated list is allowed). |
| **16** | Reliability | No reconnection strategy for a dependency that drops connections | Medium | By default an operation that cannot connect fails at once with a connectivity error (docs: Reconnection Strategies). | Configure `reconnect` (2 attempts every 2000 ms by default) or `reconnect-forever` where waiting is right. |
| **17** | Reliability | `failsDeployment` left at false for a connection the app cannot live without | Low | By default a failed connection test only logs a warning, so the app starts and fails on its first request. | Set `failsDeployment="true"` on that connection so a bad deployment fails early. |
| **18** | Deployment | The recreate update strategy for an app that must stay up | Medium | A rolling update keeps the app running at every step; recreate does not (docs: CloudHub 2.0 Updating Apps; what a single replica does is not in the docs). | Use `rolling` with more than one replica, and test the update in a lower environment first. |
| **19** | Reliability | A consumer that assumes each message arrives once | High | A message can be delivered again (nack, acknowledgement timeout), so the second delivery repeats the side effect. | Make the consumer idempotent: key the work on `attributes.messageId` in an Object Store. |
| **20** | Deployment | Assuming a failed first deployment can be rolled back | Low | A failed update rolls back to the previous configuration; a first deployment has nothing to roll back to and stays failed (docs: CloudHub 2.0 Updating Apps). | Read the logs, fix the cause and deploy again; do not wait for a rollback. |
| **21** | Reliability | Storing a value that can be null in Object Store | Low | `os:store` of a null value raises `OS:NULL_VALUE` unless `failOnNullValue` is false (docs: Object Store connector reference). | Check the value first, or set `failOnNullValue="false"` where skipping is the right behaviour. |
| **22** | Messaging | Anypoint MQ subscriber with `acknowledgementMode="IMMEDIATE"` for messages that matter | High | The message is acknowledged on arrival, so a flow that fails afterwards loses it, and nothing reaches the dead-letter queue. | Use AUTO (ack on success, nack on failure) or MANUAL. |
| **23** | Messaging | `MANUAL` acknowledgement with a path that never acknowledges | Medium | The message stays in flight until the acknowledgement timeout (2 minutes by default) and then returns, so the work is done twice. | Ack on every success path, nack on failure, and set a timeout above the processing time. |
| **24** | Messaging | A dead-letter queue that nobody watches | High | A message that always fails is delivered `maxDeliveries` times and then moves to the DLQ, where it waits unseen. | Alert on the DLQ depth, review it, and replay after the cause is fixed. |
| **25** | Messaging | Publishing to a queue that was never created | Low | Publishing raises `ANYPOINT-MQ:DESTINATION_NOT_FOUND`, and a subscriber on a missing queue fails the deployment. | Create queues as part of the environment setup and handle the publish error. |
| **26** | Messaging | One message group id for a whole FIFO queue | Medium | Only one message per group is in flight, so a single group serialises every consumer. | Use a group id per business key, such as the customer or the order. |
| **27** | API management | An API instance with no policies | High | Without policies the API is open to anyone who can reach it. | Apply Client ID Enforcement or JWT Validation before the API is exposed. |
| **28** | API management | A wrong `apiId` in the autodiscovery configuration | High | The deployment succeeds, the error shows only in the logs, and the policies silently do not apply. | Copy the id from API Manager and test with a request that a policy must reject. |
| **29** | API management | Rate limiting without Expose Headers | Low | The `X-Ratelimit` headers are off unless Expose Headers is set, so clients cannot see their quota. | Turn Expose Headers on so clients can back off before they get a 429. |
| **30** | API management | An IP allowlist behind a load balancer or proxy | Medium | The first address in `x-forwarded-for` is treated as the client, so the list is only as trustworthy as whatever sets that header. | Let only your own proxy set the header, and combine the list with client authentication. |
| **31** | API management | Looking in the flow logs for requests that a policy rejected | Low | A request that a policy rejects never reaches the flow, so the flow logs and metrics do not count it. | Use the API Manager analytics and the policy logs for rejected traffic. |
| **32** | HTTP | A listener without `allowedMethods` | Medium | The listener accepts every HTTP method by default, and the docs recommend limiting it to what the app needs. | Set `allowedMethods` to the methods the flow implements. |
| **33** | HTTP | Sensitive traffic on a listener that uses the default protocol | High | The protocol is HTTP unless you configure HTTPS, which needs a TLS context with a keystore. | Add a `tls:context` to the listener connection, or terminate TLS at a gateway you control. |
| **34** | HTTP | Relying on the default response timeout of a slow dependency | Medium | Without `responseTimeout` a call waits 10000 ms before it fails with `HTTP:TIMEOUT`, and so does the caller behind it. | Set `responseTimeout` from the caller's time budget and map `HTTP:TIMEOUT` to a 503 or 504. |
| **35** | HTTP | Letting every failure become a 500 | Medium | Unhandled errors answer 500 with the description (docs), so a caller cannot tell a missing record from a broken back end. | Map the expected error types to 400, 404 or 502 in typed handlers. |
| **36** | Database | `db:select` with no `maxRows` on a table that keeps growing | High | Every matching row is returned to the flow, so each call gets slower and heavier as the table grows. | Set `maxRows` (docs: Fetch size and Max rows), filter in the SQL, and page the results. |
| **37** | Database | One `db:insert` per record inside a `foreach` | Medium | Each row is a separate statement; the connector has bulk operations that take a list. | Use `db:bulk-insert` (or `db:bulk-update`) with `db:bulk-input-parameters`. |
| **38** | Batch | A batch job left on the default `maxFailedRecords` | High | The default is 0, so the first failed record stops the job and it goes straight to On Complete. | Choose the tolerated number of failures on purpose, and say why in a comment. |
| **39** | Batch | Ignoring the report in `on-complete` | Medium | The report carries `successfulRecords`, `failedRecords` and `totalRecords`; a job with failed records still ends normally. | Alert or route to a queue when `failedRecords` is above 0. |
| **40** | Batch | Expecting a variable changed inside a batch step to be visible in `on-complete` | Medium | On Complete sees the variables the job started with plus the instance id, not the changes made while records were processed. | Carry results in the report, an Object Store or a database. |
| **41** | Batch | The default accept policy for a step that must handle failed records | Low | `NO_FAILURES`, the default, skips a record that failed in an earlier step. | Use a step with `acceptPolicy="ONLY_FAILURES"` for compensation work. |
| **42** | DataWeave | `payload.items[0].price` with no check that the list has an item | Medium | An index beyond the array size returns null (docs: Selectors), so the problem shows up later as a wrong value or a confusing error. | Test `isEmpty` or `sizeOf` first, or give the selection an explicit `default`. |
| **43** | DataWeave | `default` on a field that must exist | Medium | A missing required field is replaced by a placeholder and processing carries on with wrong data. | Assert presence with `payload.customerId!` or validate and reject the request. |
| **44** | DataWeave | Building JSON text with `++` and writing it as `output application/json` | Medium | JSON values map one to one to DataWeave values (docs), so a String is written as a quoted JSON string, not as an object. | Build the object and let the writer produce the JSON. |
| **45** | DataWeave | Finding a related record with `filter` inside `map` | Low | Every element scans the whole list, so the work grows with the product of the two sizes. | Build the lookup once with `groupBy` and read from it. |
| **46** | DataWeave | Selecting `payload.name` on an array and treating the result as one value | Low | A single-value selector on an array applies to every element and returns an array (docs: Selectors). | Pick the element first, or expect the array on purpose. |
| **47** | Security | A password in the flow XML or in a plain properties file | Critical | The secret lives in source control and in every copy of the project. | Encrypt the value (`![...]`) with the Secure Properties tool and read it as `${secure::name}`. |
| **48** | Security | The decryption key stored beside the encrypted file | High | Whoever can read both can decrypt; the docs pass the key into the runtime at deployment as a system property. | Supply the key from the deployment settings, never from the repository. |
| **49** | Security | Assuming encrypted properties are also hidden at runtime | Low | The docs warn that anyone who can run `ps` or view a Java console can see the decrypted values that the app keeps in memory. | Restrict access to the operating system and the console, as the docs ask. |
| **50** | Deployment | `runtime-mgr:application:modify` that lists only the property you want to change | High | `--property` replaces all the properties of the application (docs: Anypoint CLI 4.x for CloudHub 2.0), so the others disappear. | Pass the full set of properties every time, and describe the app first. |


# PART 4: PRODUCTION SCENARIOS

## Detailed Production Scenarios (1-10)

### Scenario 1: Customer Profile Calls Hang for Ten Seconds and End in a 500
**Question**: At 09:05 the help desk reports that the customer profile page hangs for about ten seconds and then fails. The profile API is up and its health check is green. The Customers system is not down, it just answers slowly. What do you look at first, what do you change at once, and what do you change for good?
**Detailed Remediation & Triage**:
1. **Name the failure before you touch anything.** Read the error type in the log or in the trace of one failing request. A slow system ends in `HTTP:TIMEOUT`. A system that is down ends in `HTTP:CONNECTIVITY` at once. Both are in the throws list of `http:request` (docs: HTTP Connector reference). In the lab, with the Customers system set to slow, `GET /customers/C-1001/profile` took 10002 ms and answered 500 with `HTTP:TIMEOUT`. With the system taken down it answered 500 in a couple of milliseconds with `HTTP:CONNECTIVITY`. Ten seconds against two milliseconds is the diagnosis: the caller waited for an answer that never came.
2. **Find where the ten seconds come from.** The docs (HTTP Connector reference, Response Timeout) say the request waits for `responseTimeout`, and when you do not set it the request uses the default response timeout, which is 10000 ms. Nobody wrote a timeout in this flow, so every call waits the full ten seconds.
3. **Stop the damage: fail fast and say what happened.** Give the request a `responseTimeout` that matches what the page can really wait for (2000 ms here), and handle `HTTP:TIMEOUT` and `HTTP:CONNECTIVITY` separately, so the page can say "try again shortly" instead of showing an error after ten seconds. In the lab the fixed flow answers a slow system with 504 after 2005 ms and a down system with 503. The two status codes are a design choice, not a Mule rule.
4. **Remember what a timeout does not tell you.** It means that this flow stopped waiting. It does not mean that the other system stopped working. For a GET that is harmless. For a POST the order may well have been created, so never retry a timed-out write without a key that makes the retry safe (Scenario 10 shows one).
5. **Fix the cause and keep it from coming back.** The cause is in the Customers system (a slow query, a saturated pool, a bad deploy), so hand its owners the timestamp and the request URL from your log. On your side, alert on the count of `HTTP:TIMEOUT` errors and on the duration of this flow, and choose a timeout for every outbound call on purpose instead of inheriting the default.

**Flow as found:**
```xml
<flow name="profile-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/customers/{id}/profile" allowedMethods="GET"/>
  <http:request config-ref="Customers" method="GET" path="/customers/{id}">
    <http:uri-params>#[{ id: attributes.uriParams.id }]</http:uri-params>
  </http:request>
  <set-payload value="#[{ id: payload.id, name: payload.name, tier: payload.tier }]"/>
</flow>
```

**Flow after the fix:**
```xml
<flow name="profile-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/customers/{id}/profile" allowedMethods="GET">
    <http:error-response statusCode="#[vars.httpStatus default 500]">
      <http:body>#[payload]</http:body>
    </http:error-response>
  </http:listener>
  <http:request config-ref="Customers" method="GET" path="/customers/{id}" responseTimeout="2000">
    <http:uri-params>#[{ id: attributes.uriParams.id }]</http:uri-params>
  </http:request>
  <set-payload value="#[{ id: payload.id, name: payload.name, tier: payload.tier }]"/>
  <error-handler>
    <on-error-propagate type="HTTP:TIMEOUT">
      <set-variable variableName="httpStatus" value="#[504]"/>
      <set-payload value="#[{ error: 'The customer service did not answer in time' }]"/>
    </on-error-propagate>
    <on-error-propagate type="HTTP:CONNECTIVITY">
      <set-variable variableName="httpStatus" value="#[503]"/>
      <set-payload value="#[{ error: 'The customer service is not available' }]"/>
    </on-error-propagate>
  </error-handler>
</flow>
```

**Try it in the lab:** open the **Call a System API and handle its errors** lab, paste the flow as found, press **Make slow** on the Customers system in the Systems panel and send the request, then use **Take down** to see the other failure. Notice the duration of each run, then paste the fixed flow and repeat. (The lab has no global default response timeout and no `responseTimeout` on `http:request-config`, only on the request itself.)

---

### Scenario 2: A Partner Says Our API Rejects Every Call (First 401, Then 429)
**Question**: A partner's portal has been rejected by the Orders API since this morning, first with 401 and now mostly with 429. They insist that their credentials did not change. Which status do you read first, what does each one point at, and what do you change?
**Detailed Remediation & Triage**:
1. **Read the status code before anything else.** The policies that API Manager applies answer before your flow runs, so each code points at a different policy: 401 is identity (Client ID Enforcement), 429 is quota (Rate Limiting - SLA based), 403 is an IP address that is not on the allowlist, and a 400 on a JWT-protected API is a missing token (docs: the policy pages). A rejected request never reaches the flow, so searching the flow's own logs finds nothing. Look at the request trace and at the API's analytics instead.
2. **401: check the contract, not only the secret.** The docs say that a request with invalid credentials, or from an application without a contract, is refused with 401, and that a contract is created when the owner of the API instance approves the application's request for access (or when the tier approves it automatically). A request that is still waiting for manual approval is therefore the first thing to look for: until it is approved there is no contract (docs: Approve or Reject Access Requests). In the lab, an application called Partner portal v2 that sends correct credentials but has no contract gets 401, and so does an application that sends a wrong secret. The status alone cannot tell the two apart, so open the application in API Manager and look for an approved contract with this API instance.
3. **429: find the contract's tier.** Rate Limiting - SLA based keeps one limit per contract, and the tier of the contract decides how many requests fit in the window. In the lab the partner sits on the Free tier (2 requests per 10 seconds): the first two calls get 200 and the third gets 429. The portal needs more than Free. Move the contract to a bigger tier (in the lab you add Gold yourself, 5 per 10 seconds) and the sixth call in a window is the first to be refused. The docs (Defining SLA tiers) say that the owner of the instance can override a request by applying another SLA tier, and the API Manager alert list has entries for a tier change and for a requested tier change. I did not read the exact screens, so follow your platform's own process.
4. **Let the caller see the limit.** The docs say the policy only adds the `X-Ratelimit-Remaining`, `X-Ratelimit-Limit` and `X-Ratelimit-Reset` headers when Expose Headers is on. With it on, the partner's client can slow down before it is refused (in the lab the Free partner sees 1, then 0 requests remaining). Ask the partner to honour the reset time instead of retrying at once.
5. **Watch the rejections per client.** Alert on the share of 401 and 429 responses per client application. A partner that has been refused for hours should show up on your side before it shows up in an e-mail.

**Try it in the lab:** open the **Rate limit by SLA tier** lab. In the API Manager tab apply the Rate Limiting - SLA based policy with the headers exposed, register an application, send `GET /orders` with its credentials and read the 401, then press **Request access** with the Free tier and send three requests to see the 429. Then press **Add tier** to create Gold (5 per 10 seconds), request access again with it and press **Wait 10 s**.

---

### Scenario 3: The Dead-Letter Queue Grows by Dozens of Messages Every Night
**Question**: Every morning the dead-letter queue of the incoming-orders queue holds more messages. Nobody was paged, because the intake API answered 200 for every order. What are those messages, why do they end there, and what do you change?
**Detailed Remediation & Triage**:
1. **Do not purge the queue.** A dead-letter queue is a queue that you assign in the console to receive the messages that could not be delivered (docs: Anypoint MQ queues, it must be created first). What sits in it is the only copy of those orders. Look before you decide anything.
2. **Read what failed and why.** The subscriber flow logs one ERROR line per failed delivery. In the lab, an order without `customerId` makes the Orders system answer 400 (`HTTP:BAD_REQUEST`). The worker propagates the error, the message goes back to the queue unacknowledged, it is delivered three times and then it moves to the dead-letter queue. Three such orders cost nine failed calls to the Orders system and left three messages in the dead-letter queue, while the one good order went through on its first delivery.
3. **Sort the messages by kind of error, because that decides what you do.** A 400 is a defect in the message: no number of retries will ever help, so the retries only cost calls. A connectivity error or a timeout is a defect in the moment: the same message will work when the system is back, and these are the ones to replay.
4. **Stop the source.** The intake flow accepted orders that no worker could ever process and still answered 200. Validate at the door: answer 400 before publishing. In the lab, four orders (three without `customerId`) now give three 400 answers, nothing in the dead-letter queue and one call to the Orders system.
5. **Decide about the messages that are already there, and watch the depth.** Correcting and republishing them or discarding them is a business decision. How the console moves messages out of a dead-letter queue is not in the docs pages I read (unverified), and the lab has no such tool. Alert when the depth is above zero. Also check the subscriber's Max Redelivery setting: the docs (Anypoint MQ connector reference) say that its default is -1, that a message whose redelivery count is higher than the setting is ignored by the subscriber and not dispatched to the flow, and that for the message to leave the queue a dead-letter queue must be configured in the console. A limit without a dead-letter queue leaves ignored messages sitting in the queue.

**Flow as found:**
```xml
<flow name="intake-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="POST"/>
  <anypoint-mq:publish config-ref="MQ_Config" destination="incoming-orders"/>
  <set-payload value="#[{ status: 'queued' }]"/>
</flow>

<flow name="orders-worker">
  <anypoint-mq:subscriber config-ref="MQ_Config" destination="incoming-orders" acknowledgementMode="AUTO"/>
  <http:request config-ref="Orders" method="POST" path="/orders"/>
  <error-handler>
    <on-error-propagate type="ANY">
      <logger level="ERROR" message="#['Order failed: ' ++ error.description]"/>
    </on-error-propagate>
  </error-handler>
</flow>
```

**Flow after the fix:**
```xml
<flow name="intake-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="POST">
    <http:response statusCode="#[vars.httpStatus default 200]"/>
  </http:listener>
  <choice>
    <when expression="#[payload.customerId == null]">
      <set-variable variableName="httpStatus" value="#[400]"/>
      <set-payload value="#[{ error: 'customerId is required' }]"/>
    </when>
    <otherwise>
      <anypoint-mq:publish config-ref="MQ_Config" destination="incoming-orders"/>
      <set-payload value="#[{ status: 'queued' }]"/>
    </otherwise>
  </choice>
</flow>

<flow name="orders-worker">
  <anypoint-mq:subscriber config-ref="MQ_Config" destination="incoming-orders" acknowledgementMode="AUTO"/>
  <http:request config-ref="Orders" method="POST" path="/orders"/>
  <error-handler>
    <on-error-propagate type="ANY">
      <logger level="ERROR" message="#['Order failed: ' ++ error.description]"/>
    </on-error-propagate>
  </error-handler>
</flow>
```

**Try it in the lab:** open the **A poison message must end in the dead-letter queue** lab, paste the flow as found, send four orders (three without `customerId`) and watch the Queues tab and the Orders system's call counter. Then paste the fixed flow and send the same four.

---

### Scenario 4: Client ID Enforcement Is On in API Manager, Yet Anyone Can Call the API
**Question**: A security review calls GET /orders on Production without any credentials and gets 200, although Client ID Enforcement is applied to the API in API Manager. The deployment finished without errors. What do you check, and in which order?
**Detailed Remediation & Triage**:
1. **Prove it from the outside.** Send the request with no credentials. A protected API answers 401. A 200 means that the policy is not running in front of this application, so do not look for the bug in the flow.
2. **Look at the tracking status in API Manager.** The docs (API Manager overview) describe a tracking registration status for each API: Active, Inactive or Unregistered. Unregistered means that API Manager has no current tracking data for the API version, and the docs say that governance policies and SLA tiers need the status to be Active to function. An instance that is not Active is an instance that no application has paired with.
3. **Check the three requirements of API Autodiscovery.** The docs list them: the API exists in API Manager, the application runs with Anypoint Platform credentials configured before Mule starts, and the autodiscovery element is configured with the `apiId` and a `flowRef` that names a flow with an HTTP Listener. The cheapest mismatch to find is the `apiId` itself, because API Manager generates an API ID for every API instance and an ID copied from another instance is simply a different ID. In the lab, `apiId="5002"` against an instance 5001: the application deploys, answers 200 without credentials and writes one ERROR line at startup. That wording is the lab's own. What a real runtime logs for an unknown ID is unverified.
4. **Fix it and redeploy.** Put the right ID in. The docs show `apiId="${apiId}"` with a properties file, so every environment carries its own ID. In the lab, after the fix, the request without credentials gets 401 and the partner's credentials get 200.
5. **Make it impossible to miss next time.** A green deployment is not proof of protection. After every deployment, call the API without credentials and expect 401, and check that the instance shows Active. The docs also say that an API in a Mule setup can be associated with only one autodiscovery instance at a time, so do not paste the same element into two applications.

**Flow as found:**
```xml
<api-gateway:autodiscovery apiId="5002" flowRef="orders-flow"/>

<flow name="orders-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="GET"/>
  <set-payload value="#[{ orders: [{ id: 'O-1', total: 10 }, { id: 'O-2', total: 25 }] }]"/>
</flow>
```

**Flow after the fix:**
```xml
<api-gateway:autodiscovery apiId="5001" flowRef="orders-flow"/>

<flow name="orders-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="GET"/>
  <set-payload value="#[{ orders: [{ id: 'O-1', total: 10 }, { id: 'O-2', total: 25 }] }]"/>
</flow>
```

**Try it in the lab:** open the **Why is nothing enforced? Find the wrong apiId** lab, send `GET /orders` without credentials, compare the `apiId` in the project with the instance in the API Manager tab, correct it and redeploy.

---

### Scenario 5: The Nightly CSV Import Stops at the First Bad Row
**Question**: The nightly import should have created thousands of orders. The Orders system holds only a few of them, there is no list of rejected rows, and the file is already in the processed folder. In the lab the file has five rows. What happened, and how do you make the import finish with a list of what it refused?
**Detailed Remediation & Triage**:
1. **Read the end of the log, not the start.** When a batch job stops because of failed records, the docs (Batch Job Phases, Handling Errors During Batch Job) say it ends with the instance status `FAILED_PROCESS_RECORDS` and that the On Complete phase still runs. Your On Complete report holds the counts: `successfulRecords`, `failedRecords` and `totalRecords`. In the lab the report says 2 imported, 1 failed, 5 in total, which already tells you that two rows were never looked at.
2. **Understand the default.** `maxFailedRecords` is 0 by default, so the job stops at the first failed record, and -1 means no limit (docs: Batch Job component reference). In the lab row 3 has the total `abc`, which cannot become a number, and row 5 has an empty total. The first one stopped the job. In real Mule the rows handled before the stop are not predictable, because the docs describe blocks of 100 records processed in parallel and the records inside a block one after the other. The lab handles one record at a time, so it stops exactly at row 3 and never looks at rows 4 and 5.
3. **Decide what a bad row should cost.** A defect in one row should cost that row, not the file. Set `maxFailedRecords="-1"` or a limit you can live with, and add a step with `acceptPolicy="ONLY_FAILURES"` that records the row and the reason (`Batch::getLastError()`). In the lab after the fix the Orders system receives three orders, two rows are rejected with their reasons, and the report says imported 3, failed 2 of 5.
4. **Do not use the processed folder as proof.** In the lab the file ends in the processed folder in both runs, because the flow itself succeeded. The docs pages I read do not say whether the flow that triggers a job waits for the job, so I cannot tell you that real Mule behaves the same (unverified). Check the On Complete report, never the folder.
5. **Close the loop.** Alert from On Complete when `failedRecords` is above a threshold, give the reject list to the owner of the data, and re-import only the corrected rows. That re-import creates orders again, so make the create idempotent (Scenario 10).

**Flow as found:**
```xml
<flow name="csv-batch-flow">
  <file:listener config-ref="File_config" directory="inbox" moveToDirectory="processed"/>
  <batch:job jobName="csvOrdersJob">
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
    </batch:process-records>
    <batch:on-complete>
      <logger level="INFO" message="#['Imported ' ++ (payload.successfulRecords as String) ++ ', failed ' ++ (payload.failedRecords as String) ++ ' of ' ++ (payload.totalRecords as String)]"/>
    </batch:on-complete>
  </batch:job>
</flow>
```

**Flow after the fix:**
```xml
<flow name="csv-batch-flow">
  <file:listener config-ref="File_config" directory="inbox" moveToDirectory="processed"/>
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
      <batch:step name="rejectRow" acceptPolicy="ONLY_FAILURES">
        <logger level="WARN" message="#['Rejected ' ++ payload.customerId ++ ': ' ++ Batch::getLastError().description]"/>
      </batch:step>
    </batch:process-records>
    <batch:on-complete>
      <logger level="INFO" message="#['Imported ' ++ (payload.successfulRecords as String) ++ ', failed ' ++ (payload.failedRecords as String) ++ ' of ' ++ (payload.totalRecords as String)]"/>
    </batch:on-complete>
  </batch:job>
</flow>
```

**Try it in the lab:** open the **Batch job: import a CSV and keep the rejects** lab, put the five-row file in the inbox of the Files tab, run the flow as found, read the report, then paste the fixed flow and drop the same file in again.

---

### Scenario 6: Every Customer Lookup Fails After a Database Failover
**Question**: At 02:10 the database failed over. Since then every call to GET /customers answers 500, although the application is running and nobody restarted it. What do you check, what do you tell the callers, and does the application need a restart?
**Detailed Remediation & Triage**:
1. **Read the error type.** The Database connector has distinct types (docs: Database connector reference): `DB:CONNECTIVITY` when the connection cannot be made, `DB:INVALID_CREDENTIALS`, `DB:INVALID_DATABASE`, `DB:QUERY_EXECUTION` and others. A `DB:CONNECTIVITY` after a failover points at the network path or at the address, and a `DB:INVALID_CREDENTIALS` would point at the new instance. In the lab, with the database stopped, every call fails in a few milliseconds with `DB:CONNECTIVITY`.
2. **Separate "the database is down" from "the application is broken".** Nothing in the flow changed. In the lab the same request answers 200 with the database running, 500 while it is stopped and 200 again when it is back, with the same code each time.
3. **Tell the caller the truth.** Left unhandled, the caller gets the default error response, status 500 and the error description in the body (docs: Error handling). Handle `DB:CONNECTIVITY` and answer 503 with a fixed message that names no host and no driver text. In the lab the fixed flow answers 503 with that message.
4. **Decide how long a request may wait for the database.** The docs (Reconnection Strategies) say an operation fails at once unless you configure a reconnection, that `reconnect` retries a number of times (2 attempts, 2000 ms apart, by default once you use it) and `reconnect-forever` never gives up, and that `failsDeployment` is false by default. A reconnection waits inside the request, so it lengthens the caller's wait exactly as in Scenario 1. The lab does not model reconnection, so it cannot show this step.
5. **Check recovery without a restart.** In the lab the first request after the database is back works with no redeploy. Whether a real connection pool recovers on its own is not in the docs pages I read (unverified), so rehearse a failover in a test environment before you need the answer.

**Flow as found:**
```xml
<flow name="customers-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/customers" allowedMethods="GET"/>
  <db:select config-ref="Database_Config">
    <db:sql>SELECT id, name FROM customers WHERE name = :name</db:sql>
    <db:input-parameters>#[{ name: attributes.queryParams.name }]</db:input-parameters>
  </db:select>
</flow>
```

**Flow after the fix:**
```xml
<flow name="customers-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/customers" allowedMethods="GET">
    <http:error-response statusCode="#[vars.httpStatus default 500]">
      <http:body>#[payload]</http:body>
    </http:error-response>
  </http:listener>
  <db:select config-ref="Database_Config">
    <db:sql>SELECT id, name FROM customers WHERE name = :name</db:sql>
    <db:input-parameters>#[{ name: attributes.queryParams.name }]</db:input-parameters>
  </db:select>
  <error-handler>
    <on-error-propagate type="DB:CONNECTIVITY">
      <set-variable variableName="httpStatus" value="#[503]"/>
      <set-payload value="#[{ error: 'The customer database is not available, try again shortly' }]"/>
    </on-error-propagate>
  </error-handler>
</flow>
```

**Try it in the lab:** open the **Stop SQL injection with input parameters** lab, send `GET /customers?name=Asha`, press **Stop the database** in the Database tab and send it again, then **Start the database**. Paste the fixed flow and repeat.

---

### Scenario 7: The Customer 360 Page Is Down Whenever the Orders System Is Down
**Question**: The Customer 360 endpoint gathers the customer and their orders in parallel. When the Orders system had a bad hour the whole endpoint answered 500, although the customer data was perfectly fine. How should the endpoint behave, and how do you change it?
**Detailed Remediation & Triage**:
1. **Name the error.** The docs (Scatter-Gather) say that when any route fails, the component fails with `MULE:COMPOSITE_ROUTING`, and the flow does not continue after it. The docs add that this error object gathers the errors of the routes that failed (`error.errorMessage.payload.failures`, keyed by route number) and the results of the routes that worked (`results`). In the lab, with the Orders system down, the endpoint answers 500 although the Customers route worked, which is the symptom of the question.
2. **Decide which dependency is essential.** Without the customer the page has nothing to show, so that failure is a 503. The orders are an addition: the page can answer with the customer and a warning that the orders are missing. This decision is business logic, so take it with the owner of the page.
3. **Handle the error inside the route.** The docs (Error Handling Inside Scatter-Gather Routes) say you can use a `try` scope in each route, and that an error handled inside the route by an `on-error-continue` lets the route complete successfully, so Scatter-Gather carries on. (An `on-error-continue` on `MULE:COMPOSITE_ROUTING` around the whole component is the other documented way. I did not run that variant.) In the lab after the fix, with Orders down, the answer is 200 with `orderCount` 0 and the warning `orders unavailable`, and with Customers down it is a 503 whose body says so.
4. **Give every route its own variable.** Each route sets its own variable (`customer`, `orderCount`, `ordersFailed`). The docs say that when more than one route sets the same variable, the values come back as a list of the routes' values (the same trap as Part 3, anti-pattern 9). The final `set-payload` then builds the answer from those variables and does not depend on the shape of the gathered result.
5. **Put a time limit on the slow route as well.** Scatter-Gather has a `timeout`, and the docs say that a value of 0 or lower means no timeout, and that a route that does not finish before the timeout throws `MULE:TIMEOUT`. Without a timeout, a slow Orders system holds the whole page, as in Scenario 1. The lab does not run this step.

**Flow as found:**
```xml
<flow name="customer-360-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/customers/{id}/360" allowedMethods="GET">
    <http:response statusCode="#[vars.httpStatus default 200]"/>
  </http:listener>
  <set-variable variableName="id" value="#[attributes.uriParams.id]"/>
  <scatter-gather>
    <route>
      <http:request config-ref="Customers" method="GET" path="/customers/{id}">
        <http:uri-params>#[{ id: vars.id }]</http:uri-params>
      </http:request>
      <set-variable variableName="customer" value="#[payload.name]"/>
    </route>
    <route>
      <http:request config-ref="Orders" method="GET" path="/orders">
        <http:query-params>#[{ customerId: vars.id }]</http:query-params>
      </http:request>
      <set-variable variableName="orderCount" value="#[sizeOf(payload)]"/>
    </route>
  </scatter-gather>
  <set-payload value="#[{ customer: vars.customer, orderCount: if (vars.ordersFailed default false) 0 else vars.orderCount, warnings: if (vars.ordersFailed default false) ['orders unavailable'] else [] }]"/>
</flow>
```

**Flow after the fix:**
```xml
<flow name="customer-360-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/customers/{id}/360" allowedMethods="GET">
    <http:response statusCode="#[vars.httpStatus default 200]"/>
  </http:listener>
  <set-variable variableName="id" value="#[attributes.uriParams.id]"/>
  <scatter-gather>
    <route>
      <http:request config-ref="Customers" method="GET" path="/customers/{id}">
        <http:uri-params>#[{ id: vars.id }]</http:uri-params>
      </http:request>
      <set-variable variableName="customer" value="#[payload.name]"/>
    </route>
    <route>
      <try>
        <http:request config-ref="Orders" method="GET" path="/orders">
          <http:query-params>#[{ customerId: vars.id }]</http:query-params>
        </http:request>
        <set-variable variableName="orderCount" value="#[sizeOf(payload)]"/>
        <error-handler>
          <on-error-continue type="ANY">
            <set-variable variableName="ordersFailed" value="#[true]"/>
          </on-error-continue>
        </error-handler>
      </try>
    </route>
  </scatter-gather>
  <set-payload value="#[{ customer: vars.customer, orderCount: if (vars.ordersFailed default false) 0 else vars.orderCount, warnings: if (vars.ordersFailed default false) ['orders unavailable'] else [] }]"/>
  <error-handler>
    <on-error-continue type="MULE:COMPOSITE_ROUTING">
      <set-variable variableName="httpStatus" value="#[503]"/>
      <set-payload value="#[{ error: 'Customers system unavailable' }]"/>
    </on-error-continue>
  </error-handler>
</flow>
```

**Try it in the lab:** open the **Customer 360 with scatter-gather** lab, paste the flow as found, take down the Orders system and send the request, then paste the fixed flow, repeat, and finally take down Customers instead.

---

### Scenario 8: One Order in a Thousand Gets a 500 From the Total Calculation
**Question**: Orders are priced by a DataWeave script that multiplies the price by the quantity. Nearly every order works, but a few callers get a 500, and the same payloads fail every time. How do you find the pattern and fix it?
**Detailed Remediation & Triage**:
1. **Compare a failing payload with a working one.** The failing ones have no `quantity`, or have it as null. A field that is absent and a field that is null are treated alike by the `default` keyword (docs: Set Default Values in DataWeave), so the script sees null in both cases.
2. **Read the error.** The docs (Mule errors) say that `EXPRESSION` means an error occurred while evaluating a DataWeave expression. The DataWeave troubleshooting page lists a function that does not accept a null argument as a common cause, and shows a message of the form "You called the function ... with these arguments ... Null". In the lab, `{ id: 'O-1', price: 5, quantity: 3 }` answers 200 with total 15, while a payload with no `quantity`, or with `quantity: null`, answers 500 with `MULE:EXPRESSION` and a message that names the `*` function and the `Null` argument. The docs name the Java exception for this case but not the Mule error type, so the type in the lab is an assumption of the lab (unverified).
3. **Fix the script with `default`.** The docs describe `default` as the way to give a value when a field is absent or null. In the lab, `payload.price * (payload.quantity default 1)` answers 200 with total 5 for both bad payloads.
4. **Decide whether a default is the right answer.** A missing quantity of 1 may bill the wrong amount. For a required field the right fix is a check at the door that answers 400. The expression error is only the symptom, and the contract with the caller is the cause.
5. **Reproduce with the real input next time.** The troubleshooting page describes an experimental feature (introduced in Mule 4.2.1) that dumps the input and the failing script to a folder when you start with the system property `com.mulesoft.dw.dump_files` set to true. It helps when the failing payload exists only in production. The lab does not run this step. Whatever you do, add absent and null variants of every optional field to your tests.

**Flow as found:**
```xml
<flow name="order-total-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders/total" allowedMethods="POST"/>
  <ee:transform>
    <ee:message>
      <ee:set-payload><![CDATA[%dw 2.0
output application/json
---
{ orderId: payload.id, total: payload.price * payload.quantity }]]></ee:set-payload>
    </ee:message>
  </ee:transform>
</flow>
```

**Flow after the fix:**
```xml
<flow name="order-total-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders/total" allowedMethods="POST"/>
  <ee:transform>
    <ee:message>
      <ee:set-payload><![CDATA[%dw 2.0
output application/json
---
{ orderId: payload.id, total: payload.price * (payload.quantity default 1) }]]></ee:set-payload>
    </ee:message>
  </ee:transform>
</flow>
```

**Try it in the lab:** open the **Summarise an order with DataWeave** lab, paste the flow as found, post `{"id":"O-2","price":5}` and read the 500, then post a payload with a quantity. Paste the fixed flow and post the first one again.

---

### Scenario 9: A One-Property Change in Production Was Rejected and Rolled Back
**Question**: Support asked for more logging in Production, so someone ran a CLI command that sets one property. The pipeline printed FAILED, and the application still behaves as before. What happened, did customers notice, and how do you apply the change?
**Detailed Remediation & Triage**:
1. **Read what the CLI said, then ask what is running.** The docs (Updating Apps) say that every update creates a new configuration, and that a failed update rolls back to the last successful one. In the lab the command reports the update as failed and rolled back, and `describe` shows the application Running with the old configuration still applied. Nothing was broken, but the change was never made.
2. **Compare the properties of the two configurations.** `describe` lists the properties of the applied configuration (`db.host` and `db.password`), and the failed configuration carries only `log.level`. The docs for the Anypoint CLI say that `--property` and `--propertiesFile` replace all the properties of the application. That is the whole bug: the command did not add `log.level`, it replaced the other two.
3. **Read why it failed.** The log of the failed configuration names the first missing property, `db.host` (lab wording). The docs (Configuring Properties) say that a placeholder without a value is an error while the application model is created, so the new configuration cannot start.
4. **Find out whether customers noticed.** That depends on the deployment strategy. The docs say that a rolling update keeps the application available and runs two versions side by side during the update, and that a recreate update terminates the running instance first. In the lab, the same mistake on Production (rolling) never shows the application as Not running, and on Sandbox (recreate) the rollout shows Not running steps before the rollback.
5. **Apply the change correctly.** Put the complete set in one properties file and pass it with `--propertiesFile`, then run `describe` and check three things: the status is Running, the applied configuration is the new one, and the properties list is complete. The file format is not in the docs pages I read (unverified), and the lab uses one `name: value` per line. Whether a repeated `--property` option accumulates is also unverified, so the file is the safer way.
6. **Make the pipeline do it.** Keep the complete properties file under control in the pipeline and not on someone's laptop, and finish every deployment with a `describe` check.

**Flow as found:**
```bash
anypoint-cli-v4 runtime-mgr:application:modify orders-sync --environment Production --property log.level:DEBUG
```

**Flow after the fix:**
```bash
anypoint-cli-v4 runtime-mgr:application:modify orders-sync --environment Production --propertiesFile prod.properties
```
with this `prod.properties`:
```properties
db.host: db.prod.internal
db.password: prod-secret
log.level: DEBUG
```

**Try it in the lab:** open the **Ship a new version with the Anypoint CLI** lab, run the command as found against Production and read the output, then `describe` the application and read the rollout of Sandbox for the same mistake. Write the properties file and run the fixed command.

---

### Scenario 10: One Message Created Three Orders
**Question**: A customer was charged once but has three identical orders. The worker consumes the orders queue, nobody retried by hand, and the Orders system shows three POST requests. Where did the extra orders come from?
**Detailed Remediation & Triage**:
1. **Count deliveries, not requests.** The docs (Anypoint MQ queues) say that a standard queue delivers a message at least once, and that returning a message to the queue is a NACK. With `AUTO` acknowledgement the message is acknowledged when the flow succeeds and not acknowledged when the flow fails (docs: acknowledgement modes), and then the broker delivers it again. In the lab the Payments system fails twice: one message, three deliveries (not acknowledged, not acknowledged, acknowledged), three orders and one payment.
2. **Find the step that cannot be repeated.** The flow creates the order first and calls Payments second. When Payments fails, the error returns the message to the queue, and the next delivery runs the whole flow again, including the order. Every repeat is a new order, and nothing in the flow recognises it.
3. **Make the work safe to repeat.** Keep the message ID in the Object Store once the order exists, and skip the order when the ID is already there. In the lab the same three deliveries now create one order and one payment. Logging `attributes.deliveryCount` on the first line of the flow shows in the log which delivery is running.
4. **Know what the fix does not cover.** The ID is stored after the order exists, so a crash between the two leaves a small window, not zero. For a hard guarantee the Orders system itself must refuse an order key that it has already seen. The docs describe FIFO queues as exactly-once delivery, but nothing I read says that FIFO stops a returned message from being delivered again, so do not rely on FIFO to remove this duplicate (unverified).
5. **Clean up and watch.** Find the existing duplicates by customer, amount and time and cancel them with the owner of the data. Alert when the delivery count of a message reaches 2 or more, because a repeat is the earliest sign of a failing step behind the order.

**Flow as found:**
```xml
<flow name="intake-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="POST"/>
  <anypoint-mq:publish config-ref="MQ_Config" destination="orders" messageId="#[attributes.headers.'x-message-id']"/>
  <set-payload value="#[{ status: 'queued', messageId: attributes.messageId }]"/>
</flow>

<flow name="orders-worker">
  <anypoint-mq:subscriber config-ref="MQ_Config" destination="orders" acknowledgementMode="AUTO"/>
  <http:request config-ref="Orders" method="POST" path="/orders"/>
  <set-payload value="#[{ amount: payload.total }]"/>
  <http:request config-ref="Payments" method="POST" path="/payments"/>
</flow>
```

**Flow after the fix:**
```xml
<flow name="intake-flow">
  <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="POST"/>
  <anypoint-mq:publish config-ref="MQ_Config" destination="orders" messageId="#[attributes.headers.'x-message-id']"/>
  <set-payload value="#[{ status: 'queued', messageId: attributes.messageId }]"/>
</flow>

<flow name="orders-worker">
  <anypoint-mq:subscriber config-ref="MQ_Config" destination="orders" acknowledgementMode="AUTO"/>
  <logger level="INFO" message="#['Message ' ++ attributes.messageId ++ ', delivery ' ++ (attributes.deliveryCount as String)]"/>
  <set-variable variableName="msgId" value="#[attributes.messageId]"/>
  <os:contains key="#[vars.msgId]" target="alreadyDone"/>
  <choice>
    <when expression="#[!vars.alreadyDone]">
      <http:request config-ref="Orders" method="POST" path="/orders"/>
      <os:store key="#[vars.msgId]"/>
    </when>
  </choice>
  <set-payload value="#[{ amount: payload.total }]"/>
  <http:request config-ref="Payments" method="POST" path="/payments"/>
</flow>
```

**Try it in the lab:** open the **An idempotent consumer: at least once is not exactly once** lab, press **Fail next 2 calls** on the Payments system, send one order, and count the orders and the deliveries. Paste the fixed flow, repeat, and compare.


### Scenarios 11-30: Production Triage Quick-Reference Matrix

Each row is a symptom or an alert, the cause that the docs support, and what to do first. A row says when the lab runs it and where the docs are silent.

| # | Symptom / Alert | Root cause | Immediate remediation |
| --- | --- | --- | --- |
| **11** | GET /orders answers 200 but GET /orders/42 answers 404 straight from the listener | A listener `path` matches only the path it names. Wildcards (`*`) and URI parameters (`{id}`) are what make it match more, and requests go to the most specific listener (docs: HTTP Listener source). Run in the lab: with `path="/orders"` the call to `/orders/42` is a 404, and `/orders/{id}` alone answers `/orders/42` but not `/orders`. | Add a listener for the resource (`/orders/{id}`) next to the collection one, or end a path with `*` to catch sub-paths. The docs say a wildcard at the end of a path also gives better error messages for requests to resources you do not manage. Check the listener's `basePath` as well, because it is added in front of every path of that configuration. |
| **12** | Caller gets a 500 for an unknown id and the log shows `HTTP:NOT_FOUND` from an upstream call | A 404 from the system you call is raised as an error of type `HTTP:NOT_FOUND` by `http:request` (docs: HTTP Connector reference). Nothing handles it, so the listener answers with the default error response, status 500 (docs: Error handling). Run in the lab: unknown customer is a 500 before the fix and a 404 after. | Handle the type you expect: an `on-error-continue` for `HTTP:NOT_FOUND` that sets the status to 404 and a short body, and read that status from `http:response` (an `on-error-continue` completes the flow, so the error response does not apply). Keep 500 for the errors you did not expect. |
| **13** | Every call is 403 with the body IP is rejected right after an IP Allowlist policy was applied, partner included | The policy decides from an address that it reads with an expression, by default the `x-forwarded-for` header (docs: IP Allowlist policy). Behind a proxy or load balancer that header holds the proxy's address, or nothing. Run in the lab: 10.0.0.7 against the entry 10.0.0.0/24 gets 200, a load balancer's 172.16.0.5 gets 403 and a request with no header gets 403. | Find out which address reaches the policy (log the header at the edge), then allow the right ones (the policy takes single addresses, subnets and prefixes) or change the expression to read the address your platform really sets. Test from outside, from an allowed network and from a disallowed one. |
| **14** | The API answers 503 for a while after every restart or redeploy, or stays on 503 until someone removes a policy | Gatekeeper blocks each tracked resource with a 503 until all policies of the API instance are applied without errors. It is engaged only on a restart or redeploy of a resource linked to an API instance by autodiscovery, and a malformed policy keeps the resource blocked until it is removed (docs: Gatekeeper). If the connection to Anypoint Platform is lost while it is engaged, strict mode stays blocked and flexible mode uses the local cache, and blocks when there is none. Not run: the lab has no Gatekeeper. | Open the API instance in API Manager and look for a policy with an error, then fix or remove it. Check that the runtime can reach the platform. The property `anypoint.platform.gatekeeper` (strict, flexible, disabled) trades security for availability, so do not set it to disabled only to make the 503 go away. |
| **15** | Every caller gets 401 after the identity provider rotated its signing key | The JWT Validation policy checks the signature with the key in its own configuration. A key typed into the policy rejects tokens signed with the new key. With a JWKS URL the policy keeps the key set for the JWKS Caching Time To Live (60 minutes in the policy page I read) before fetching it again (docs: JWT Validation policy). Run in the lab: a token signed with the old key gets 200, one signed with a new key gets 401 and the signature message, and after the key is updated it is the other way round. | Update the key in the policy, or take the key from a JWKS URL so a rotation needs no edit. Plan for the cache time after a rotation: whether the policy fetches the key set early when it meets an unknown key id is not in the docs pages I read (unverified). |
| **16** | The queue shows few ready messages and many in flight, and messages come back minutes later | With `MANUAL` acknowledgement a delivered message stays in flight until the flow acks or nacks it, and without either it returns to the queue after the acknowledgement timeout (docs: Anypoint MQ connector reference). A path of the flow that never reaches the `ack` leaves exactly this picture. Run in the lab (verify:mule section 7f): `MANUAL` without an ack leaves the message in flight. | Ack after the work succeeded, nack when it failed, and make sure every path ends in one of the two, error handlers included. Set the acknowledgement timeout above the longest run, and make the work safe to repeat (Scenario 10), because a message that came back runs again. |
| **17** | Messages of one group wait while other groups flow, and one message sits in flight | A FIFO queue keeps the order inside a message group (docs: Anypoint MQ queues), so a message that is delivered and never acked holds back its group. The lab delivers one message per group at a time (verify:mule section 7f). Whether the real broker holds the rest of the group back in exactly the same way is not in the docs pages I read (unverified). | Find the message in flight and the reason it is not acked or nacked, and fix that flow. Choose the group id with care: one group for everything turns one stuck message into a stopped queue, one group per customer limits the damage to that customer. |
| **18** | The same file is imported again on every poll, or the inbox never empties | The File listener (On New or Updated File) knows what is new through one of three strategies: delete after reading with `autoDelete`, move with `moveToDirectory`, or the watermark (docs: File connector, On New or Updated File). If none is set, nothing in the listener records that a file was handled. I did not find a sentence that states what the listener does then (unverified). Not run: the lab never reads the same file twice, so it cannot show this. | Set `moveToDirectory` or `autoDelete`, or enable the watermark, and test with a file that makes the flow fail so you know where it ends up. The watermark page uses two spellings for the mode (`CREATED_TIMESTAMP` in an example, `CREATION_TIMESTAMP` in the text), so take the value from the connector's own XML schema. |
| **19** | Truncated files are imported, or parsing fails on files that arrive from a slow upload | The listener picked up a file that was still being written. The File connector has `timeBetweenSizeCheck` to keep it from processing a file while it is written, the On New or Updated File source checks the size three times since connector 1.5.1 (and, per the 1.5.2 notes, does that check when no Redelivery Policy is enabled), and the matcher can skip files updated in the last N time units (docs: File connector release notes). Not run. | Set a time between size checks longer than the longest pause of the upload, or use the matcher's not-updated-in-the-last filter. A sender that uploads under a temporary name and renames the file when it is done solves it at the source (a general practice, not a Mule feature). |
| **20** | A scheduled job runs twice, milliseconds apart, after the application was scaled to two replicas | Without clustering CloudHub 2.0 runs a schedule individually on every replica, and with clustering on a single replica. The docs also say schedules can be triggered more than once and should be designed to prevent duplicate processing (docs: CloudHub 2.0, Manage schedules and Clustering). Not run: the lab's CLI model has `--clustered` but no scheduler. | Enable clustering (it needs at least two replicas and a redeploy), or make the job safe to repeat with a key recorded before the work starts (Scenario 10). Do not keep that key in a store that is lost on redeploy (row 29). |
| **21** | Memory climbs, or a flow fails with STREAM_MAXIMUM_SIZE_EXCEEDED, while a large file or query result is processed | Mule 4 buffers the content of a stream so that it can be read twice, and the docs warn that large unconsumed streams occupy buffer space until the event completes. Enterprise defaults to a file-store buffer (512 KB in memory, the rest in a temporary file), and the Kernel defaults to an in-memory buffer that grows by 512 KB up to its maximum and then fails the application (docs: Streaming in Mule apps; connector references name the error `STREAM_MAXIMUM_SIZE_EXCEEDED`). Not run: the lab has no memory model. | Process the payload as a stream (`foreach` or a batch job over the stream) and do not hold it in a variable. When a stream is read once, use `non-repeatable-stream`, which the docs say costs less memory. Set the in-memory size of the file-store strategy on purpose and raise a maximum only when the replica has the memory. |
| **22** | The disk of a replica fills with `dw-buffer-input`, `dw-buffer-output` and `dw-buffer-index` temporary files | DataWeave keeps small payloads in memory and writes to disk above a threshold, 1572864 bytes by default (property `com.mulesoft.dw.max_memory_allocation`, Mule 4.3.0 and later). The buffer files stay in the temporary directory until the streams that reference them are closed, which normally happens when the flow finishes, so many files remain during long-running and concurrent executions (docs: DataWeave Memory Management). Not run. | Reduce how many large transformations run at once, let the flow finish earlier, give the replica more disk, and move the temporary directory with `java.io.tmpdir` if the default one is small. Raising the threshold moves the cost from disk to memory, so change it only with a measurement. |
| **23** | A small replica is short of memory although the Java heap looks healthy during DataWeave work | DataWeave uses off-heap memory for its internal buffers by default. Since Mule 4.3.0 it takes them from a pool of 60 slots (`com.mulesoft.dw.memory_pool_size`), each 1572864 bytes (`max_memory_allocation`), which is about 90 MB, and allocates the rest on the heap. The docs say the off-heap setting can cause problems on machines with little memory (docs: DataWeave Memory Management; the multiplication is mine). Not run. | Count the off-heap pool in the size of the replica. Lower the pool size, or set `com.mulesoft.dw.directbuffer.disable` (Mule 4.2.2 and later) to true so that DataWeave uses the heap, and test under the load you expect. How to set a system property on your platform is not covered here. |
| **24** | Database calls get slower and slower under load while the database itself is idle | The Pooling Profiles page says the Database connector does not pool connections by default: every statement opens a connection and closes it again, unless a transaction is active, in which case the whole transaction uses one connection. A `db:pooling-profile` (`maxPoolSize`, `minPoolSize`, `acquireIncrement`, `maxWait`) turns pooling on. A transaction that also waits for a slow HTTP call holds its connection all that time. Not run: the lab has no connection pool. | Add a pooling profile sized from a load test, keep transactions short and do not call other systems inside them. The docs I read do not name the error type of an exhausted pool, so read the real error before deciding it is a pool problem. |
| **25** | A client that retries after a timeout gets a 500 because the same insert already succeeded | The first insert committed and the retry violates the primary key, which is raised as `DB:QUERY_EXECUTION` (docs: Database connector, errors). Run in the lab: the second POST of the same customer is a 500 with that type, the customer is in the table once and the first answer was a 200. | Answer the repeat as already existing: look the key up first and insert only when it is missing (the lab's solution), and still fail when the database itself is down. The lookup and the insert are two statements, so two requests at the same moment can still collide. Let the primary key be the final guard and treat its violation as already existing. |
| **26** | Callers receive an answer that ends early, or a 500 after part of a large body has arrived | With the default response streaming mode (`AUTO`) the listener uses Content-Length when the body size is known and Transfer-Encoding chunked otherwise, which is the case for a stream. `NEVER` always uses Content-Length and consumes streams when it must to learn the size (docs: HTTP Listener source). The docs do not say what a client sees when a stream fails after the first bytes have gone out, so this row is an inference from the three modes (unverified). Not run. | Fix the cause of the failing stream first (a closed connection, a query that fails half way). To get a clean error instead of a cut-off body, set the listener to `NEVER` so that the stream is read before the response starts, and accept that the whole payload is buffered (rows 21 to 23). |
| **27** | Connections stay open on the listener because clients start a request and never finish it | The listener raises a timeout error when it reads no data for the read timeout, and the docs say the Read timeout field exists to stop a client from sending a request that never completes (docs: HTTP Listener source). The default value is not in the pages I read (unverified). Not run. | Set a Read timeout that fits your largest legitimate upload, and watch for the timeout error in the log. It protects the listener, it does not slow down a client that keeps sending. |
| **28** | The first call after a deploy fails with OS:KEY_NOT_FOUND from os:retrieve | `os:retrieve` raises `OS:KEY_NOT_FOUND` for a key that is not in the store unless a default value is given, and the default is returned without being stored (docs: Object Store connector reference). On a first run, or after the store was emptied, the key does not exist yet. Run in the lab: a retrieve of `lastRun` is a 500 with that type, and with `os:default-value` it answers `never`. | Give the retrieve a default value that means no previous run, store the real value when the work is done, and test the flow on an empty store. Treat the store as something that can be empty (row 29). |
| **29** | Idempotency keys, watermarks or counters are gone after every redeploy on CloudHub 2.0, and work is processed again | CloudHub 2.0 clears local disk when an application restarts or redeploys, so a persistent object store that writes to local disk does not keep its data (docs: CloudHub 2.0 Clustering and Object Store v2). Studio and standalone Mule keep it because their disk persists, which is why this passes every local test. Not run: the lab keeps its object store for the whole session. | Enable Object Store v2 in Runtime Manager for state that must survive. The docs say it is rate limited and its use is metered and billable. Test the flow after a redeploy, not only after a restart of the local application. |
| **30** | The deployment is green but a connector never connected, and the first request fails | Every connector runs a connection test when the application is deployed. Unless its reconnection strategy has `failsDeployment` set to true, a failed test does not stop the deployment, and `failsDeployment` is false by default (docs: Reconnection Strategies). Not run. | Decide per connection whether the application is useful without it. For the ones it cannot live without, set `failsDeployment` to true so that the deployment fails and rolls back. Check the log after every deployment instead of trusting the status. |

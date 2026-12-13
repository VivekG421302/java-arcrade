## Hello Mule: A Greeting System API
Level: Beginner
Stack: Anypoint Studio, HTTP Listener, Set Variable, Choice, Transform Message, Logger

### What it should do
A first flow you can run on your laptop. `GET /greetings/{name}?lang=en|hi|es` returns JSON with the message, the language and a timestamp. A missing `lang` defaults to `en`, and an unknown language returns `400` with a JSON error body.

**Done when** these all behave as described:
```bash
curl "http://localhost:8081/greetings/Asha"            # 200, English message
curl "http://localhost:8081/greetings/Asha?lang=hi"    # 200, Hindi message
curl -i "http://localhost:8081/greetings/Asha?lang=xx" # 400 with an error body
```

### How the tech flows
1. An `HTTP Listener` receives the request and puts `name` in `attributes.uriParams` and `lang` in `attributes.queryParams`.
2. A `Set Variable` stores `lang` with `default 'en'` so the rest of the flow never sees a null.
3. A `Choice` router sends each language to its own `Transform Message`, with `otherwise` raising a `400`.
4. The DataWeave script builds the JSON response, and a `Logger` records the language and the name.

```diagram
{"n":"L:HTTP Listener:0:0|V:Set Variable lang with default:1:0|C:Choice router:2:0|T:Transform Message per language:3:0|O:!Choice otherwise: 400 error:2:1","e":"L>V:event|V>C:event|C>T:when a language matches|C>O:no match"}
```

### Problems it solves
- Seeing the Mule event (payload, attributes, variables) for real instead of in a diagram (Module 3).
- Content-based routing with `choice` (Module 5).
- Your first DataWeave output and `default` for missing values (Module 6).
- Running, debugging and calling an app locally from Anypoint Studio (Module 2).

## Orders Process API from a RAML Contract
Level: Beginner to Intermediate
Stack: Design Center, RAML 1.0, Exchange, API Manager mocking, APIKit, DataWeave, Object Store v2

### What it should do
Build the `orders-process-api` from Module 4 the API-first way. Design the contract (`GET /orders`, `GET /orders/{id}`, `POST /orders`) with the `pageable` trait, a shared `Order` type and an `Error` type. Publish it to Exchange, turn on the mocking service, and only then implement it with APIKit, storing orders in Object Store v2.

**Done when:**
- A teammate (or a second browser tab) can call the mock URL and get an example order before any flow exists.
- `POST /orders` with a bad body returns the `400` defined in the spec, and your own flow is never reached.
- `GET /orders/{id}` for an unknown id returns the spec's `404` error body.
- Changing the RAML and re-scaffolding does not break the flows you already wrote.

### How the tech flows
1. Write the RAML in Design Center, with `examples` on every type so the mock returns real-looking data.
2. Publish it to Exchange as version `1.0.0`, then switch on the mocking service and call it.
3. Import the published spec into Studio. APIKit generates the main flow and one flow per resource and method.
4. Implement each flow with DataWeave and `os:store` and `os:retrieve`, raising `APP:ORDER_NOT_FOUND` when an id is missing.
5. An `on-error-propagate` in the APIKit error handler maps errors to the spec's status codes.

```diagram
{"n":"D:Design in Design Center:0:0|M:Mock and publish to Exchange:1:0|S:Import the spec into Studio:2:0|K:APIKit scaffolds the flows:2:1|I:!Implement with DataWeave and Object Store:1:1","e":"D>M:|M>S:|S>K:|K>I:"}
```

### Problems it solves
- Contract-first design and why mocks unblock other teams (Module 4).
- Validation at the edge: bad requests never reach your flow (Module 4).
- Reusable traits, types and examples (Module 4).
- Typed errors and status mapping (Module 8).

## Customer 360 Aggregator
Level: Intermediate
Stack: scatter-gather, HTTP Request, DataWeave, try scope, on-error-continue, Mocking Service

### What it should do
`GET /customers/{id}/360` calls three backends in parallel (profile, orders, loyalty) and returns one merged JSON document. If one backend fails, the response is still `200` with the data it did get and a `warnings` array that names what is missing.

Use the Mocking Service of three small APIs you design yourself as the backends, so you can switch a backend off and see the effect.

**Done when:** all three up gives a complete document, one route down gives a partial document plus a warning, and all three down gives a `503` with a clear error.

### How the tech flows
1. The listener reads `id` and stores a `correlationId` variable (`default uuid()`).
2. A `scatter-gather` runs three `HTTP Request` routes in parallel, each wrapped in a `try` scope with `on-error-continue` that returns a fallback payload with a `failed: true` flag.
3. A `Transform Message` reads `payload[0].payload`, `payload[1].payload` and `payload[2].payload`, merges them, and builds `warnings` from the routes that failed.
4. If every route failed, the script raises `APP:ALL_BACKENDS_DOWN`, which an `on-error-propagate` maps to `503`.

```diagram
{"n":"L:Listener: GET customers id 360:0:1|P:Profile route:1:0|O:Orders route:1:1|Y:Loyalty route:1:2|M:!Merge in DataWeave with warnings:2:1","e":"L>P:parallel|L>O:parallel|L>Y:parallel|P>M:|O>M:|Y>M:"}
```

### Problems it solves
- Parallel fan-out and reading `Array<Message>` results (Module 5).
- Partial failure that does not fail the whole request (Module 8).
- Merging three payloads with DataWeave (Module 6).
- Timeouts on every `HTTP Request` so a slow backend cannot hang a thread (Module 7).

## CSV Order Importer: File to Database
Level: Intermediate
Stack: File connector, DataWeave CSV, Batch Job, Database connector, PostgreSQL in Docker

### What it should do
Drop a CSV of orders into an `inbox` folder and watch it land in a database. Valid rows are inserted, invalid rows (bad dates, negative quantity, unknown product) are written to `rejects.csv` with the reason, and a summary of loaded, processed and failed counts is logged at the end.

**Done when:**
- Restarting the app does not reprocess files it already handled.
- Importing the same file twice does not create duplicate rows.
- A 100,000-row file imports without the app running out of memory.

### How the tech flows
1. A `File` listener with a watermark on the last-modified time picks up new files only, and moves each one to `processed` after success.
2. A `Batch Job` loads records and processes them in steps, with a streaming CSV read so the whole file is never held in memory.
3. A `Batch Step` validates each record in DataWeave, and its `Batch Aggregator` (size 500) hands arrays of records to one `db:bulk-insert` with an upsert (`ON CONFLICT DO NOTHING`) so a retry cannot create duplicates.
4. A second `Batch Step` with `acceptPolicy="ONLY_FAILURES"` writes each failed record and its reason to `rejects.csv`.
5. `on-complete` logs the batch result counts.

```diagram
{"n":"F:File listener with watermark:0:0|B:Batch job: load records:1:0|V:Step: validate and bulk insert:2:0|R:Step ONLY_FAILURES: write rejects.csv:2:1|C:!on-complete: log the counts:1:1","e":"F>B:new file|B>V:records|V>R:failed records|V>C:done|R>C:done"}
```

### Problems it solves
- Volume processing with chunking and failure statistics (Module 5).
- Idempotent writes and watermarks, so a restart is safe (Modules 7 and 11).
- CSV in, SQL out, with explicit coercions (Module 6).
- Streaming strategies for big payloads (Module 3).

## Reliable Order Intake with Anypoint MQ
Level: Intermediate to Advanced
Stack: Anypoint MQ, manual acknowledgement, Object Store v2, correlation IDs, dead-letter queue

### What it should do
`POST /orders` accepts an order, answers `202` straight away with a tracking id, and a separate consumer flow saves the order to a database. The system must survive a crash at any point: no order lost, no order saved twice, and a message that cannot be processed ends in a dead-letter queue instead of looping forever.

**Done when** you can prove each of these by testing it:
- Stop the database mid-run: no order is lost, and all of them arrive after it is back.
- Send the same request twice with the same `Idempotency-Key`: exactly one row exists.
- Send a deliberately broken message: it lands in the dead-letter queue after the retry limit.
- One `correlationId` appears in the logs of the API flow and the consumer flow.

### How the tech flows
1. The API flow checks the idempotency key with `os:store` and `failIfPresent`, publishes to the queue with the `correlationId` as a message property, and returns `202`.
2. The consumer flow subscribes with `MANUAL` acknowledgement, rehydrates the `correlationId` from the properties, and inserts into the database.
3. The message is acknowledged only after the insert succeeds. On failure it is not acknowledged, so it returns to the queue.
4. After the configured number of attempts the queue moves the message to its dead-letter queue, where an alert watches its depth.

```diagram
{"n":"A:API flow: key check, publish, 202:0:0|Q:Queue with DLQ policy:1:0|C:Consumer: MANUAL ack after insert:2:0|D:Database:3:0|X:!Dead-letter queue and alert:1:1","e":"A>Q:publish|Q>C:deliver|C>D:insert|Q>X:too many failures"}
```

### Problems it solves
- Why AUTO acknowledgement loses messages, and MANUAL does not (Module 7).
- Idempotent receivers and at-least-once delivery (Module 11).
- Carrying a correlation ID across an asynchronous boundary (Module 11).
- Poison messages and dead-letter handling (Modules 7 and 8).

## Lock It Down: Policies, Secrets and TLS
Level: Advanced
Stack: API Manager, API Autodiscovery, Client ID Enforcement, Rate Limiting, JWT Validation, Secure Properties, TLS

### What it should do
Take the Orders Process API and make it safe to put on the internet. Register it in API Manager through Autodiscovery, require client credentials, apply two rate-limit tiers, validate JWTs, move every secret into encrypted properties, and serve the API over HTTPS.

**Done when:**
- A call without credentials gets `401`, and a call with valid credentials gets `200`.
- A client on the `Basic` tier gets `429` after its limit, while a `Gold` client does not.
- The repository contains no plain-text password: searching the XML and yaml for `password` finds only `${secure::...}` references.
- A deliberately wrong `apiId` is caught by your deploy checklist before it reaches production.

### How the tech flows
1. Add `api-gateway:autodiscovery` with `apiId` and `flowRef` taken from per-environment properties.
2. In API Manager apply Client ID Enforcement, create SLA tiers, and apply Rate Limiting that uses them.
3. Apply JWT Validation with your identity provider's JWKS URL, and read the validated claims in the flow with DataWeave.
4. Encrypt passwords with the Secure Properties tool, reference them as `${secure::db.password}`, and pass the `MASTER_KEY` only from the deployment target.
5. Configure an HTTPS listener with a keystore, and add a truststore if you enable mutual TLS.

```diagram
{"n":"C:Client with credentials:0:0|G:API Manager policies:1:0|A:Orders Process API:2:0|K:Keystore and truststore:1:1|S:Secure properties and MASTER_KEY:2:1","e":"C>G:call|G>A:allowed|K>G:TLS identity|S>A:secrets at startup"}
```

### Problems it solves
- Applying policies without changing integration code (Module 9).
- The quiet failure of a wrong `apiId` (Module 9).
- Keeping secrets out of Git (Module 9).
- Keystores, truststores and two-way TLS (Module 9).

## Tested and Shippable: MUnit and a CI/CD Pipeline
Level: Advanced
Stack: MUnit, Maven, Mule Maven Plugin, Connected Apps, GitHub Actions or Jenkins, Anypoint CLI

### What it should do
Put a safety net under the Orders Process API. Write an MUnit suite that needs no network, then build a pipeline that tests, deploys to Sandbox, runs a smoke test, waits for a human approval and then deploys to Production.

**Done when:**
- `mvn clean test` runs offline and fails when you deliberately break a flow.
- Every flow has a happy-path test, and the main error paths use `expectedErrorType`.
- Pushing a change deploys to Sandbox automatically and to Production only after approval.
- A failed smoke test triggers a rollback to the previous version.

### How the tech flows
1. Write tests with the behavior, execution and validation sections. Use `munit-tools:mock-when` for every connector and `assert-that` for results.
2. Add a coverage threshold in the MUnit Maven plugin configuration so the build fails below it.
3. Put per-environment values in `config/dev.yaml`, `sandbox.yaml` and `prod.yaml`, and pick one with `-Denv`.
4. The pipeline authenticates with a Connected App (client credentials) whose secrets live in the CI secret store, never in the repository.
5. Each stage is a Maven or CLI step. The smoke test calls a health endpoint and a synthetic transaction.

```diagram
{"n":"C:Commit and build:0:0|T:mvn clean test with MUnit:1:0|S:Deploy to Sandbox and smoke test:2:0|A:Manual approval:3:0|P:Deploy to Production and smoke test:3:1|R:!Rollback to the previous version:2:1","e":"C>T:|T>S:tests pass|S>A:|A>P:approved|P>R:smoke test fails"}
```

### Problems it solves
- Testing flows without real systems (Module 10).
- One artifact, many environments (Module 10).
- Pipelines that survive staff changes through Connected Apps (Modules 2 and 10).
- A rollback that actually works because every version is kept (Module 10).

## Capstone: Order-to-Cash Integration
Level: Capstone
Stack: API-led connectivity, Exchange fragments, APIKit, DataWeave, Anypoint MQ, Object Store, MUnit, CloudHub 2.0, Anypoint Monitoring

### What it should do
Deliver a complete, three-layer integration for a small business. A mobile app calls an Experience API. That calls the `orders-process-api`, which orchestrates three System APIs: customers, inventory and billing. An order is accepted, stock is reserved, the customer is checked, an invoice is created, and the customer gets a confirmation event.

**Done when** your written acceptance checklist is fully ticked:
- Every API has a published RAML contract in Exchange, and a shared fragment holds the common types and traits.
- No layer calls past the layer below it.
- The custom error types are defined under known parents, and every API returns the same error envelope.
- All three System APIs and the Process API have MUnit suites and a CI pipeline.
- Policies are applied and every secret is encrypted.
- Deployed to Sandbox on CloudHub 2.0 with at least two replicas.
- A monitoring dashboard, an alert on dead-letter depth and a `/ready` endpoint exist.
- A one-page runbook explains how to find an order by `correlationId` and what to do for the three most likely failures.

### How the tech flows
1. Design all four contracts first and publish the types and traits as an Exchange fragment.
2. Build the System APIs to wrap their systems of record, and the Process API to orchestrate them with `scatter-gather` for reads and a saga-style compensation for failed writes.
3. Publish `ORDER_CONFIRMED` to Anypoint MQ and let a consumer send the confirmation, using an idempotent receiver.
4. Add policies, secure properties and TLS, then the MUnit suites and the pipeline.
5. Deploy to Sandbox, break things on purpose (stop a System API, send a duplicate, send a poison message), and confirm that the dashboards, alerts and runbook tell you what happened.

```diagram
{"n":"M:Mobile app:0:0|E:Experience API:1:0|P:Process API: orders-process-api:2:0|C:System API: customers:3:0|I:System API: inventory:3:1|B:System API: billing:3:2|Q:!Anypoint MQ: ORDER_CONFIRMED event:2:1","e":"M>E:|E>P:|P>C:|P>I:|P>B:|P>Q:publish"}
```

### Problems it solves
- Putting every module together on one realistic problem, the way you will meet it at work.
- Respecting the layers of API-led connectivity under pressure (Module 1).
- Operating what you built: dashboards, alerts, runbooks (Module 11).
- Proving it works by failing it on purpose (Modules 8, 10 and 11).

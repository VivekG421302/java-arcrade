# Java Mastery Platform

A phase-gated learning app that renders `content/roadmap.md` (Part 1 roadmap, Part 2 LeetCode bank, Part 3 anti-patterns, Part 4 production scenarios).
React 18 + Vite + TypeScript, Tailwind, React Router, Supabase (auth + progress), Prism (VS Code Dark+ tokens), Framer Motion, lucide-react (icons), react-markdown.

## Setup
```bash
npm install
cp .env.example .env        # add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev                 # regenerates src/content.json from the markdown, then starts Vite
```
1. Create a Supabase project, open **SQL Editor**, and run `supabase/schema.sql` (tables + row-level security + profile trigger).
2. In **Authentication → Providers**, keep Email enabled (disable "Confirm email" for quicker local testing).
3. No env vars? The app still works in **guest mode**: progress is stored in localStorage.

## Question bank content
Each of the 100 questions has a problem statement, test cases (input and expected output), the expected complexity and a Java solution, all in `content/problems/*.txt` (one block per question; format described at the top of `scripts/problems.mjs`). `npm run content` merges them into `src/content.json`.
Every solution is compiled and run against its test cases by `node scripts/verify-problems.mjs` (needs JDK 11+; currently 100/100 pass). Run it after editing any solution.

## How it works
- **Content**: `scripts/build-content.mjs` parses the markdown into `src/content.json` (Java: 11 modules / 132 sections from the Backend Study Guide, Rust: 7 modules / 37 sections from the Rust Backend Engineering Mastery Syllabus, PostgreSQL: 2 modules / 12 sections so far (batch 1); 100 questions, 10 deep-dive + 40 matrix anti-patterns, 10 + 20 scenarios). To update content, edit `content/roadmap.md` and re-run `npm run dev` / `npm run build`. Inline LaTeX (`$O(N \log N)$`) is converted to plain text.
- **Gating** (`src/hooks/useProgress.tsx`): only the first module/phase starts unlocked; the next unlocks when the previous is `completed` (both courses call a gated step a module). Pass mark is 80%.
- **Tests** (`src/lib/tests.ts`): 5 per module/phase (4 MCQ + 1 code). 4/5 = 80%, so one miss is allowed. Questions show one at a time (less cognitive load, simpler keyboard flow, full width for code). Edit or add questions there.
- **Attempts**: 3 failed attempts per browser session, then a 24-hour lock (stored in localStorage per user).
- **Supabase tables**: `phase_progress` (status, best score, attempts, completed_at) and `test_attempts` (answers jsonb, score, passed).
- **Notes**: the original prompt's schema had `profiles.full_text`; this uses `full_name`. Grading runs in the browser, so a determined user could write their own rows; move grading to an Edge Function if integrity matters.

## Differences from the spec
- Components are consolidated into fewer files (`components/Layout.tsx`, `content.tsx`, `ui.tsx`, `TestRunner.tsx`) rather than one file each.
- The Question Bank uses "Show more" paging (40 at a time) instead of a virtualized list; 100 rows is light enough.
- The right-hand TOC lists the sections of the current phase (toggle in the top bar, xl screens).

## PWA and favicon
Installable (manifest + `public/sw.js`, offline shell cache, icons in `public/icons`, `public/favicon.svg`). The service worker only registers in production builds (`npm run build && npm run preview`). `vercel.json` rewrites deep links to `index.html`.

## Daily 12:00 reminder
Click the bell in the top bar to allow notifications. Three layers, so it works in as many situations as possible:
1. **App open**: a timer checks every minute and on tab focus; notifies once per day at or after 12:00 local time.
2. **Installed Chromium PWA**: Periodic Background Sync wakes the worker now and then and sends the reminder if it is past noon. Browsers decide the timing, so this is best-effort.
3. **Server push (the reliable one, works with the app closed)**: needs a one-time setup:
   ```bash
   npx web-push generate-vapid-keys                       # put the public key in .env as VITE_VAPID_PUBLIC_KEY
   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com CRON_SECRET=$(openssl rand -hex 16)
   supabase functions deploy daily-reminder --no-verify-jwt
   ```
   Then run `supabase/reminder-cron.sql` (fill in the project ref and secret). The function runs every 30 minutes and notifies each subscription at 12:00 in that device's own timezone (IST included). Server push requires being signed in, because subscriptions are stored per user. Duplicates are avoided with a shared notification tag.

On iPhone/iPad, notifications only work after you "Add to Home Screen" (iOS 16.4+).

## Java IDE (prototype)
Open it from a question ("Practice in IDE") or with the terminal icon in the top bar. The app shrinks into a phone-sized view and an IDE opens beside it, on the same screen.
- **Hide the app view**: the panel-left icon in the IDE header slides the app out to the left; click it again to bring it back.
- **Terminal**: dock it at the bottom, right, top or left, or toggle it. `Ctrl+Enter` runs the code.
- **Starter code**: every question gets a stubbed class plus a `Main` with the sample tests as comments (generated by `npm run content`; all 100 compile). Your code is kept per question in localStorage; the reset button restores the starter.
- **How code runs**: browsers cannot run `javac`, so code is sent to a [Judge0](https://github.com/judge0/judge0) server (public CE by default, rate limited; set `VITE_JUDGE0_URL` for your own). It needs an internet connection, and the entry point must be `public class Main`.
- Built for laptop-sized screens; on small screens the IDE is not laid out.
- To remove the feature: delete `components/Workspace.tsx`, `CodeEditor.tsx`, `hooks/useIde.tsx`, `lib/runner.ts` and unwrap `<Workspace>` in `App.tsx`.

### PostgreSQL in the IDE (PGlite)
The PostgreSQL course has a real SQL IDE with no server: [PGlite](https://pglite.dev) (PostgreSQL compiled to WebAssembly) runs inside a Web Worker in your browser.

- **How a run works.** Run behaves like `psql -f query.sql`: every statement runs in order, results print as psql tables (`(3 rows)`, `INSERT 0 2`, `RAISE NOTICE` lines), and an error prints `psql:query.sql:LINE: ERROR: ...` with the caret under the problem, then the script carries on. Each run starts from a **fresh database** (all schemas and roles dropped, session settings cleared), so a script always means the same thing.
- **First use** downloads about 15 MB (`pglite.wasm` + `pglite.data`, only fetched when you open the SQL IDE) and takes a few seconds; after that a run takes milliseconds. Nothing leaves your browser and it works offline once cached.
- **Runaway queries.** WebAssembly PostgreSQL cannot honour `statement_timeout`, so a script that runs for more than 15 seconds is stopped by terminating the worker; the database restarts on the next run.
- **Limits.** One connection (no concurrent sessions, no `pg_stat_activity` of other backends), no psql meta-commands such as `\dt` (query `pg_tables` / `information_schema` instead), no contrib extensions yet, and data is not kept between runs.
- **Code.** `src/lib/sql/engine.ts` (splitter, psql formatting, reset: no browser imports, also used by the Node verifier), `src/lib/sql/worker.ts` (owns PGlite), `src/lib/sqlRunner.ts` (starts and restarts the worker). `vite.config.ts` excludes PGlite from pre-bundling and builds workers as ES modules.

### Hands-on exercises between sections
Java, Rust and PostgreSQL modules have small coding exercises placed between sections. Each card shows the task and expected output; **Open in the IDE** loads a starter whose `main` already prints every test case, and a run that prints every expected line marks the exercise done (kept per user and course in `exdone:<user>:<course>`).

- **Add one:** drop a file in `content/exercises/java/`, `rust/` or `postgres/`: `id`, `module` (position in the course), `after` (section number it follows), `title`, `level`, then `@@ task`, `@@ hint`, `@@ expect` (one expected output line per line), `@@ starter`, `@@ solution`. Use a unique `id` (Java `m<module>-...`, Rust `r<module>-...`, PostgreSQL `p<module>-...`). `npm run content` builds `src/exercises.json`.
- **Verify:** `node --experimental-strip-types scripts/verify-exercises.mjs [java|rust|sql]` runs every solution (must solve it) and starter (must run cleanly and must not count as solved). Judge0 runs Java 17 and Rust 1.40, so keep to those language levels and the standard library only. SQL runs on a real PGlite (PostgreSQL 18).

### Keyboard shortcuts
Hover or focus any button (or long-press on touch) to see its tooltip with the shortcut. On macOS use Option instead of Alt and Command instead of Ctrl.

| Action | Keys |
| --- | --- |
| Open / close the IDE | Alt+I |
| Run | Ctrl+Enter |
| Previous / next problem | Alt+P / Alt+N |
| Toggle terminal | Alt+T |
| Cycle terminal position (bottom, right, top, left) | Alt+D |
| Hide / show the app view | Alt+H |
| Narrower / wider app view | Alt+[ / Alt+] |
| Smaller / bigger terminal | Alt+- / Alt+= |
| Reset code to starter | Alt+Z |
| Smaller / bigger editor text | Alt+, / Alt+. |
| Wrap long lines | Alt+W |
| Switch course (Java / Rust / PostgreSQL / MuleSoft) | Alt+O |
| Go to Home | Alt+Q |
| Focus the editor / leave it | Alt+C / Esc |
| Toggle Java solution / open LeetCode (for the problem in the IDE) | Alt+S / Alt+L |
| Open the app menu | Alt+M |
| Jump to search (Question Bank) | / |

Resize handles (between the two screens and between editor and terminal): drag, double-click to reset, or focus and use the arrow keys (Enter resets). Sizes are remembered.

### Layout behaviour
- **Sidebar**: on a wide screen with the IDE closed it sits beside the content and shares the space (no dimming). On small screens, or whenever the IDE is open (so the app is phone-sized), it opens as an overlay covering the app view, and closes when you pick something, tap outside it, press Esc or use the menu button.
- **Small screens**: the app and the IDE are two full-screen views. The panel icon in the IDE header (or the terminal icon in the top bar) switches between them. A symbol keyboard (brackets, operators, `->`, Tab, caret arrows and common Java snippets) sits above the native keyboard while you edit.
- **Errors**: lines named in compiler errors or stack traces are highlighted in the editor and the line number turns red; `Main.java:12` in the terminal jumps to that line. Editing clears the highlight.

### Preferences (saved in localStorage)
Everything you adjust is remembered per browser: theme, reminder on/off, the docked sidebar and its expanded sections, the IDE (open/closed, current problem, app-view width, terminal position, size and open state, editor text size and wrapping), the Question Bank difficulty filter, your code per problem, reading progress and test results. Line wrapping defaults to on for small screens until you choose otherwise. The reset button in the top-bar settings menu clears the layout and preference keys (not your code or progress).

Cursors follow the action: grab/grabbing on scrollable chip rows (drag to scroll), resize cursors on the drag handles, not-allowed on disabled controls, progress while code is running.

## Courses: Java and Rust
The app hosts two complete, independent courses. Pick one from the dropdown in the middle of the top bar, on the home page, or with Alt+O; the choice is remembered.

| | Java | Rust |
| --- | --- | --- |
| Roadmap | `content/roadmap.md` | `content/rust/roadmap.md` (7 modules, 37 sections: a plain-English overview per module, 29 chapters each with a story, tables and diagrams above the full technical detail, and the capstone checklist) |
| 100 problems | `content/problems/*.txt` | `content/rust/problems/*.txt` (statements and test cases are shared; each course has its own solutions, approaches and starters) |
| Anti-patterns / scenarios | in the roadmap file (Parts 3 and 4) | in the Rust roadmap file (Parts 3 and 4) |
| Projects | `content/projects/java.md` | `content/rust/projects.md` |
| Module tests | `JAVA_TESTS` in `src/lib/tests.ts` | `RUST_TESTS` in `src/lib/tests.ts` |

- **Separate progress and code.** Rust modules are stored as phase ids 301-307 in `phase_progress` / `test_attempts` (no schema change; the old six-phase Rust ids 101-106 are left untouched and ignored), locally under `rows:<user>:rustmod`. Your code is kept per course (`code:<n>` for Java, `code:rust:<n>` for Rust).
- **Rust in the IDE.** Rust highlighting, a Rust starter per problem (stubbed `impl` plus a `main` with the sample tests as comments), `rustc main.rs` in the terminal and error lines parsed from `--> main.rs:LINE`. Judge0 CE's default Rust is 1.40, so the solutions avoid newer APIs (they use `std::i32::MAX`, no `matches!`, etc.); set `VITE_RUST_LANG_ID` if your Judge0 has a newer toolchain.
- **Index-based variants.** A few problems cannot be written with safe owning pointers, so the Rust course changes their representation and says so in the statement: Copy List with Random Pointer (arena), both Linked List Cycle problems (`next` index vector) and Clone Graph (`Rc<RefCell<Node>>`).
- **Verification.** `node scripts/verify-rust.mjs` compiles every Rust solution (each in its own module) and runs its test check; all 100 pass on editions 2015, 2018 and 2021 (`--edition 2015|2018|2021`). The Java equivalent is `node scripts/verify-problems.mjs`. Rust code samples in the roadmap were compiled as well.

## Projects (Part 5)
Each course ends with eight projects to build, each describing **what it should do**, **how the tech flows** through it and **the problems it solves**.

## IDE theme
The IDE follows the app theme (settings menu, `…`): a dark editor in dark mode and a light one in light mode, including the terminal, popovers and the symbol keyboard. Syntax colours come from two palettes (VS Code Dark+ and a tuned Light+). Every colour was checked for at least 4.6:1 contrast against its background, including on the red error-line row, and line numbers use dedicated readable greys. Code blocks in the lessons stay dark in both themes.

## Diagrams in the roadmap
Fenced blocks tagged `diagram` (flow) or `sequence` (message steps) in `content/roadmap.md` hold a compact JSON spec and are drawn as theme-aware SVG by `components/Diagram.tsx`. Node format `id:label:column:row` (prefix the label with `!` for an end state); edges `a>b:label`.

## PostgreSQL & pgAdmin 4 course (batches)
- **Roadmap**: `content/postgres/roadmap.md`, written as `# PART 1` then `## Module N`, with one `### Chapter N.N` per chapter. Every chapter keeps the same seven sections (`####`): 1 The Pain, 2 Imagine, 3 The Fix & How It Works (opens with a diagram), 4 pgAdmin 4 & SQL Practical Workflow, 5 Comparison Table, 6 What The Fix Cost, 7 Interview & Legacy Trivia. Each module starts with an Overview section. Batch 1 = Modules 1-2 (10 chapters). To add the next batch, append its modules to this file in the same shape and add their tests to `POSTGRES_TESTS` in `src/lib/tests.ts`; `npm run content` picks them up.
- **Progress**: PostgreSQL modules use phase ids 401+ in `phase_progress` / `test_attempts` (no schema change) and the `:pgmod` localStorage suffix.
- **Tests**: 5 per module (4 MCQ + 1 SQL fill-in), same 80% gate and attempt lock as the other courses.
- **Not there yet**: question bank, anti-patterns, scenarios and projects (the sidebar and home page hide empty parts), and the module tests' code questions.
- **Verification**: the chapter SQL was run against a real PostgreSQL 16 server. Samples that use PG17+ features need a newer server.

## MuleSoft Anypoint Platform & Mule 4 course
- **Roadmap**: `content/mulesoft/roadmap.md`, written as `# PART 1` then `## Module N` (11 modules, 104 sections), with one `###` per numbered section of the source course (`mulesoft-complete-course.md`) and a `Before you start` section holding the version, audience and prerequisites. `npm run content` picks it up (storage prefix `mu`).
- **Progress**: MuleSoft modules use phase ids 501+ in `phase_progress` / `test_attempts` (no schema change) and the `:mulemod` localStorage suffix.
- **Tests**: 5 per module (4 MCQ + 1 fill-in-the-blank) in `MULESOFT_TESTS` in `src/lib/tests.ts`, same 80% gate and attempt lock as the other courses. Fill-in answers are matched after lower-casing and stripping everything except a-z, so `accept` keys must be letters only.
- **Code blocks**: `xml`, `yaml`, `properties`, `json` and `bash` use Prism grammars; `dataweave` is aliased to the JavaScript grammar and `groovy` to `clike` (see `ALIAS` in `components/content.tsx`).
- **Visuals**: every concept section carries an Imagine story and a diagram or sequence (90 in total), Common mistakes are tables, and `Which Mule version?` tables appear only where the facts were verified against MuleSoft's docs (2.2, 3.7, 6.2, 11.5).
- **Projects**: `content/mulesoft/projects.md` has 8 hands-on builds in difficulty order. Project 2 is the Orders Process API from Module 4, and the last one is the capstone.
- **IDE (DataWeave)**: the MuleSoft course has the in-app IDE (`ide: true`, language `dataweave`, file `transform.dwl`). DataWeave runs **in the browser** through its own interpreter (`src/lib/dataweave.ts`, wrapped by `src/lib/dwRunner.ts`), the same idea as PGlite for PostgreSQL: no server, works offline. It supports the core language this course teaches (header `output`/`var`/`fun`, selectors, operators, lambdas with `$`/`$$`, `map`/`filter`/`reduce`/`groupBy`/`mapObject`/`pluck`/`orderBy`, `match`, `do`, `default`, `as`, JSON, CSV and XML output) and fails with an explicit message for anything outside that subset instead of guessing. It is not the Mule runtime: flows, connectors and `mvn` do not run here.
- **Exercises**: 16 graded DataWeave exercises in `content/exercises/mulesoft/` (modules 3, 5, 6, 8 and 11), same format as the PostgreSQL ones. The IDE has no incoming Mule message, so exercises define `var payload`, `var attributes` and so on in the header.
- **Verifier**: `npm run verify:dw` runs 50 interpreter cases and checks every MuleSoft exercise (the solution must pass, the starter must not).
- **Mule Lab** (`/lab`, sidebar "Part 6 · Hands-on"): a simulated Mule runtime in the browser with twenty guided labs (three on Anypoint MQ with a Queues tab, three on API Manager policies with an API Manager tab, two on the Database connector with a Database tab that shows the tables and every statement the database received, with its bound values, a batch job that imports a CSV and keeps the rejects, one on APIkit that routes requests against a RAML contract, and one on shipping an update to CloudHub 2.0 with `anypoint-cli-v4` in the terminal). The learner edits real Mule XML, presses Deploy, sends requests, and watches the **trace** (the event's payload, variables and attributes before and after every processor), the **flow canvas** (Studio-style, executed steps lit up), the logs, a **terminal** (`ls`, `cat`, `nano`, `curl`, simulated `mvn clean package`, `deploy`, `systems down <id>`, `poll`), a **FileZilla-style transfer pane** (laptop and SFTP server; an upload wakes the `file:listener`) and a **Systems** panel to break the mock backends on purpose. Code: `src/courses/mulesoft/engine` (XML parser, virtual filesystem, mock systems, `runtime.ts`, `shell.ts`), `labs.ts` (labs with automated checks) and `lab/` (UI). It supports the processors listed in `SUPPORTED` (listener, request, set-payload/variable, logger, transform, choice, flow-ref, foreach, scatter-gather, first-successful, try and error handlers, raise-error, async, until-successful, os:*, file:*, anypoint-mq:*, db:select/insert/update/delete and the bulk operations, batch:job with steps, aggregators and on-complete, apikit:router over a small RAML subset), validates like Studio (problems with line numbers), and models error handling as documented: handlers are tried in written order and the first match runs; a custom error type needs its own namespace. It is a teaching simulator: timings, threading and the error hierarchy beyond the documented chains are simplified, and APIkit is a small model (static resources, methods, query parameters and body media types; no URI parameters, types or body validation), and in labs that give you an Anypoint organization the terminal's `anypoint-cli-v4` drives a model of CloudHub 2.0 / Runtime Manager (command names, flags, defaults and update rules from the docs, outputs ours). Progress and files are kept per lab in localStorage (`mulelab:v1:<lab id>`).
- **Verifier**: `npm run verify:mule` runs the runtime scenarios and every lab (the solution must pass all steps; the starter must not).
- **Code review (Part 3)**: ten detailed anti-patterns with code that runs in the Mule Lab (a catch-all `on-error-continue`, a catch-all handler written first, SQL pasted together, a request per item in `foreach`, `until-successful` around a call that must not repeat, `async` for work that matters, the default error response, a payload that an operation replaced, two scatter-gather routes writing one variable, a logger that writes the whole payload). `npm run verify:mule` takes every Problematic and Remediated block out of the roadmap, deploys it in the lab runtime and runs the failure or the fix that the text claims, and checks that each "Try it in the lab" note names a lab that has the connections the code uses.
  The matrix (rows 11-50) lists forty more review findings with a severity, the root cause and the fix; every Mule fact in it was read in docs.mulesoft.com or is pinned by an earlier verifier section, and `verify:mule` checks the table and runs the rows that the lab can show.
- **Production scenarios (Part 4)**: ten detailed scenarios, each a real symptom with numbered triage steps and a flow as found and after the fix (a slow system that ends in `HTTP:TIMEOUT`, a partner refused with 401 and 429, a dead-letter queue that fills, a wrong `apiId` that leaves the API unprotected, a batch job that stops at the first bad row, the database down, one failed scatter-gather route that takes the page down, a null in an arithmetic expression, `--property` replacing every property, a redelivered message that creates the order again). `npm run verify:mule` (section 13) builds each app from the named lab's own configuration, reproduces the symptom in the lab runtime, applies the fix and checks what the text claims. A matrix of twenty more symptoms follows (a listener path that does not match, Gatekeeper's 503, a rotated JWT key, files read twice or half written, a schedule that runs on every replica, streams and DataWeave buffers that fill memory and disk, a database without a pool, an object store that does not survive a redeploy). Each row says whether the lab runs it (section 13b) and where the docs are silent.
- **Not there yet**: question bank.
- **Source corrections** made while converting: 11.5 sizing and 11.8 deployment tactics (checked against the CloudHub 2.0 architecture, pricing and "Updating Apps" pages and the CLI page: 1 vCore is 4 GB total memory and 2 GB of heap, not "about 1 GB"; sizes run from 0.05 and 0.1 to 4 vCores and are named offerings under usage-based pricing (`mule.nano` to `mule.2xlarge`, `.mem` variants); replicas below 1 vCore can burst but only 1 vCore or more gives consistent performance; both CloudHub 1.0 and 2.0 scale vertically and horizontally, so the "workers vertical, replicas horizontal" split was dropped; whether a deploy stops the app is decided by the update strategy (rolling or recreate), not by the replica size alone; rolling updates are incremental with two versions side by side, a failed update rolls back; "one at a time", "N+1 capacity" and "kill a worker" were not in the docs and were removed or reworded), 4.7 APIKit Scaffolding and 4.8 spec drift (checked against the APIkit for REST scaffolding reference: there is no separate `api-error-handler`, the error handler is an `error-handler` inside the generated main flow with one `on-error-propagate` per `APIKIT:` type that sets the JSON message and the `httpStatus` variable, and the listener answers with `vars.httpStatus`; the 400 is therefore not "defined by the spec" and the 201 is set by your flow; flows are generated per action, resource and content type with no source, nested resources continue with backslashes (`get:\users\userbyid:api-config`), the console flow listens on `/console/*`; the router validates the payload, headers, query parameters and URI parameters but not everything in the spec and not security, which API gateway policies check earlier; a missing flow gives "not implemented"; spec drift is a renamed flow or config, answered with 501, fixed by renaming or an `apikit:flow-mapping`, not by "regenerating"), 10.7 Anypoint CLI (checked against the Anypoint CLI 4.x pages for authentication, the list of commands and the CLI for Cloudhub 2.0, and the 4.x release notes: credentials are set one value per command (`conf client_id`, `conf client_secret`, `conf organization`), not `conf set --clientId=... --clientSecret=...`, or through `ANYPOINT_*` environment variables; with no environment named the default is production; the CloudHub 2.0 commands are `runtime-mgr:application:deploy|describe|list|modify|start|stop|logs|download-logs|delete`, so there is no `cloudhub2` word in the command, no `application restart` and no `logs --follow`; `deploy` takes an Exchange `<artifactID>`, not a local JAR; `--replicas` defaults to 1, `--replicaSize` to 0.1 vCores and `--updateStrategy` to `rolling`; the npm package is now `anypoint-cli-v4-public`; the claim that the CLI also manages Anypoint MQ was dropped because no retrieved page lists MQ commands), 5.10 and 8.7 Batch (checked against the Batch Component Reference, Batch Job Phases, Batch Processing, Handling Errors During Batch Job and the Mule 4 batch migration page: `batch:set-record-variable` does not exist in Mule 4, plain `set-variable` and `vars` replaced `recordVars`; `acceptPolicy` takes `NO_FAILURES` (the default), `ONLY_FAILURES` or `ALL`, not `ONLY_SUCCESS` or `ONLY_FAILURE`; `filter-expression` became `acceptExpression`; `maxFailedRecords` defaults to 0, so a job does stop at its first failed record and still runs `on-complete`; the job runs asynchronously; block sizes are `blockSize` (100), not "auto-tuned"), 7.3 Database connector and the MUnit mock in 10.x (checked against the Database Connector 1.16 reference and examples: Mule 4 reconnection is the core `<reconnection><reconnect/></reconnection>`, not `db:reconnection`; input parameters replace values in the `WHERE` clause only, so `LIMIT :limit` became the `maxRows` attribute; generated keys need `autoGenerateKeys="true"` and an insert outputs a Statement Result with `affectedRows` and `generatedKeys`, not `payload[0].GENERATED_KEY`; a dynamic query is a `#["...$(...)..."]` expression, so the optional-filter snippet was wrapped; stored procedures use `db:input-parameters`, `db:output-parameters` and `db:in-out-parameters`, not `db:in-param`/`db:out-param`; a failed bulk operation throws one error and leaves the stop-or-continue choice to the driver; the `DB:*` error types and what `select` does not throw were added), 9.3 policies (no `Retry-After` in the Rate Limiting SLA docs; `X-Ratelimit-*` headers are off unless exposed; JWT default claim checks are exp, nbf and aud), 7.5 Anypoint MQ (`acknowledgementMode`, `anypoint-mq:user-properties`, `outputMimeType`, the acknowledgement timeout, and the quiz on which mode loses messages; checked against the Anypoint MQ Connector reference), 10.3 MUnit mocking and error testing (checked against the MUnit Test Structure, Mock When, Spy Event Processor and Test and Mock Errors in MUnit pages: the error example set `expectedException` to a Java class beside `expectedErrorType`, but the docs compare `expectedException` with the root cause of what was thrown, exactly, so the example now uses `expectedErrorType` alone, and `expectedErrorDescription` (equals or contains) and `expectedException` are explained; a type the application does not have means the test does not run; a flow that propagates the error skips the `munit:validation` section, so what a handler did is checked with a `try` scope; the spy example said "run the real processor, then assert what went in" over a `before-call` on `set-payload`, and is now the documented `http:request` spy with `before-call` and `after-call`, with the warning that a spy cannot change the event; `then-return` can return a payload, variables, attributes or an error; a stray space in an `assert-that` `is` attribute was removed; the docs write core processors both as `mule:flow-ref` and as `flow-ref`, so the lesson no longer spies on a core processor), 5.5 First Successful and 5.6 Round Robin (checked against the First Successful Router and Round Robin Router pages: the router runs the next route after any error and stops at the first success, and when no route succeeds the page says only that it throws an error, so "the last error propagates" was dropped; because any error counts and `http:request` raises one for a 404, a legitimate "not found" from the primary also reaches the fallback, which the lesson now says; Round Robin runs exactly one route per execution, keeps track of the previous route, never picks the same route twice in a row, passes the route's changes to the next processor and can throw `MULE:ROUTING`; "prefer load-balanced HTTP Request connector targets", "rarely used in production" and "does not react to failure" are not in the docs and were removed or reworded), Mule Lab behaviour (not lessons): a missing file raises `FILE:ILLEGAL_PATH`, and `os:store` of null / `os:remove` of a missing key raise `OS:NULL_VALUE` / `OS:KEY_NOT_FOUND`, per the File and Object Store connector docs; 5.4 scatter-gather (variables a route sets are merged back, as one value or a list; `MULE:COMPOSITE_ROUTING` is a child of `MULE:ROUTING`; the result is keyed 0, 1, ... rather than called an array; checked against the MuleSoft Scatter-Gather and Mule Errors pages), 3.2 (`flow-ref` variable propagation, checked against the MuleSoft docs), 8.6 and 10.10 (references to a capstone that does not exist), and two unfinished sentences in 10.3. Module 8 (8.2, 8.5, 8.9, 8.10 and two tests) was corrected against MuleSoft's docs: error handlers are tried in the order written and the first match runs (so `ANY` goes last, and specific types go first); there is no `HTTP:ANY` type, and the real chain is `HTTP:UNAUTHORIZED` → `MULE:CLIENT_SECURITY` → `MULE:SECURITY` → `ANY`; custom error types take their own namespace, have no parent and no `mule-artifact.json` setting, and are grouped by listing them in a handler's `type` or with `when`; `error-mapping` turns a connector error into a custom one.

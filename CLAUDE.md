# CLAUDE.md

Guidance for working in this repo (`VivekG421302/java-arcrade`): a React 18 + Vite + TypeScript + Tailwind learning app, hosted statically on Vercel.

## Working style

- Prefer surgical fixes over broad rewrites. Deliver complete, working code, and type-check before calling anything done.
- Zero server cost: everything must run client-side in the browser. Persistence is `localStorage` / IndexedDB (Supabase is optional and only used by the existing courses).
- Match existing conventions: Tailwind slate/sky palette, `dark:` variants with `bg-[#0f1115]` family surfaces, lucide icons, 44px minimum touch targets, `data-tip` tooltips, visible focus, no all-caps eyebrow labels.
- Never commit secrets. Do not paste or store access tokens in files or memory.
- **Push verified work to `main`** after each increment (the owner asked for this habit). Before pushing: `git fetch` and rebase onto `origin/main` (the owner also pushes content commits), then `npm run build`, `npm run verify:devops`, and for the MuleSoft course also `verify:dw`, `verify:mule` and `verify:diagrams` must pass. Never force-push. Pass any token inline for the one command; never write it into `.git/config` or a file.
- **Any `lazy()` element rendered outside `<Layout>` needs its own `<Suspense>`** (Layout holds the app's only boundary). The DevOps module does this in `src/courses/devops/Entry.tsx`; without it the first client-side navigation shows a blank page until reload.
- When scripting edits (python `str.replace`), **assert the old text is present**: a non-matching replace fails silently and the bug only shows up later.

## Commands

```bash
npm run dev             # content build + vite
npm run build           # content build + tsc --noEmit + vite build (must pass)
npm run verify:devops   # headless end-to-end run of the DevOps module (see below)
npm run verify:dw       # DataWeave interpreter cases + every MuleSoft exercise (solution passes, starter does not)
npm run verify:mule     # Mule Lab runtime scenarios + every lab (solution passes all steps, starter does not)
npm run verify:diagrams # every ```diagram / ```sequence block in every roadmap (JSON, ids, overlaps)
```

## Repo orientation

- `CourseId` (`java | rust | postgres | mulesoft`) is a closed union wired into `content.json` (generated from `content/*.md` by `scripts/build-content.mjs`), Supabase progress offsets and many `Record<CourseId, …>` maps. **Do not add new ids to it** for modules that do not come from that markdown pipeline.
- `src/App.tsx`: routes. Course pages live under `<Layout />`; the DevOps module is a sibling `devops/*` route.
- `src/components/Workspace.tsx` + `hooks/useIde.tsx`: optional code IDE panel (editor + run output; PGlite for SQL). The IDE is forced closed on `/devops`.
- `src/lib/sqlRunner.ts`: `runSql(source)` runs a script in the in-browser PostgreSQL (PGlite worker, ~15 MB first load, resets per run). Reuse it; do not add a second SQL engine.
- Scripts that share TS code with Node use bundling (`scripts/verify-devops.mjs` uses esbuild, already a Vite dependency) or `node --experimental-strip-types`.

## DevOps Mastery module (`src/courses/devops/`)

Course: "Full-Stack Deployment & DevOps Mastery: Spring Boot + PostgreSQL/MySQL". Source of truth is `fullstack-devops-mastery-spec.md` (8 stages, each with Imagine card, diagrams, labs, chaos labs, pain-point table, unlock gate). Routes: `/devops` (hub), `/devops/stage/:n`. Entry points: the course switcher and a link on the Landing page.

### Layout

```
types.ts            Spec section 4.1 interfaces (+ UnlockGate, GateCheck, QuizSpec extensions)
data/stage1.ts      Stage content as typed data + the two virtual filesystems (laptop, VPS)
data/catalog.ts     The 8-stage ladder shown in the hub (`live: true` once a stage has content)
data/validate.ts    Build-time checks (table row widths, rule patterns); runs on import
engine/             Framework-free simulator (no React)
  fs.ts             flat-map POSIX-ish filesystem, permissions, globbing
  world.ts          World = fs + process table + hidden state; syncWorld() derives SimulatedServerState
  parse.ts          bash-subset parser (quotes, && || ; | &, > >> 2>&1, ~ and $VAR)
  shell.ts          executor, prompts, REPLs, Ctrl+C, Tab completion
  stage3cmds.ts     rsync, du, gzip, pg_dump, crontab, logrotate (Stage 3)
  docker.ts         Docker model: images, build, containers, volumes, networks (Stage 4)
  dockercmds.ts     the docker command
  stage4world.ts    enterStage4 and the Docker incident builders
  cloud.ts          Stage 6 cloud model: VPC, subnets, SGs, instances, ALB, RDS, S3; reachability
  awscmds.ts        the aws command (and the tools inside an instance)
  ci.ts             Stage 7: git history, pipeline runs, secrets, registry
  workflow.ts       the GitHub-Actions-style pipeline runner
  gitcmds.ts        git and gh
  stage7world.ts    enterStage7, Stage 7 file texts, the CI incident builders
  cifacts.ts        derived facts for the CI lab rules
  stage6world.ts    enterStage6, the finished city builder, the cloud incident builders
  yaml.ts           YAML subset parser/dumper
  compose.ts        docker-compose loader, validator, config renderer, up/down
  composecmds.ts    docker compose command
  stage5world.ts    compose file text, broken variants, enterStage5 and the compose incident builders
  composefacts.ts   terminal-less compose context and the Stage 5 derived facts
  cron.ts           crontab parser and scheduler
  pgdump.ts         pg_dump text, restore, orders table presence
  stage3world.ts    enterStage3: releases layout world
  script.ts         bash-subset script runner (if/for/functions, set -euo pipefail, $(cmd)) and the [[ ]] / [ ] / test builtin
  corecmds.ts / netcmds.ts / svccmds.ts / app.ts   commands (core, ssh/scp/curl/ss, apt/java/mvn/psql/nano) and the app + HTTP model
  stage2cmds.ts     systemctl (all verbs), journalctl, nginx, ufw, certbot, reboot
  systemd.ts        unit parsing, EnvironmentFile, Restart= loops, journal, enable/disable, reboot; registers the syncWorld hooks
  nginx.ts          config parser with nginx-style [emerg] errors, test/reload/restart, Host/port routing, 502, certbot's edits
  stage2world.ts    Stage 2 starting world (enterStage2) and fullyHardened() baseline for chaos labs; canonical unit/env/site files
  rules.ts          TerminalCommandRule evaluator
  tracker.ts        step validation, attempts/hints, chaos phases, gate, quiz
  session.ts        Simulator: world + terminal tabs + localStorage persistence + events
  chaos.ts          injection scripts (named by ChaosIncident.injectionScript)
  badges.ts         topology health badges, derived ONLY from world state
  sftpGui.ts        FileZilla pane actions on the same filesystems
  verify.ts         headless walkthrough used by `npm run verify:devops`
runtime.ts          STAGES registry, one Simulator + Tracker per stage, React hooks (useSim/useTracker/useStageDef via StageCtx); wires psql to runSql
components/ pages/  UI (DevOpsChrome = navbar + stage drawer, PracticalZone = FileZilla/Terminal/View/Hint as tabs or a 4-up grid, TerminalPane, FileZillaPane, TopologyMap, StepBar, LabPanel, ChaosPanel, GatePanel, …)
routes.tsx          lazy-loaded at /devops/*
```

Docs: `docs/devops/fullstack-devops-mastery-spec.md` is the curriculum source of truth (copy of the owner's spec); `docs/devops/HANDOFF.md` is the session-handoff file (state, next steps, lessons, test recipes).

### Rules for this module

1. **State machine first.** Every command's output and every badge comes from `World` (files, processes, config), never from hard-coded text. A failure must happen because the world is in that state, and print the real tool's error.
2. **Validation is data.** Steps use `TerminalCommandRule` (`exact | regex | file-exists | process-running | port-listening | state-equals | output-contains-all | sequence`). `state-equals` paths resolve against `{...state, x: world.x}`. `expected: 'any-exit'` lets a regex rule pass on a non-zero exit (e.g. `grep` finding nothing). `onFailMessage` is only shown for near-misses that exited successfully, so write it only where it is always true.
3. **Imagine first.** Each stage opens with the `ImagineAnalogyBlock`; technical sections stay locked until it is read.
4. **Progressive unlock.** `UnlockGate` = all labs + required chaos labs + quiz + stage checks. Stage N+1 opens only when Stage N's gate is complete.
5. **Keep it deterministic.** Simulated time starts at 2026-11-24 09:00 UTC; app PIDs follow 2142, 2317, 2488… so the curriculum text matches what learners see.
6. **Shared world across tabs.** Closing a terminal tab or typing `exit` in an SSH session SIGHUPs processes started without `nohup`/`setsid`. This is the Chaos 1.1 lesson; do not "fix" it.
7. **Add every new lab/chaos step to `engine/verify.ts`'s walkthrough** (it plays the commands straight from the data files, so most new steps are covered automatically). Run `npm run verify:devops` and `npm run build` before committing.

### Adding a stage

1. Add `data/stageN.ts` exporting a `CourseStage` (call `validateStage`) and a `PlaygroundSpec` (topology nodes, optional `rescueConsole`).
2. Add an `enterStageN(world)` starting point in `engine/` and a `fullyDone(world)` baseline if chaos labs need one. Extend `World`/`Extras` and commands only as the stage needs, and derive new `SimulatedServerState` fields plus rule-facing facts (`x.d.*`) in `syncWorld`/the derive hook.
3. Add chaos injections to `engine/chaos.ts` (names match `injectionScript`); extend `badges.ts` and `TopologyMap` edge states.
4. Register the stage in `runtime.ts` `STAGES` (own storage key, `init: enterStageN`) and flip `live: true` in `data/catalog.ts`.
5. Extend `engine/verify.ts` with a walkthrough that plays the stage's own commands.
6. Tools that unlock later are gated by `LOCKED` in `shell.ts` and `apt` (compared with `world.state.stage`), so earlier worlds keep failing like a missing program.

### Status

- **Phase 1 (done):** Stage 1, Manual VPS (PuTTY and FileZilla era): 6 labs, 4 chaos labs, quiz, gate, PostgreSQL track.
- **Decisions to remember:**
  - Build output is `shop-app-1.0.0.jar`; uploads are renamed to `app.jar` (FileZilla rename or `scp … :/opt/myapp/app.jar`), so later commands stay literal.
  - `systemctl` works for PostgreSQL only in Stage 1; other units answer "could not be found".
  - Chaos 1.1 is the only required chaos lab for the Stage 1 gate; 1.2 to 1.4 are recommended.
  - `cd x && cmd &` keeps the `cd` in the current shell (deliberate simplification, differs from real bash).
  - The MySQL track is not implemented; `apt install mysql-*` explains that it is coming.
  - Progress and simulator state live in `localStorage` (`devops:v1:*`) only.
- **Phase 2 (done):** Stage 2, systemd + Nginx hardening (receptionist and generator): 3 labs, 3 chaos labs (502 wrong upstream, UFW lockout with a rescue console, restart loop from a missing EnvironmentFile), quiz, gate. Stage 2 is locked until Stage 1's gate is complete; each stage has its own simulator (`devops:v1:sim:stage-2`) and progress.
- **Stage 2 decisions to remember:**
  - The Stage 2 world starts after Stage 1: database and jar exist, nothing runs, and the new build reads secrets from `${DB_URL}`, `${DB_USER}`, `${DB_PASSWORD}` (fills Stage 1's pain P1.4).
  - nginx install enables the placeholder `default` site, as real Ubuntu does; Lab 2.2 removes it because an IP visitor matches no `server_name` and the default wins.
  - `restart nginx` with a broken config leaves nginx down; `reload` keeps the old config. `kill` (SIGTERM, exit 143) is a clean stop under `SuccessExitStatus=143`; `kill -9` is a crash that systemd restarts.
  - certbot is non-interactive: no HTTPS redirect unless `--redirect`; `shop.example.com` is the only domain that "resolves" (to 203.0.113.10). Certbot fails with a firewall timeout if UFW blocks port 80.
  - `reboot` kills every SSH session, restarts enabled units, and SSH is refused for about 18 simulated seconds (`sleep 20` passes the time).
  - The rescue console tab is a remote shell that does not use the network, so UFW cannot block it.
  - The simplified nano accepts pasted text; steps that need a file show a `snippet` with a Copy button.
- **Phase 3a (done, engine only):** symlink-aware paths (`fs.ts` `realpath`/`linkAbs`/`isDangling`; `c.abs` follows links in the middle of a path), `ln -sfn`, `readlink`, `mv -T`, `ls`/`cd` through links, `engine/script.ts` (script runner + `[[ ]]`/`[`/`test`), `$?` per command. `bash`/`sh` unlock in Stage 3 (`LOCKED`). Stage 3 content is not started and the stage is still `live: false`.
- **Phase 3b (done, engine/world only):** `stage3cmds.ts` (`rsync`, `du`), `stage3world.ts` (`enterStage3`: releases layout, `current -> releases/v1`, unit runs from `current`), systemd jar-existence check (Chaos 3.2), symlink-aware `readConfig`/`java -jar`.
- **Phase 3c (done, engine/world only):** `cron.ts` (crontab parser + minute-by-minute scheduler, runs after each typed line and inside `sleep`), `crontab -e/-l/-r`, `logrotate`, `gzip/gunzip/zcat`, `pg_dump`, `pgdump.ts` (dump text, restore, orders table per database), `psql` reads pipes/`-f`/`~/.pgpass`, `date +FMT`, `find -mtime -delete`, `ls -t -S -r`; `df` derived from file sizes in Stage 3 worlds (`w.x.diskBase`); chaos injections `diskFull`, `demolishedTrack`, `droppedOrders`. Decision: the spec's 38 GB app.log does not fit the 19 GB disk, so Chaos 3.1 uses 15.9 GB.
- **Phase 3d (done, Stage 3 is live):** `data/stage3.ts` (labs 3.1 to 3.4, chaos 3.1 to 3.3, quiz, gate), registered in `runtime.ts` and `catalog.ts`; derived rule facts `x.d.deployScript`, `rollbackScript`, `logrotateConf`, `logrotateHardened`, `backupScript`, `cronInstalled`, `backupCount`, `currentTarget`, `currentBroken`, `diskUnder70`, plus `state.releases`; incidents reset the shop first (`freshStage3`). No UI code changed. Verifier: 355 checks incl. a Stage 3 `Tracker` walkthrough.
- **Phase 4a (done, engine only):** `docker.ts` (image/container/volume/network model, Dockerfile build with layer cache, OOM exit 137, localhost trap, named volumes), `dockercmds.ts` (`docker` CLI), hooks `listeners`/`http` in `world.ts`; no content or UI yet. Verifier: 397 checks.
- **Phase 4b (done):** `stage4world.ts` (`enterStage4`, incident builders `oomKilled()`, `lostCrates()`, `localhostTrap()`), Stage 4 derived facts (`x.d.dockerfile`, `imageShop`, `appContainer`, `dbHasVolume`, `appOom`, `appDbHost`, ...). Verifier: 416 checks.
- **Phase 4c (done, Stage 4 is live):** `data/stage4.ts` (labs 4.1 and 4.2, chaos 4.1 to 4.3, quiz, gate), registered in `runtime.ts` and `catalog.ts`; `deriveBadges` is Docker-aware from Stage 4 (`dockerBadges`); no component code changed. Verifier: 481 checks incl. a Stage 4 `Tracker` walkthrough.
- **Phase 5a (done, engine only):** `yaml.ts`, `compose.ts`, `composecmds.ts` (`docker compose` config/up/down/ps/logs/exec/...), health-gated start-up, compose-aware `docker.ts` (aliases, health, readiness, nginx proxy, restart policies); `stage5world.ts` holds the compose file and the three broken variants. Verifier: 523 checks.
- **Phase 5b (done):** `enterStage5`, incidents `bootRace()`, `brokenAlias()`, `placeholder()`, compose derived facts (`x.d.composeFile`, `composeHealthGate`, `composeBackend`, `composeLiteralPw`, `envFile`, `envPrivate`, `svc_*`, `svcAllUp`, ...), compose-aware badges. Verifier: 548 checks.
- **Phase 5c (done, Stage 5 is live):** `data/stage5.ts`, registered in `runtime.ts` and `catalog.ts`; map edges follow containers (`dockerEdgeState`); `grep -A/-B/-C`. Verifier: 609 checks. `config.ts` `devopsAccess.unlockAll` is TRUE for testing: set it to false before real learners.
- **Phase 6a (done, engine only):** `cloud.ts` (VPC / subnet / route / SG / instance / ALB / RDS / S3 model, CIDR math, reachability = timeout vs refused, target health), `awscmds.ts` (`aws ec2|elbv2|rds|s3|s3api|ssm|sts` with real output shapes, `--query`, `--output text`); shell variables and `$(...)` at the prompt (`Shell.vars`). Verifier: 657 checks.
- **Phase 6b (done):** `stage6world.ts` (`enterStage6`, `buildCity`, incidents `sgBlocked()`, `poolExhausted()`, `azFailure()`), in-instance shop tools (`shop-update`, `loadtest`, `journalctl`, Hikari metrics via `curl`), `s3 presign` / `head-object`, cloud badges and edges (`cloudBadges`, `cloudEdgeState`), Stage 6 derived facts. Verifier: 703 checks.
- **Phase 6c (done, Stage 6 is live):** `data/stage6.ts` (labs 6.1 to 6.3, chaos 6.1 to 6.3, quiz, gate), `cloudVars` preloads ids into the terminal on incidents. Verifier: 806 checks.
- **Phase 7a (done, engine only):** `ci.ts` (git history, runs, secrets, registry, `bugsOf`), `workflow.ts` (the pipeline runner with needs / skip / secrets masking / smoke test + rollback), `gitcmds.ts` (`git` and `gh`), registry images and `pull_policy` in `docker.ts` / `compose.ts`, block scalars in `yaml.ts`. Verifier: 843 checks.
- **Phase 7b (done):** `stage7world.ts` (`enterStage7`, incidents `missingSecrets()`, `staleLatest()`, `brokenRelease()`), `cifacts.ts`, CI badges and edges. Verifier: 875 checks.
- **Next:** Phase 7c (content `data/stage7.ts`, playground, catalog `live: true`, Tracker walkthrough). See HANDOFF section 4.

## MuleSoft course (`content/mulesoft/`, `src/courses/mulesoft/`)

Course: "MuleSoft Anypoint Platform & Mule 4 Mastery" (11 modules, 104 sections). It is `CourseId` `mulesoft` (progress offset 501+, localStorage suffix `:mulemod`). The hands-on **Mule Lab** at `/lab` is a sibling route (like `/devops`), not a CourseId.

### What exists (status)

| Part | Where | State |
| --- | --- | --- |
| Lessons | `content/mulesoft/roadmap.md` (`# PART 1`, `## Module N`, `### N.M title`) | 90 Imagine stories, 74 flow diagrams + 16 sequences, "Common mistakes" tables, 4 "Which Mule version?" tables (2.2, 3.7, 6.2, 11.5) |
| Module tests | `MULESOFT_TESTS` in `src/lib/tests.ts` | 5 per module (4 MCQ + 1 fill-in), 80% gate |
| DataWeave IDE | `src/lib/dataweave.ts` (interpreter), `src/lib/dwRunner.ts`, Workspace `lang: 'dataweave'` | runs in the browser, no server; 16 graded exercises in `content/exercises/mulesoft/*.txt` |
| Projects | `content/mulesoft/projects.md` | 8 build briefs (Hello Mule ... Order-to-Cash capstone) |
| **Mule Lab** | `src/courses/mulesoft/` | simulated Mule runtime, 20 labs, terminal, FileZilla-style transfer pane, trace, flow canvas, Queues / API Manager / Database tabs |
| Empty parts | question bank, anti-patterns, scenarios | not written (the sidebar hides empty parts) |

Verifiers (all must pass before every push): `npm run build`, `npm run verify:devops` (other module, never break it), `npm run verify:dw` (88 checks), `npm run verify:mule` (372 checks, 20 labs), `npm run verify:diagrams` (every diagram/sequence in every roadmap).

### Layout of the Mule Lab

```
src/courses/mulesoft/
  Entry.tsx            lazy wrapper with its own Suspense + error boundary (route `lab` in App.tsx)
  labs.ts              the labs: starter files, solution files, steps with automated checks, guide text. Also makeProject/makeServer.
  engine/              PURE TypeScript, no DOM, no dependencies; bundled by esbuild for the Node verifier
    xml.ts             XML parser with line numbers (XNode)
    vfs.ts             in-memory filesystem (laptop and server), mtimes
    systems.ts         mock backends (customers :8082, orders :8083, inventory :8084, payments :8085): up / slow / failNext
    runtime.ts         compileApp (parse, ${props}, validate -> Problem[]) and Runtime (deploy, request, poll, exec, error handling, trace)
    db.ts              in-memory SQL engine (Database: tables, :name parameters, statement log, clone/snapshot, up flag, DbError types)
    raml.ts            RAML 1.0 subset reader for APIkit-lite (pure; reports what it does not read)
    cloudhub.ts        CloudHub 2.0 / Runtime Manager model + anypoint-cli-v4 interpreter (pure; `Lab.cloud` seeds it, `Lab.solveCli` solves a CLI lab; the Runtime holds it as `rt.cloud`)
    apim.ts            API Manager model (APIs, tiers, client apps, contracts, policies)
    shell.ts           terminal commands (ls, cat, nano, curl, mvn, deploy, logs, systems, poll ...)
    index.ts           re-exports (the verifier imports this)
  lab/                 UI: LabPage (layout), Editor, FlowCanvas, Trace, Panels (Guide, Request, Logs, Systems), Queues, ApiManager, Database, Terminal, Transfer, session.ts, presets.ts
src/lib/dataweave.ts   interpreter used by BOTH the IDE and the runtime (`runDataWeave(script, bindings)`)
scripts/verify-mulelab.mjs  verify-dataweave.mjs  check-diagrams.mjs
```

### Decisions to remember

- Ports: the Mule app listens on `8081`; mock systems are `8082`-`8085`. A system answers only the status codes in `STATUS` (runtime.ts) with a known `HTTP:*` type.
- **Error handling follows MuleSoft's docs** (verified): handlers are tried in the order written and the first match runs (`ANY` goes last); `type="A, B"` lists; `when` can read `error`; a custom type needs its own namespace and has **no parent**; `raise-error` with a connector namespace (`HTTP`, `DB`, `FILE`, ...) is a compile problem. Parent chains modelled: `HTTP:UNAUTHORIZED|FORBIDDEN -> MULE:CLIENT_SECURITY -> MULE:SECURITY -> ANY`, `HTTP:CONNECTIVITY -> MULE:CONNECTIVITY -> ANY`; everything else sits directly under `ANY`.
- After `http:request`, `attributes` are the **response** attributes (lab 4 depends on this). A CSV payload is parsed for DataWeave as an array of objects with string values. `file:listener` runs once per `path@mtime`; `moveToDirectory` happens only if the flow succeeds.
- `until-successful maxRetries=N` means N retries after the first attempt (N+1 attempts); delays only add simulated milliseconds. All durations (`ms`) are simulated.
- Labs run their checks on a **fresh Runtime and a fresh server** with a clone of the learner's project (`runChecks` in `lab/session.ts`), so the learner's session is untouched. Checks run in order on one runtime: each check that touches a system must set the **full** state it needs (up, slow, failNext).
- Session state is in `localStorage`: `mulelab:v1:<labId>` (files, server, checks, open tabs) and `mulelab:last`. Changing the session shape must tolerate old saved data.
- Honest limits are shown to the learner in the Guide ("How faithful is this simulator?"). Keep that text and `SUPPORTED` in `runtime.ts` in sync with reality.

### Rules for this course (apply to every task below)

**Process**

1. Baseline first: `git pull --rebase origin main`, `npm ci`, then build and all verifiers must pass before you change anything.
2. One problem per commit, push after each verified increment. Before pushing: `git fetch`, rebase on `origin/main` (the owner pushes DevOps commits too), re-run the gate, never force. Pass the token inline for the push command only; never write it to `.git/config`, files or memory. Ask the owner for a fresh token and remind them to revoke the old one.
3. Surgical edits. When scripting edits with python, **assert the old text exists**. Do not touch other courses, `CourseId`, or Supabase.
4. Shell pitfalls (cost real time before): `cut -c` and `head -c` split UTF-8 (use python to slice); background servers die when a bash call returns (start `vite preview` and run the browser test in the **same** call); never `pkill -f "vite preview"` (it matches your own shell); run esbuild scripts from the repo root; piping to `head` can break a pipe.

**Accuracy (the most important rule)**

5. **Docs first.** Before implementing or teaching any Mule behaviour, search MuleSoft's own documentation (docs.mulesoft.com) and follow it. Never state a Mule fact from memory. If the docs and this course disagree, the docs win: fix the course, add the correction to the README "Source corrections" list, and tell the owner with evidence. (Module 8 was found wrong this way: handler order, `HTTP:ANY`, custom error parents.)
6. If something cannot be verified, either leave it out or label it in the UI as a simplification. Never invent connector attributes, error type names, plugin versions or numbers.
7. The date matters: Mule 4.6 LTS is in extended support (standard support ended August 2026); 4.9 LTS is Java 17 only. New examples should target a current LTS, with the version stated.

**Engine (`engine/`)**

8. State machine first: every output (response, trace, log, error) must come from engine state. A failure happens because the state says so, with the documented error type and message.
9. Pure TypeScript, no DOM, no dependencies, no real waiting (`ms` is simulated), deterministic except generated ids. Anything unsupported fails loudly with a message that names what is supported; it never silently does nothing.
10. **Adding a component checklist:** docs lookup; add the name to `SUPPORTED` (and `KNOWN`/`CONTAINER_ONLY` for helper elements); required-attribute and config-ref validation in `compileApp` `walk()`; the `run()` case; `THREAD`; `label()` here and `describe()`/`SHOWN`/`CONTAINERS`/`COLOR` in `lab/FlowCanvas.tsx`; scenario checks in `scripts/verify-mulelab.mjs` (success, each failure type, edge cases); a lab or an extra step; the "How faithful" text; README.
11. **Adding a mock system:** `systems.ts` `defaultSystems()`; only use statuses that exist in `STATUS`; add its id to the terminal `help`; give it a Systems-panel entry (automatic); reset it in checks.
12. A new engine feature that reads DataWeave must go through `runDataWeave(script, bindings)`; extend `src/lib/dataweave.ts` (and `scripts/verify-dataweave.mjs`) instead of writing a second expression evaluator.

**Labs (`labs.ts`)**

13. A lab teaches **one** idea. Fields: `goal` (measurable), `learn` (what they will see), `hints` (escalating, last one nearly gives it away), `trace` tip, `steps` with `check`. The verifier requires: the solution deploys and passes **every** step; the starter fails at least one step.
14. Checks assert **outcomes** (status, body, calls received by a system, files moved), never XML text. Failure messages say what was expected and what happened.
15. Prefer labs that make a real Mule behaviour visible through the trace, and labs where the *obvious* solution is wrong (like handler order).
16. A lab that needs a server directory declares `serverDirs`/`server`; sample files for the learner go in `makeProject` (`/home/dev/samples`).

**UI (`lab/`, and any new screen)**

17. Follow the repo UI rules in "Working style": Tailwind slate/sky, `dark:` variants, lucide icons, **44px minimum touch targets**, visible focus, **no all-caps eyebrow labels**, text sizes only from the scale that has rules in `index.css`. Use the `ide-code` class around highlighted code so light/dark token colours work.
18. Accessibility: every control has a name (`aria-label` or visible text), results and logs are `role="log"`/`aria-live`, state is never colour-only, everything works with the keyboard. Respect the Display settings (text size to 200%, reading mode): check the lab at 150% text.
19. Desktop must not break and mobile must be functional: the lab is a 3-column grid at `lg`, and one panel at a time with a scrolling tab bar below it. Test both widths in a real browser (see below).
20. New panels are plain React reading the mutable `Session`/`Runtime`; call `bump()` after any mutation. Keep each panel in its own file under `lab/`.

**Content (`content/mulesoft/`)**

21. Lesson rules are in `content/authoring-rules.md` (Imagine per concept, a diagram or sequence per concept, tables, backticks on first use). Additional MuleSoft rules: keep section ids and counts stable (104 sections, `### N.M` titles); never edit or lose an original code block (compare code blocks before/after); put new text next to the concept it explains; verify every diagram with `npm run verify:diagrams` (JSON valid, ids unique, no two nodes in one grid cell, no `>` or `|` in labels, never two diagram blocks without prose between).
22. Insert content with a fence-aware script (never "after the first blank line": a code block may contain one). The `before/after` snapshot comparison of fenced blocks caught a real bug once.
23. Exercises (`content/exercises/mulesoft/*.txt`, format as the PostgreSQL ones: `id module after title level`, then `@@ task`, `@@ hint`, `@@ expect`, `@@ starter`, `@@ solution`): generate `@@ expect` by running the solution through `runDataWeave` so it cannot drift; `npm run verify:dw` checks solution passes and starter does not. Exercises sit after section number `after` of module `module` (1-based position).
24. Tests/Q&A must agree with the lesson text after any correction (grep `src/lib/tests.ts` `MULESOFT_TESTS` and the module's self-check section).

**Testing and "done"**

25. Done means: `npm run build` + `verify:devops` + `verify:dw` + `verify:mule` + `verify:diagrams` pass **after rebasing**, you opened the feature in a real browser (Playwright, python) on desktop (1440x900) and phone (390x844), looked at screenshots, found no console errors and no sideways scroll, **found no clipped content on the phone** (`document.scrollWidth` is not enough: the lab layout hides overflow, so a panel can be wider than the screen and silently cut off; probe every panel at 390 wide, 100% and 150% text, for any visible element outside the viewport that is not inside its own scroll container, and give every grid item that holds a panel `min-w-0`), and updated README + this file. Do not claim the live Vercel site works unless you actually checked it.
26. Browser test recipe: build, start `npx vite preview --port 4173 --strictPort` in the same bash call as the python test. To reach Module pages unlocked, put completed rows into `localStorage['rows:guest:mulemod']` (`{"1":{"phase_id":1,"status":"completed","test_score":100,"attempts":1,"completed_at":"..."}, ...}`) and `ui:course` = `"mulesoft"`. Lab selectors: `get_by_label('Code editor').fill(...)`, buttons by name (`Deploy`, `Check my work`, `Send to ...`), `get_by_role('log', name='Terminal output')`, tabs `get_by_role('tab', name=...)` on desktop. IDE selectors: `#ide-run`, `#ide-editor`.
27. At the end report honestly: what works, what is simplified, every course error you corrected (with evidence), and what you could not verify.

### Known defects in what exists (fix these first)

- ~~UI conformance (Mule Lab)~~ fixed: no all-caps labels, every control is at least 44px, icon buttons have `data-tip`, checked at 100% and 150% text on desktop and phone.
- Verified and fixed: `until-successful` (`MULE:RETRY_EXHAUSTED`, message "'until-successful' retries exhausted", 1 try + `maxRetries` retries), the listener's default error response body (`error.description`, docs: error-handling), `error-mapping` semantics (errors from a component are mapped to a custom type; the attribute names `sourceType`/`targetType` were not visible in the text retrieved); Object Store (`OS:NULL_VALUE` and `failOnNullValue`, `os:remove` of a missing key raises `OS:KEY_NOT_FOUND`; names `failIfPresent`, `os:default-value`, `target`, `OS:KEY_ALREADY_EXISTS` confirmed) and the File connector (a missing file raises `FILE:ILLEGAL_PATH`; for `file:move`/`file:delete` this follows the connector's throws lists, not an explicit sentence); scatter-gather variable propagation (merged back; a list when several routes set one) and `MULE:COMPOSITE_ROUTING` under `MULE:ROUTING` (docs: scatter-gather-concept, mule-error-concept). Still labelled simplified: routes run sequentially, result shown as an array.
- **Unverified simulator behaviour** (verify each against MuleSoft docs and fix or label as simplified): `first-successful` rethrowing the last error (docs only say it throws an error; labelled as a simplification in the Guide); whether `HTTP:TIMEOUT` and the other HTTP types have parents (the `http:request` throws list is confirmed: BAD_REQUEST, CLIENT_SECURITY, CONNECTIVITY, FORBIDDEN, INTERNAL_SERVER_ERROR, METHOD_NOT_ALLOWED, NOT_ACCEPTABLE, NOT_FOUND, PARSING, RETRY_EXHAUSTED, SECURITY, SERVICE_UNAVAILABLE, TIMEOUT, ...; parents beyond the documented text chains appear only in the docs' hierarchy figure, which the text search could not read: open the figure before modelling more); unmapped status codes (we raise `MULE:UNKNOWN`); thread assignment (`ee:transform` -> cpuIntensive, `http:request`/file/os -> io); `configuration defaultErrorHandler-ref`. Also unverified: the status code of the listener's default error response (we use 500; the docs retrieved show only the body); the engine models `RETRY_EXHAUSTED` directly under `ANY` (the docs list it under `CONNECTIVITY` by indentation only; not modelled until the figure is read).
- **Course text still unaudited** (Module 8, 4.7 APIKit, 4.8 spec drift, 7.3 Database, 7.5 MQ and 10.7 CLI are done): the rest of Modules 1-7 and 9-11 contain Mule claims that were never checked against the docs. Suspicious so far: 2.2.5 says 1 vCore = 0.5 GB heap but 11.5 says about 1 GB; 3.7 `mule-artifact.json` keys and `minMuleVersion 4.6.0`/`app.runtime 4.6.0` (4.6 is in extended support); 4.3 RAML indentation under `application/json`; 5.5 `first-successful` semantics; 9.x Autodiscovery attribute names and policy behaviour; 10.3 MUnit attributes (`expectedException` vs `expectedErrorType`); ~~11.5 sizing and 11.8 deployment tactics~~ (audited; still unverified there: that CPU-light pool sizing is automatic per vCore, the Java 17 heap remark tied to Mule 4.6, whether a rolling update of a single replica keeps the app up, and the exact memory of 0.1 vCore because the docs pages disagree); ~~10.7 Anypoint CLI commands~~ (audited, see the README correction; still unverified: how the positional `deploy` arguments and the `--name`/`--artifactId`/`--deploymentTargetId`/`--runtimeVersion` flags on the same docs page fit together, whether `--environment` is accepted by every command, and whether the CLI has Anypoint MQ commands); 11.x Runtime Manager/CloudHub 2.0 sizing claims. Audit one module at a time: list the claims, search the docs, fix the text, the diagrams/Imagines that repeat it, the tests, and add a README correction line.

### NEXT TASK: Mule Lab Phase 2 (platform mocks) and the empty course parts

**Status for the next session:** 2.0 (UI conformance), 2.1 (Anypoint MQ), 2.2 (API Manager), 2.3 (Database connector) and 2.4 (Batch) are DONE and pushed. Next: the optional 2.5 if the owner wants it, then **2.6, the empty Parts 3 and 4** (read their task text below). The course-text audit of the other modules (one module per commit) is still open and can be done between steps. Read the finished 2.1 to 2.4 entries below for the pattern: docs first, engine in its own commit with `verify:mule` tests, then UI, then labs, check each lab at desktop and phone at 100% and 150% text in a real browser (open the new lab and panel themselves, upload files through the Transfer tab, look at the screenshots), correct every lesson claim the docs contradict (compare code blocks before and after), and update the Guide's "How faithful" list, this file and the README. **Push after every increment** (a whole session of unpushed commits was lost once). Commit hygiene that worked: stage hunks per problem, `git stash push --keep-index --include-untracked`, run the whole gate on exactly what is staged, commit, push, `git stash pop`.

Goal: make the remaining "how MuleSoft works" pieces hands-on, and finish the empty parts of the course. Work in this order; every sub-phase is its own commit(s) and ends with the full gate and a browser check on both widths.

**2.0 Fix the known defects above** (UI conformance first, small commits; then re-verify the simulator assumptions you are about to build on).

~~**2.1 Anypoint MQ.**~~ DONE. Engine `engine/mq.ts` (Broker: standard/FIFO queues, in flight + virtual clock, ack timeout default 2 min, DLQ after `maxDeliveries`) plus `anypoint-mq:subscriber` (IMMEDIATE/AUTO/MANUAL, default AUTO), `publish`, `ack`, `nack` in `runtime.ts`; `Runtime.pump()` delivers after every request, deploy and `advance()`. UI: Queues tab (`lab/Queues.tsx`, only for labs with `queues`), labs `reliable-intake`, `poison-message`, `idempotent-consumer` (each starter loses or duplicates a message; solutions never do). Verified in the docs: operation and parameter names, attributes (`ackToken`, `messageId`, `deliveryCount`, `properties`, `contentType`, `destination`, `headers`), the ack modes, `ANYPOINT-MQ:*` error names, at-least-once (standard) vs exactly-once (FIFO), message groups. NOT verified (official pages not retrievable): the console's label for the DLQ re-route setting (a blog calls it "Reroute After"; we say max deliveries), the exact error message texts, whether `publish` keeps the payload (we keep it and replace the attributes, inferred from its Void-style output), the XML child names `anypoint-mq:body` and `anypoint-mq:user-properties`, `ANYPOINT-MQ:ILLEGAL_BODY` (not modelled), and parents of the ANYPOINT-MQ error types. Lesson 7.5 and one quiz question were corrected against the reference (`acknowledgementMode`, `user-properties`, `outputMimeType`, acknowledgement timeout, IMMEDIATE is the mode that loses messages).

~~**2.2 API Manager policies and Exchange client apps.**~~ DONE. `engine/apim.ts` (Apim: API instances, SLA tiers, client apps, contracts, policies Client ID Enforcement / Rate Limiting SLA / IP Allowlist / JWT Validation, `enforce()`), `api-gateway:autodiscovery` in `runtime.ts` (pairs by apiId; a wrong apiId deploys fine, logs one ERROR line and applies no policy), policies run in front of the autodiscovery flow with a `api-manager:policies` trace step. The session owns the `Apim` (saved with the lab; the lab checks run on a clone); labs declare `apim` and `solveApim`. UI: API Manager tab (`lab/ApiManager.tsx`), Request panel helper for credentials, JWTs and x-forwarded-for. Labs (Module 9): `protect-api`, `wrong-api-id`, `rate-limit-tiers`; presets added for these and for the three MQ labs (they had none, so the Request tab defaulted to /hello). Verified in the docs: default headers `client_id`/`client_secret`, 401 for invalid or contract-less credentials, contract required; SLA policy 401/429, one limiter per contract, `X-Ratelimit-Remaining/Limit/Reset` off unless Expose Headers; IP Allowlist 403 "IP is rejected", default expression x-forwarded-for, address / subnet / prefix entries; JWT 400 without a token, 401 for signature, claims, parse, Bearer header by default, exp/nbf/aud; autodiscovery `apiId` + `flowRef` (flow must have an HTTP listener), the API must exist in API Manager. NOT verified: what a real runtime logs for an unknown apiId (our line is our wording; the lesson says only that the app starts and no policy applies), the `WWW-Authenticate` header of a 401, the exact rejection bodies, `ignoreBasePath`, policy order semantics, whether a contract without a tier is rejected by the SLA policy (we reject with 401). Lesson 9.3 corrected: `Retry-After` is not in the docs (the `X-Ratelimit-*` headers are), and the default JWT claim checks are exp, nbf and aud (not issuer).

~~**2.3 Database connector.**~~ DONE. `engine/db.ts` (SQL engine; `Database.log` holds `{sql, params, error?}`; `clone()`, `snapshot()`, `up`), `db:config` and `db:select/insert/update/delete/bulk-insert/bulk-update/bulk-delete` in `runtime.ts` (`dbOp`), `lab/Database.tsx` (tab: tables, statement log with bound values and failures, stop/start database, Reset data, SQL console that stays out of the log), optional `Lab.db` (starting tables), labs 16 `sql-injection` and 17 `idempotent-insert`, lesson 7.3 and the MUnit `db:insert` mock in 10.x corrected, README updated. The session owns the `Database` (saved with the lab); lab checks run on a fresh copy of `lab.db`, so a learner's own testing cannot change a check.
  - **Checked against the docs** (Database Connector 1.14/1.16: reference, Examples, Query a Database, Insert/Update/Delete, Execute Bulk Operations, Troubleshooting, and the Mule 4 migration page): namespace `xmlns:db="http://www.mulesoft.org/schema/mule/db"`; `<db:config><db:my-sql-connection host port user password database/></db:config>` (derby, mssql, oracle, generic and data-source connections also exist); `db:sql` + `db:input-parameters` with `:name` placeholders (a parameter may be left unused but not missing); select outputs an array of objects, insert and update a Statement Result `{affectedRows, generatedKeys}` (`generatedKeys` is empty unless `autoGenerateKeys="true"`); bulk operations take a list of maps in `db:bulk-input-parameters`, output an array of numbers, throw one error, and leave stop-or-continue to the driver; `target` variable; `maxRows`, `fetchSize`, `queryTimeout`, `queryTimeoutUnit` attributes; input parameters only replace values in `WHERE`, dynamic text uses `#["...$(...)..."]`; Mule 4 reconnection is the core `<reconnection><reconnect/></reconnection>` inside the connection; stored procedures use `db:input-parameters`, `db:output-parameters`, `db:in-out-parameters`; `db:execute-script` outputs an array of integers; errors `DB:BAD_SQL_SYNTAX`, `DB:QUERY_EXECUTION`, `DB:CONNECTIVITY`, `DB:CANNOT_REACH`, `DB:INVALID_CREDENTIALS`, `DB:INVALID_DATABASE`, `DB:CANNOT_LOAD_DRIVER`, `DB:RETRY_EXHAUSTED`; select does not list `DB:RETRY_EXHAUSTED`, the writes do. (The core error-concept page spells two of them `DB:BAD_SYNTAX` and `DB:QUERY_EXPRESSION`; the connector's own pages win.)
  - **Simplifications** (all in the Guide): one in-memory database whatever `db:*-connection` is configured; SELECT/INSERT/UPDATE/DELETE with WHERE, ORDER BY one column and LIMIT, no joins or DDL; one primary key and no auto-generated columns (`generatedKeys` is always `{}`); a bulk operation stops at its first failing row and keeps the rows before it; `DB:RETRY_EXHAUSTED`, `db:execute-script`, stored procedures, transactions and the other connection types' settings are not modelled; `maxRows` needs a whole number of at least 1.
  - **STILL UNVERIFIED**: that a duplicate key surfaces as `DB:QUERY_EXECUTION` (the docs call that type only "the query execution failed"); the output type of `db:delete` (the retrieved text does not label it; it is modelled like update); whether attributes are kept or replaced after a db operation (the simulator keeps them, and the labs avoid depending on it); the key names inside `generatedKeys`; the error type for a non-list bulk input, a missing parameter, and a `db:select` given a DELETE (the simulator names the mistake with `MULE:EXPRESSION` / `DB:QUERY_EXECUTION`); the order of `<reconnection>` and `<db:connection-properties>` inside the connection (lesson 7.3 puts `reconnection` first, as the docs' data-source example does); `if (...) 'x' else ''` inside `$()` in the lesson's optional filter (ordinary DataWeave, but no Database page shows it). The Database Connector's `db:listener` in lesson 11.x is not audited.
  - Browser-tested with Playwright (`/tmp`-style script, not committed): desktop 1440 and phone 390 at 100% and 150% text, both labs, 116 checks.

~~**2.4 Batch.**~~ DONE. `batchJob` / `batchInstance` in `runtime.ts` (the job queues its records and runs after the response through `Ctx.deferred`, like `async`), the `Batch::isFailedRecord()`, `isSuccessfulRecord()`, `failureErrorForStep()`, `getStepErrors()`, `getFirstError()` and `getLastError()` functions (added to the DataWeave bindings inside a step; the DataWeave lexer now reads `Module::function` as one identifier), `FlowCanvas.tsx` nodes, lab 18 `csv-batch` (the CSV importer upgraded; sample `samples/orders-with-errors.csv`; rejects file, counts from the report), lessons 5.10 and 8.7 and the project step corrected, README and Guide updated. Also fixed on the way: the Transfer tab was unusable on a phone at 150% text.
  - **Checked against the docs** (Batch Component Reference, Batch Job Phases, Batch Processing, Handling Errors During Batch Job, Batch Errors, the Mule 4 batch migration page): `batch:job` (`jobName`, `maxFailedRecords` default 0 and -1 for no limit, `blockSize` default 100, `target`, `jobInstanceId`) with exactly one `batch:process-records` holding at least one `batch:step`, optional `batch:on-complete`; `acceptPolicy` `NO_FAILURES` (default) / `ONLY_FAILURES` / `ALL`, checked before `acceptExpression`; `batch:aggregator` with `size` or `streaming`, never both, at most one per step; attributes are `null` inside batch components; `batchJobInstanceId` in every step and in on-complete; every record gets a copy of the flow's variables and changes do not return to the flow or on-complete; a payload that is not splittable fails the event with `MULE:EXPRESSION` "Expecting Array or Object but got String"; the on-complete report fields (`batchJobInstanceId`, `totalRecords`, `loadedRecords`, `processedRecords`, `successfulRecords`, `failedRecords`, `elapsedTimeInMillis`, the phase exception and error fields, `batchStepResults`); status `FAILED_PROCESS_RECORDS` when the limit is crossed; log wording ("Found error processing record on step...", "has reached the max allowed number of failed records...", "Instance status is FAILED_PROCESS_RECORDS", "Finished execution for instance ... Total Records processed: N. Successful records: S. Failed Records: F", the error summary table); a repeated `jobInstanceId` error text; the `Batch::` functions and the BatchError fields; Mule 3 `filter-expression`, `recordVars` and `batch:commit` became `acceptExpression`, `vars` and `batch:aggregator`.
  - **The three open questions, answered:** (1) the payload after `batch:job` is **not stated** (the docs only say the input payload is not available downstream without `target`; the simulator sets it to null, and no lab depends on it); (2) `batch:on-complete` **does run** after a job stopped by `maxFailedRecords` (the error-handling page says Mule skips directly to On Complete); (3) whether a failed record keeps the value it had before the failing processor is **not stated** (the simulator gives each step a copy, so a failed record keeps the value it had when it entered the step; the lab's failing processor is the first in its step, so real Mule agrees there).
  - **Simplifications** (all in the Guide): arrays only (an object is rejected with a message, the real job also takes other iterables and XML), one record at a time and one step after the other (the real engine works on blocks in parallel, so log order can differ), the trace shows only the first two records and aggregator chunks of each step, `blockSize`, `maxConcurrency`, `schedulingStrategy`, `batch:history`, `batch:expiration` and `targetValue` are accepted and have no effect, a failing aggregator fails every record of its array, `elapsedTimeInMillis` is a made-up count.
  - **STILL UNVERIFIED**: whether the limit is crossed or reached (the reference says "exceeds", the error-handling page's example of ten failures with a limit of ten says the job stops, the simulator stops when the count reaches the limit and treats 0 as 1; no lab depends on the edge); what `processedRecords` counts (the phases page sample shows `processedRecords=10` next to `loadedRecords=1000`; the simulator uses successful plus failed); the instance status name (`FAILED_PROCESS_RECORDS` in the reference, `FAILURE` on the error-handling page); what is in `batchStepResults` (the simulator leaves it empty); the error type of a repeated `jobInstanceId` (`MULE:BATCH` is assumed); what an empty input list or a failing `acceptExpression` does; `name` versus `jobName` (the reference table and the phases page say `name`, the migration page and the examples say `jobName`; the simulator accepts both); the `xmlns:batch` declaration (seen only in a third-party article); the shape of `errorType` inside a BatchError (the simulator uses the same object as `error.errorType`); that `file:write` `mode="APPEND"` and `"OVERWRITE"` are the exact values (from an earlier session's File connector audit, not re-read here).
  - Browser-tested (Playwright, not committed): the Transfer upload, the starter failing on the bad row, the canvas, logs, trace and 5/5 checks at 390 and 1440 wide, 100% and 150% text, 52 checks.

**2.5 APIKit-lite and Runtime Manager mock (owner asked for it, so it is in scope). STATUS: APIkit part done (engine, canvas, lab 19, lessons 4.7/4.8 audited); the Runtime Manager model, the `anypoint-cli-v4` terminal commands, lab 20 `cloudhub-cli` and the 11.5/11.8 audits are done; only an optional Runtime Manager tab is left, then 2.6.**
  - **Done and pushed:** lesson 10.7 audited (README correction; the `src/content.json` bundle is a tracked build output that every lesson commit must include: run the build and stage it). APIkit-lite engine: `engine/raml.ts` (RAML 1.0 subset reader, reports everything it does not read) and `apikit:config` / `apikit:flow-mappings` / `apikit:router` in `runtime.ts` (`apikitRoute`), scenarios in `verify-mulelab.mjs` section 7k (300 checks), Guide and README text.
  - **Also done and pushed:** the `apikit:router` node on the flow canvas, and lab 19 `apikit-contract` (project `orders-api`, RAML in `src/main/resources/api/orders.raml`; the starter has flows named for an older config, so every valid call is a 501, and no error handler, so every router error is a 500; the solution is the scaffold's handler for the six APIKIT types; 7 checks; presets in the Request tab). Browser-tested with Playwright (python, not committed) at 1440 and 390 wide, 100% and 150% text: starter and solution, all 7 presets read from the Logs, Check my work 0/7 then 7/7, canvas marks the router `failed` and the handler `ran` in words, no sideways scroll on any of the 9 panels at 390, no console errors. On a phone the Trace step list shows names only: the note (why the router rejected the request) is in the detail pane of the selected step, so the lab text says to select/tap the red step.
  - **Lab 20 `cloudhub-cli` ("Ship a new version with the Anypoint CLI", modules 10 and 11), done:** project `cloud-orders` (a health flow, `sandbox.properties`, `ci-credentials.txt`, an empty `logs/`), `Lab.cloud` seeds a Sandbox `orders-sync` 1.1.0 on `recreate` and a Production `orders-sync` 1.0.0 on 2 replicas, version 1.2.0 needs a new property `sync.batchSize`; the traps are the Production default, the inherited `recreate` strategy and `--property` wiping the rest; `Lab.solveCli` types the solution into the terminal (the verifier uses a Shell for it); 6 checks read the platform state (`rt.cloud`) and the project files. Browser-tested at 1440 and 390 wide, 100% and 150% text: manual flow (desktop 32/32, phone with a fresh-context solution test 48/48), no clipped content. Testing it on a phone found two older layout defects, fixed in their own commits: the terminal pane and the Code panel were wider than the screen at 150% text (grid items without `min-w-0`; see rule 25). The `describe` tables wrap raggedly at 390 wide; they stay readable and inside the screen, so the format was left alone.
  - **To do, in this order:** (1) a Runtime Manager tab only if it earns its place (the terminal already shows everything the model has); then 2.6.
  - **Checked against the docs** (APIkit 4: scaffolding reference, error handling reference, module reference, convert-existing workflow, creating a project): `apikit:config` attributes `name`, `api` (path under `src/main/resources/api`), `outboundHeadersMapName` (default `outboundHeaders`), `httpStatusVarName` (default `httpStatus`); the router validates payload, headers, query parameters and URI parameters but not security (policies do that, earlier); flow names `action:\resource[:content-type][:config-name]` (4.x writes the backslash); `apikit:flow-mappings` / `apikit:flow-mapping` (`resource`, `action`, `flow-ref`, optional `content-type`) override the naming; error types and statuses 400 BAD_REQUEST, 404 NOT_FOUND, 405 METHOD_NOT_ALLOWED, 406 NOT_ACCEPTABLE, 415 UNSUPPORTED_MEDIA_TYPE, 501 NOT_IMPLEMENTED with the short messages in the scaffolded handler; a missing flow for a resource gives "not implemented"; a missing required query parameter gives a 400 (APIkit tutorial); the scaffold's main flow uses listener path `/api/*`, `vars.httpStatus default 200|500` and `vars.outboundHeaders default {}`.
  - **Found while building lab 19:** the APIkit scaffold writes `<ee:set-variable variableName="httpStatus">400</ee:set-variable>` (a script with no header; checked in the APIkit error handling and scaffolding references), and the shared DataWeave interpreter (`src/lib/dataweave.ts`, also the DW course, which expects an error for a header without `---`) refused it. Fixed only in the Mule runtime (`eeScript` in `runtime.ts`): no `%dw` line and no `---` line means the default header is added. Unverified: the default output when no header is written. The docs also disagree with themselves on the 501 message (`Not implemented` in the error handling reference table, `Not Implemented` in the scaffold's example handler); lab 19's solution copies the scaffold (`Not Implemented`), while the router's own `error.description` stays `Not implemented`, which is unverified.
  - **CloudHub 2.0 / `anypoint-cli-v4` model (engine, terminal and lab 20 done).** Checked against the Anypoint CLI 4.x "CLI for Cloudhub 2.0", "Authentication" and "List of Commands" pages and the CloudHub 2.0 "Updating Apps" and "Deploying Apps to Private Spaces" pages: command names and arguments, flags and defaults (1 replica, 0.1 vCores, `rolling`), `--output table|json` on list and describe, no environment means Production, flags > environment variables > credentials file, `--replicas` above 0, `--clustered` needs two replicas, replica size at most 4 vCores, `--javaVersion` 8 or 17, `--releaseChannel` NONE/EDGE/LTS, `--property` and `--propertiesFile` replace ALL properties, `delete` has no confirmation, every deployment makes a configuration with a hash (last 10 kept), rollback after a failed update, a failed first deployment stays failed, statuses Running / Not running, rolling = zero downtime with two versions at once, recreate = terminate first.
  - **STILL UNVERIFIED (CloudHub CLI):** the output of every command (the docs show no sample, so tables and messages are ours); what `deploy` does when the name exists (we refuse) and when `--assetVersion` is missing (we use the latest); the meaning of `<specID>` (we use the configuration hash); whether a repeated `--property` accumulates; whether `list` is scoped by environment; how many replicas a rolling update replaces at once (we say one); which replica sizes exist besides the 4 vCore ceiling (the docs point at a CloudHub 2.0 Replicas page not read); whether `--environment` and the default flags are accepted by every command; whether the stray `<certificateName>` in the `modify` usage line is real (we refuse it); the exact `download:logs` / `download-logs` spelling (we accept both); the `conf` key list beyond `client_id`, `client_secret`, `organization`; that after End of Extended Support for 4.3 and 4.4 apps on CloudHub 2.0 are stopped (docs, Updating Apps; relevant to lessons that recommend a runtime version).
  - **Lesson 4.7/4.8 audit (done):** checked against the APIkit for REST scaffolding reference. Left alone because the page does not say: whether Studio can add flows for new resources to an already scaffolded project without touching existing ones (the old fix said "regenerate", which was dropped), what exactly a scaffolded POST flow returns (the example stubs set no `httpStatus`), and the flow-name form for a content type. No lesson text points at labs (labs attach to modules through `modules` in `labs.ts`), so none was added.
  - **STILL UNVERIFIED (APIkit):** how a URI parameter is written in a flow name (no retrieved page shows it, the docs' own example avoids URI parameters, so the model refuses them); the content-type form of a flow name in 4.x (the 3.x page uses `/`); the real `error.description` of each router error (we use the scaffold's short messages and put the cause in the log); the order of the checks; what happens with a body method and no Content-Type header (we do not check); whether the `required` default of a RAML 1.0 query parameter is read as true (we demand an explicit value); `NOT_ACCEPTABLE` conditions (never raised); the initial value of the status variable the router creates (we create only the headers map); whether a resource without methods is a 404 (we say so); whether a mapping to a resource the RAML lacks is an error; parents of the APIKIT types (we put them under `ANY`); `apikit:console` (not supported, so scaffolded XML with a console flow reports a problem).

**2.5 original text, kept for reference:** APIKit-lite (a RAML subset: resources, methods, required query parameters, status codes) for Module 4; Runtime Manager and `anypoint-cli-v4` mock (command strings from section 10.7, after verifying them) for Modules 10-11.

**2.6 The empty course parts** (append to `content/mulesoft/roadmap.md`; the build already reads them for MuleSoft, the sidebar shows them when non-empty):
- `# PART 3: CODE REVIEW ANTI-PATTERNS`: `## Detailed Anti-Pattern Analysis (1-10)` with `### N. Title`, `**Problematic Code:**` (fenced `xml` or `dataweave`), `**Code Review Explanation**:`, `**Remediated Code:**` (fenced); then `## ... Matrix (11-50)` as rows `| **N** | Domain | Pattern | Severity | Root cause | Fix |`. 10 + 40 like the other courses. Make each problematic snippet **runnable in the Mule Lab** and add a "Try it in the lab" note where a lab shows the failure.
- `# PART 4: PRODUCTION SCENARIOS`: `### Scenario N: Title`, `**Question**:`, `**Detailed Remediation & Triage**:` (numbered steps), 10 detailed + a matrix 11-30 `| **N** | Symptom / Alert | Root cause | Immediate remediation |`. Use real Mule symptoms (listener returns 500 with partial payload, `HTTP:TIMEOUT` storms, heap and GC on large payloads, duplicate orders after retry, DLQ filling, wrong `apiId`).
- The LeetCode-style Part 2 does not fit MuleSoft. Instead extend the DataWeave problem set only if the owner asks (it needs a parser change: today `(LC #n)` is required).
- Every claim in these parts follows rule 5 (docs first).

**Definition of done for the whole task:** all sub-phases pushed, the gate green, README and this section updated (status table, decisions, verifier counts, the unverified list shortened to what is still unverified), and a final honest report to the owner.

## Display settings (accessibility)

- The top-bar gear opens `SettingsDialog` (theme, text size 80-200 %, diagram size 60-250 %, reading mode, line spacing, print, reset). State is in `lib/display.ts` + `hooks/useDisplay.tsx`, stored under `ui:display`, applied through `--text-scale`, `--diagram-scale`, `data-reading`, `data-spacing` on `<html>` (CSS at the end of `index.css`).
- Rules: use rem (Tailwind defaults) or the `text-[Npx]` sizes that already have a scale rule (8, 10, 10.5, 11, 11.5, 12, 12.5, 13, 15); a new px size needs its own rule in `index.css`. New diagrams: class `dz` on a scroll frame around the SVG, or `dz-self` on a block inside one. `scripts/smoke-display.mjs` is the headless check.

## Temporary: lessons unlocked for testing

`src/courses/devops/config.ts` `devopsAccess.unlockAll = true` unlocks every DevOps stage, lab, chaos lab and quiz (owner's request, for testing). Restore real progression by setting it to `false` before release; the verifier forces it to false.

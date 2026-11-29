# DevOps Mastery module: handoff for the next Claude session

Paste this whole file into a new chat, together with the repo link and a temporary GitHub token. Then continue the work from "What to do next".

- Repo: https://github.com/VivekG421302/java-arcrade (branch `main`)
- The owner (Vivek, "GIMIK") is a Java backend engineer who prefers direct communication, complete working deliverables, and surgical fixes over broad rewrites.
- State at the time of writing: Phases 1 and 2 are done and pushed. **Stage 3 is complete and live (Phases 3a to 3d, all pushed): 4 labs, 3 chaos labs, quiz and gate, playable end to end. Stage 4 (Docker) is next.** The blank-page fix is commit `9cb0d38`. **The owner then pushed 5 commits that rework the DevOps page layout** (roadmap | practical-zone split with tabs, collapsible sides, a shared navbar, constant-size View/Hint strip, IDE-style drag-resizable panes): see `components/DevOpsChrome.tsx`, `PracticalZone.tsx`, `Splitter.tsx`, `pages/StagePage.tsx`, `pages/DevOpsShell.tsx`. **Run `git log --oneline -15` first and trust the code over this file for anything about the UI layout** (the sticky-playground description in older notes no longer applies). Build and `npm run verify:devops` passed on `f3664dc` (208 checks); with Stage 3 the verifier runs **355 checks**.

## 0. First five minutes (do these before anything else)

1. Clone with the token passed **inline** (never write the token into `.git/config`, a file, or memory; do not echo it back):
   `git clone https://x-access-token:$TOKEN@github.com/VivekG421302/java-arcrade.git && cd java-arcrade && git remote set-url origin https://github.com/VivekG421302/java-arcrade.git`
2. `npm install` (about 10 s). If you need the UI smoke test, `npm i --no-save jsdom` (do not add it to package.json).
3. Read `CLAUDE.md` in the repo root. It has the architecture, rules for this module, how to add a stage, and the decisions already taken.
4. Run `npm run build` and `npm run verify:devops`. Expect: build passes, "All 355 checks passed".
5. The curriculum spec is in the repo at `docs/devops/fullstack-devops-mastery-spec.md` (about 1,780 lines, 139 KB). If it is missing, ask the owner to attach `fullstack-devops-mastery-spec.md`. Do not invent curriculum.

## 1. The project in one paragraph

A new course module, "Full-Stack Deployment & DevOps Mastery: Spring Boot + PostgreSQL/MySQL", inside the owner's existing React 18 + Vite + TypeScript + Tailwind learning app (Java, Rust and PostgreSQL courses already exist). It teaches 8 deployment stages (manual VPS, systemd+Nginx, shell automation, Docker, Compose, cloud, CI/CD, Kubernetes) using one shop app. Everything runs **100% in the browser at $0** (localStorage; static hosting on Vercel; no backend). Each stage has: an "Imagine..." analogy card first, diagrams (Mermaid plus ASCII toggle, before/after), labs checked by terminal-command rules, chaos labs (inject a failure, diagnose, fix), a pain-point table, an unlock gate (labs + required chaos lab + quiz + checks), and a split-screen playground (live topology map with health badges + a simulated terminal + FileZilla).

## 2. Working agreements (the owner asked for these)

- **Push verified work to `main` after every increment.** Before pushing: `git fetch` and `git rebase FETCH_HEAD` (the owner pushes content commits to `main` too; this has happened twice), then `npm run build` and `npm run verify:devops` must pass. Never force-push. Pass the token inline to `git push` only, and redact it from output (`sed "s/$TOKEN/***/g"`).
- Build one phase (one stage) at a time. After a phase: summarize what was built, what was reused, decisions where the spec contradicted itself, and what is not done. The owner then says go for the next phase.
- Prefer surgical fixes. Give complete, working deliverables. Type-check (`npx tsc --noEmit`) before saying anything is done.
- Update `CLAUDE.md` (Status and decisions) at the end of each phase.
- Remind the owner to revoke the temporary token when the session ends.

## 3. What exists (all on `main`)

- **Phase 1, Stage 1** (Manual VPS, PuTTY and FileZilla): 6 labs, 4 chaos labs, quiz, gate. PostgreSQL track only.
- **Phase 2, Stage 2** (systemd + Nginx hardening): 3 labs, 3 chaos labs (502 wrong upstream, UFW lockout with a rescue console, restart loop from a missing EnvironmentFile), quiz, gate. Stage 2 is locked until Stage 1's gate is complete.
- **Bug fix just shipped:** the `/devops` page was blank on the first client-side navigation and fixed by a reload. Root cause: the DevOps routes are a `lazy()` chunk placed outside `<Layout>`, and the app's only `<Suspense>` lives inside Layout, so React 18 threw "A component suspended while responding to synchronous input" and unmounted everything. Fix: `src/courses/devops/Entry.tsx` (statically imported by `App.tsx`) owns the Suspense boundary and an error boundary, and reloads once automatically on stale-chunk errors after a deploy. **Rule: any `lazy()` element outside Layout needs its own Suspense.**
- **Phase 3a (engine only, no UI or content change, Stage 3 is still `live: false`):** symlinks now work in the middle of a path (`/opt/myapp/current/app.jar`); `ln` (`-s -f -n -T`, stores the target text as typed, relative targets resolve from the link's folder), `readlink` (`-f -e -m`), `mv` (`-T -f -n -v`, and `mv x current` now moves INTO the folder a link points at, the classic trap), `ls` (opens a link to a folder unless `-l`; `link/` always opens; links print cyan, dangling links red), `cd` through links, `> file` writes through a link; the script runner `engine/script.ts` (`bash file`, `bash -c`, `./file` with the x-bit check and a `chmod +x` hint, `sudo ./file`); the `[[ ]]`, `[ ]`, `test` builtin; `$?` now carries the previous line's status (also inside one line: `a; echo $?`). `bash` and `sh` are gated by `LOCKED` until Stage 3. 20 new verifier checks cover all of it (end of `engine/verify.ts`).
- **Phase 3b (engine/world only, Stage 3 still `live: false`):** `engine/stage3cmds.ts` has `rsync` (`-a -v -r -n --delete`, `-e "ssh -i key"`; local to local on either machine, or laptop to `user@host:path` with the same key/firewall checks as scp; quick-check by size+mtime so `rsync -av` twice is idempotent; `No space left on device` (exit 11) when the server disk would pass 100%; exit 23 on missing source / permission errors) and `du` (`-s -h -a -c`, sizes rounded up to 4K blocks like a real disk). `engine/stage3world.ts` `enterStage3` = fully hardened Stage 2 plus: `/opt/myapp/releases/v1/{app.jar,application.properties}`, `current -> releases/v1` (relative link), `shared/{logs,backups}`, `/tmp/upload/app.jar` (the next build), and a systemd unit that runs from `/opt/myapp/current` (WorkingDirectory and ExecStart). systemd now checks the jar after following links and fails like java (`Unable to access jarfile /opt/myapp/current/app.jar`, status=1) which is Chaos 3.2; `readConfig` and `java -jar` follow links too. Verifier block "STAGE 3 WORLD" plays the spec's deploy.sh end to end, idempotency, Chaos 3.1 (disk full by setting `state.disks.rootUsedPct = 100`) and Chaos 3.2. There is no `PLAYGROUND_STAGE3` data yet: the verifier reuses `PLAYGROUND_STAGE2` with `init: enterStage3`.
- **Phase 3d (Stage 3 content, live):** `data/stage3.ts` (imagine card, 3 diagrams, Labs 3.1 to 3.4, Chaos 3.1 to 3.3, pain points P3.1 to P3.4, cheat sheet, command table, quiz, gate), registered in `runtime.ts` (`key: 'devops:v1:sim:stage-3'`, `init: enterStage3`) and `data/catalog.ts` (`live: true`). The UI was not touched: Stage 3 reuses `StagePage`, `LabPanel`, `ChaosPanel`, `GatePanel`, `TopologyMap` as they are (the Stage 3 topology reuses the Stage 2 node ids so the badges derive unchanged). New derived facts for rules in `systemd.ts` `derive` (`x.d.deployScript`, `deployExec`, `rollbackScript`, `logrotateConf`, `logrotateHardened`, `backupScript`, `backupExec`, `cronInstalled`, `backupCount`, `currentTarget`, `currentBroken`, `diskUnder70`) and `state.releases` (current, versions, brokenSymlink). Incidents start from a clean shop (`freshStage3` in `stage3world.ts`), so they look the same whatever the learner built in the labs. Gate: all four labs + Chaos 3.2 + quiz (80 %) + two checks (`ls -l /opt/myapp/current`, `curl http://localhost/api/health` on the server). The verifier's "STAGE 3 WALKTHROUGH" block plays every data step through the real `Tracker`. A jsdom smoke test mounted `/devops/stage/3` with zero console errors (imagine card, labs, chaos, pain table and terminal input all render).
- Engine, content and UI layout are documented in `CLAUDE.md`. Existing app files touched (small): `src/App.tsx`, `src/components/CourseSwitcher.tsx`, `src/hooks/useIde.tsx`, `src/pages/Landing.tsx`.

## 4. What to do next: Phase 4, Stage 4 ("Containerization with Docker")

Spec map (line numbers in `docs/devops/fullstack-devops-mastery-spec.md`): Stage 4 is lines 497-619 (imagine card "The Standardized Shipping Container" 499, layout 509). Stages 5 to 8 follow at 620, 742, 837, 972. Reference sections: command encyclopedia 1136, 50 break-fix scenarios 1300, capstones 1358, TypeScript schema 1490, per-stage terminal command unlock list 1714, rendering rules 1727, glossary 1739, validation checklist 1770. Read the Stage 4 section fully before building: labs, chaos labs (4.1 to 4.3 include OOMKilled exit 137 and a volume that `docker rm` throws away) and the pain table are all there.

Plan it like Stage 3 was done, in small pushed phases, each ending with a green `npm run verify:devops` and updated docs:
1. **4a, engine primitives:** a docker simulator on the remote host: images (`docker build -t`, `docker images`, a Dockerfile parser for FROM/COPY/RUN/EXPOSE/ENTRYPOINT/CMD, `.dockerignore`, build-cache lines), containers (`docker run -d --name -p -e -v --memory --restart`, `ps`, `ps -a`, `logs`, `exec`, `stop`, `rm`, `inspect`, `stats` basics), networks and volumes (`docker network create/ls`, `docker volume create/ls/inspect`), exit codes (137 for OOM). Put it in new files (`dockercmds.ts`, `docker.ts` for the model) and register in `shell.ts` `COMMANDS`; the `LOCKED` table already gates `docker` and `docker-compose` by stage. World state for docker already has a place in `SimulatedServerState.docker` (types.ts) but nothing uses it: decide whether to derive that or keep a richer `w.x.docker` (add optional fields to `World.x`, never required ones, old saves must still load).
2. **4b, world and incidents:** `enterStage4` (Stage 3 done plus Docker installed, a Dockerfile in the project), injections in `chaos.ts` (look at how `diskFull()` etc. were added), a `freshStage4`-style reset so incidents are deterministic.
3. **4c, content:** `data/stage4.ts`, `PLAYGROUND_STAGE4` (the topology can show containers: if you add node kinds or badges, extend `deriveBadges`/`Badges` carefully and keep Stages 1 to 3 rendering identical), register in `runtime.ts`, `catalog.ts` `live: true`, Tracker walkthrough in the verifier, jsdom smoke test, docs.

Stages 5 to 8 (Compose, cloud, CI/CD, Kubernetes) need their own simulators (compose engine with healthchecks and `depends_on`, an AWS-style console view, a GitHub Actions run viewer, `kubectl` with pods and deployments). Plan each as its own set of phases and reuse the per-stage runtime pattern.

## 5. Known gaps and ideas (not started)

- **MySQL track** (the course title says PostgreSQL/MySQL): Stage 1 and 2 are PostgreSQL only; `apt install mysql-*` prints "coming in a later phase". Offer it as a contained follow-up phase.
- Stage 3 script gaps (none block the labs): no here-doc, `printf`, `while`/`case`/`trap`/`read`, `[[ a && b ]]`; `$(...)` output is not word-split when unquoted. `mysqldump`/`mysql` (the MySQL track) are not simulated.
- Never tested in a real browser or on a phone: only jsdom smoke tests. If a Playwright browser can be installed in the session, do a visual and touch pass (terminal input on mobile, FileZilla pane, sticky playground on desktop, dark/light).
- No "mini browser with padlock" from the spec (curl shows `HTTP/2 200` instead).
- Progress is localStorage only (no Supabase sync) by design.
- Tab completion lists no candidates; no `vim`; `nano` is a simplified overlay (Ctrl+O/Ctrl+X, accepts paste).
- Accessibility pass (focus order, live regions) beyond the basics has not been done.

## 6. Lessons learned (avoid repeating these)

- **Phase 3a notes.** `c.emit(line)` keeps a script's stdout/stderr in order on screen; with a redirect the lines are split into stdout/stderr like any command. `c.runLine(text, env)` runs one line as if typed (as `c.user`, so `sudo ./deploy.sh` works) and ticks the clock 2 s, so state changes between script lines. `$?` is a placeholder (`\u0000Q`) that `runList` fills per command; scripts pass real numbers through `env['?']`. In real `ln`, `ln -s X link` where `link` is a link to a folder creates the link INSIDE that folder unless `-n`/`-T` is given: the engine does the same on purpose (Lab 3.1 uses `ln -sfn`). The verifier helper `text2` now strips ANSI because `ls` colours links.

- **Scripted edits can fail silently.** Python `str.replace` returns the original text when nothing matches. Always `assert old in text` first. This hid a whole block of Stage 2 wiring until the verifier caught it.
- **Never run `pkill -f <pattern>` where the pattern also appears in your own command line**: it kills your own shell.
- A single shell command times out after 300 s: use `timeout 60 node ...` and write output to files.
- The simulator is deterministic (simulated clock starts 2026-11-24 09:00 UTC; app PIDs 2142, 2317, 2488...). Keep it so; curriculum text quotes these values.
- Validation rules read the world, never hard-coded output. `x.d.*` holds derived file facts for rules (see `systemd.ts` `derive`). `expected: 'any-exit'` lets a rule pass on non-zero exit. `onFailMessage` is shown only for near-misses that exit 0, so only write it where it is always true.
- Tools that unlock later are blocked by `LOCKED` in `shell.ts` and `apt`, compared with `world.state.stage`.
- The existing app's `body` has `overflow: hidden`; pages scroll in inner containers (the DevOps shell has its own scroll area).
- The existing "terminal" in the app is only a run-output pane; the interactive shell is new. The reusable existing primitive is `runSql()` (PGlite worker, about 15 MB first load): `psql -c` uses it, but `SELECT 1` is canned so Lab 1.4 never downloads PGlite.

## 7. How to test (recipes that worked)

- `npm run verify:devops`: bundles `src/courses/devops/engine/verify.ts` with esbuild (a Vite dependency) and plays every lab and chaos step from the data files through the real `Simulator` and `Tracker`. Add new stage walkthroughs there.
- Quick transcript peek: write a throwaway `/tmp/peek.ts` that builds a `Simulator`, run it through a tiny esbuild script placed inside the repo (module resolution needs it), then delete both.
- UI smoke test: `npm i --no-save jsdom`, esbuild-bundle a tsx harness (`platform: node`, `jsx: automatic`, `external: ['jsdom']`) that mounts `StagePage`/`Hub` inside `MemoryRouter` and `CourseProvider`, stubs `IntersectionObserver`, drives inputs with the native value setter plus `input`/`keydown` events inside `act()`. Delete the harness afterwards.
- The harness for the blank-page bug mounted the real routes under a `MemoryRouter`, clicked a `Link`, and compared a lazy route with and without a Suspense boundary.

## 8. Prompt to start the next chat

"Continue the DevOps Mastery module. Repo: https://github.com/VivekG421302/java-arcrade. Temporary token: <paste>. Read docs/devops/HANDOFF.md and CLAUDE.md first, run the build and `npm run verify:devops`, then build Phase 4a (the Docker engine primitives; see section 4). Push verified work to main as you go."

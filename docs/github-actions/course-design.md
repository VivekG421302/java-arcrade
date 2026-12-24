# Timeline Keeper: Git branching and GitHub Actions course design

Status: **design only, waiting for the owner's approval.** No app code or course content is built yet.
Checked against the `github/docs` source at commit `4810584` (23 December 2026). Sources are listed in section 12.

---

## 1. The idea

You are the Keeper. `main` is the one true timeline. You learn by changing history and watching what happens.

| Story | Git / GitHub |
| --- | --- |
| The true timeline | `main` |
| Alternate timeline | feature branch |
| Bringing a timeline home | merge |
| Re-anchoring a timeline to a newer moment | rebase |
| Writing an entry that cancels an earlier one | revert |
| Pruning a timeline | delete branch |
| A seal on a moment | tag, release |
| Sentries | workflow jobs |
| A threat to the true timeline | failed check |
| The gate | branch protection, required checks, environment approval |

Rules: the real Git word is always on screen next to the story word; commands, errors and YAML are never renamed. Everything is original: no Marvel names, characters, logos, art, quotes or music.

The pretend project is **The Archive**, a tiny app holding a list of historical events. A wrong date is a failing test, so "the timeline is wrong" and "the build is red" are the same thing.

---

## 2. How it fits the app

| Part | Decision | Reason |
| --- | --- | --- |
| Lessons, tests, progress | New `CourseId` `gha` ("GitHub Actions"), `off: 700`, `sfx: ':ghamod'`, `ide: false` | Same roadmap, module tests, unlock and Supabase sync as the other courses |
| Lesson text | `content/gha/roadmap.md` through `build-content.mjs` | Existing markdown pipeline, `diagram` and `sequence` blocks |
| Tests | `GHA_TESTS` in `src/lib/tests.ts` | Same as Python |
| Practice | Full-screen lab at `/timeline`, lazy loaded with its own Suspense and error boundary | Same pattern as the Mule Lab; other courses download none of it |
| Code | `src/courses/gha/` (`engine/` has no React) | Same pattern as DevOps |
| Saved state | Mission progress and lab worlds in `localStorage` under `gha:v1:*` | Device only, like the DevOps module |

### Reuse

| Existing code | Use |
| --- | --- |
| `devops/engine/yaml.ts` | Workflow parsing. Small additions only if needed (anchors), guarded by `verify:devops` |
| `devops/engine/parse.ts` | Splitting typed commands |
| `CodeEditor` | YAML and file editor (add a YAML highlight mode) |
| Mule Lab `Entry` pattern, `DevOpsEntry` boundary | Lab loading |
| `useProgress`, `TestRunner`, `Diagram`, `content.tsx` | Course progress and lessons |

**Not reused:** `devops/engine/ci.ts`, `workflow.ts`, `gitcmds.ts`. They model one Java project that only pushes to `main`, with no branch graph, events, matrix or `if`. Stretching them would risk Stage 7. They stay untouched.

---

## 3. The live timeline tree

An SVG drawn by us from the repository model (not Mermaid, because nodes must animate and be tappable).

- **Newest at the top, one vertical lane per branch**, `main` always the left lane. This suits a phone: you scroll down into the past.
- **Each node:** dot, short message, branch and tag chips, and a check badge (✓ ✗ • running, waiting). Status uses a shape as well as a colour.
- **Animations:** commit grows from its parent; branch splits off; merge lanes join; rebase shows old commits fading to ghosts while copies appear; revert adds a node linked by a dashed line to the one it cancels; delete prunes the lane. All have a reduced-motion version.
- **Ghosts:** unreachable commits can be shown with a "Show reflog" switch, so deleting a branch is visibly not the same as destroying commits.
- **Tap a node:** a bottom sheet on phones, side panel on desktop, with message, parents, changed files with diff, and check results with a link to the run.
- **`origin`:** remote branch positions are small separate markers, so "committed but not pushed" is visible.
- Long histories are collapsed into "N older commits".

### Layout

| Width | Layout |
| --- | --- |
| Desktop | Tree on the left, work area in the middle (Terminal, Files, Pull requests, Settings), run view on the right. Side columns collapse |
| Phone | One panel at a time with a bottom bar: **Goal, Tree, Do, Run**. A dot on Run or Tree shows something changed |

On a phone, every common command also has a button or chip, so a mission can be finished with little typing.

---

## 4. The simulator

Plain TypeScript, deterministic (fixed clock and ids), no network, no token.

### 4.1 Repository model

Commits form a graph (id, parents, message, author, file snapshot). Refs: branches, tags, `HEAD`, `origin/*`, reflog. Working tree and staging area.

| Area | Commands |
| --- | --- |
| Look | `status`, `log --oneline --graph`, `diff`, `show`, `reflog` |
| Change | `add`, `commit [-a] -m`, `restore`, `rm` |
| Branch | `branch`, `switch [-c]`, `checkout [-b]`, `branch -d/-D` |
| Join | `merge [--no-ff] [--squash] [--abort]`, `rebase [--continue] [--abort]` (no interactive rebase) |
| Undo | `revert [-m 1]`, `reset --soft/--mixed/--hard`, `cherry-pick` |
| Release | `tag [-a]` |
| Remote | `push [-u] [--force-with-lease] [--delete]`, `fetch`, `pull` |

Conflicts use a real three-way line merge and write `<<<<<<<`, `=======`, `>>>>>>>` into the file. The editor offers "keep ours / keep theirs / edit".

Pull requests, reviews, repository settings, secrets and environments are screens in the app, like on github.com. A scripted second Keeper pushes commits and leaves reviews so that teamwork problems happen.

### 4.2 Events

An action produces an event, and each workflow file is checked against it.

| Event | Produced by | Filters simulated |
| --- | --- | --- |
| `push` | push of a branch or tag | `branches`, `branches-ignore`, `tags`, `tags-ignore`, `paths`, `paths-ignore`, `!` patterns |
| `pull_request` | open, push to the PR branch, reopen | base `branches`, `paths`, `types` |
| `workflow_dispatch` | Run workflow button | `inputs` |
| `release` | publishing a release | `types` |
| `workflow_call` | a calling workflow | `inputs`, `secrets`, `outputs` |

Rules copied from the docs, each with a test in `verify:gha`:

- A `pull_request` run uses the **merge result** of branch and base, and does not run while the PR has a merge conflict.
- A workflow skipped by branch or path filters leaves its required check **Pending** and blocks the merge. A job skipped by `if` counts as passing.
- `branches` with `branches-ignore` (or `paths` with `paths-ignore`) on one event is an error.
- With only a `branches` filter, tag pushes do not run the workflow, and the reverse.

### 4.3 Runner

Order of work: parse YAML, validate keys, match the event, expand the matrix, build the `needs` graph, run jobs, record logs.

| Feature | What is simulated |
| --- | --- |
| Jobs | `runs-on`, `needs`, `if`, `outputs`, `env`, parallel jobs drawn side by side |
| Status functions | `success()`, `failure()`, `always()`, `cancelled()`; comparisons, `&&`, `\|\|`, `!`, `contains`, `startsWith` |
| Matrix | lists, `include`, `exclude`, `fail-fast` (on by default), `max-parallel` |
| Steps | `run` with a small command set (`echo`, `cat`, `npm ci`, `npm test`, `npm run build`, `./deploy.sh`), `$GITHUB_OUTPUT`, `$GITHUB_ENV`, exit codes |
| Actions | `checkout@v7`, `setup-node@v7`, `cache@v6`, `upload-artifact@v7`, `download-artifact@v8`, local composite actions |
| Artifacts | listed on the run; a second upload with the same name fails |
| Cache | `key`, `restore-keys`, hit or miss, saved only if the job succeeds, visible to the same branch, the PR base and the default branch |
| Secrets | repository and environment secrets, masked as `***` in logs, not given to fork PRs |
| Permissions | once any permission is listed, unlisted ones are `none`; fork PRs are read only |
| Environments | required reviewers, wait timer (skippable), allowed branches, deployment history |
| Re-run | all jobs or failed jobs |

Test results come from the files in the commit: a small test file states facts, `npm test` checks them against the data. Nothing is a canned message.

**Unsupported YAML is never silently ignored.** A key GitHub knows but we do not simulate says "valid on GitHub, not simulated here". An unknown key is an error.

### 4.4 Run view

Left to right on desktop, top to bottom on a phone: event card, then job boxes joined by `needs` lines, then steps with expandable logs, artifacts, cache, and approval buttons. A **Replay** control steps through the run one stage at a time.

---

## 5. Missions

A mission is data: a starting world, a goal, hints, checks and a solution.

```ts
interface Mission {
  id: string                 // unique, e.g. 'm06-silent-sentry'
  module: number
  title: string
  story: string              // two or three sentences
  goal: string               // plain words, testable
  setup: Action[]            // builds the starting world
  checks: Check[]            // all must pass; data, not code
  hints: [string, string, string]   // where to look, what is wrong, how to fix
  solution: Action[]         // what verify:gha replays
  traps?: Action[][]         // cheats that must NOT pass (e.g. deleting the test)
  real: string               // copyable real-world workflow
}
```

`Action` is a command, a file edit, a button (open PR, approve, merge, add secret) or a scripted teammate step. `Check` is a predicate on the world ("run for PR head succeeded", "main has file X containing Y", "secret string is in no commit reachable from any branch").

The check runs after each action; the goal list ticks itself. Hints open one at a time. "Reset mission" rebuilds from `setup`.

### 5.1 Sample mission

**`m06-silent-sentry`: The silent sentry** (Module 6, events and filters)

**Story:** A new timeline claims the Moon landing happened in 1968. A sentry should have stopped it, yet the pull request shows no checks at all.

**Goal:** make the checks run on pull requests into `main`, fix what they find, and merge.

**Start:** branch `timeline/apollo` is pushed with a PR open into `main`.

`.github/workflows/ci.yml`

```yaml
name: Sentry
on:
  pull_request:
    branches: [master]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm test
```

`data/events.json` on the branch: `{ "moonLanding": 1968 }`
`tests/history.test.txt`: `moonLanding = 1969`

**What the learner sees:** the PR says no checks were reported. The event card says: `pull_request` into `main` did not match `branches: [master]`.

**Solution**

1. On `timeline/apollo`, change `master` to `main`, commit, push. The push updates the PR and the sentry runs.
2. It fails: `npm test` reports `moonLanding: expected 1969, got 1968`.
3. Fix the data, commit, push. Green.
4. Merge the pull request.

**Checks**

| # | Check |
| --- | --- |
| 1 | A `pull_request` run exists for the PR's last commit and succeeded |
| 2 | The PR is merged |
| 3 | `main` has `moonLanding` = 1969 |
| 4 | `tests/history.test.txt` is unchanged and the workflow still runs `npm test` |

**Traps (must not pass):** edit the test to say 1968; remove the `npm test` step; push straight to `main`.

**Hints**

1. Open the Run panel. Which events did the sentry wait for, and which one happened?
2. Look at `branches:` under `pull_request`. It filters on the branch the PR goes **into**.
3. It says `master`. This repository's main timeline is `main`.

**Real-world version:** the workflow above with `branches: [main]`, plus `permissions: { contents: read }`, and a note that the project needs a `package.json` with a `test` script.

### 5.2 Predict-then-run cards

A lesson block names a workflow and an event and asks "which jobs run?". The learner picks, then watches the run. The answer is computed by the engine, never typed by hand.

---

## 6. Module map

Every module has: short lessons with Imagine cards and diagrams, one interactive visual, predict cards where they fit, missions, and a test.

| # | Module (story name) | Learns | Interactive visual | Missions |
| --- | --- | --- | --- | --- |
| 1 | Commits and branches (The first moment) | working tree, staging, commit, `HEAD`, branch, push | grow a tree by tapping | first commit; open a timeline |
| 2 | Merge, rebase, conflicts (Timelines meet) | fast-forward, merge commit, rebase, conflicts, squash | same history, three ways to join | merge conflict; rebase a stale branch |
| 3 | Undo safely (Mending history) | restore, revert, reset, reflog, tags | ghost commits | undo a bad commit on shared `main`; recover a deleted branch |
| 4 | Pull requests and reviews (The council) | PR, diff, review, merge methods | review a PR | answer requested changes |
| 5 | First workflow (The first sentry) | workflow, job, step, runner, logs | step through a run | **bad YAML**; write a workflow from empty |
| 6 | Events and filters (What wakes a sentry) | `push`, `pull_request`, filters, manual run | event matcher | **wrong trigger** (5.1); path filter leaves a check Pending |
| 7 | Job graph and matrix (The watch rota) | `needs`, outputs, `if`, matrix, `fail-fast` | drag jobs into a graph | **failing test** on one matrix leg; report job with `always()` |
| 8 | Artifacts and caching (Carrying things over) | why jobs start clean, artifacts, cache keys | cache hit or miss | file missing in the deploy job; cache that never hits |
| 9 | Secrets, permissions, security (Sealed scrolls) | secrets, masking, `GITHUB_TOKEN`, forks, script injection, pinning by SHA | permission matrix | **missing permission**; **leaked secret** (rotate, then remove) |
| 10 | Required checks (The gate) | branch protection, rulesets, up to date, Pending vs skipped | gate that opens and shuts | a gate that never opens; stop a direct push |
| 11 | Reuse (Standing orders) | reusable workflows, composite actions | expand a call into its jobs | remove duplication |
| 12 | Environments and releases (Sealing an age) | environments, approvals, tags, releases, concurrency, rollback | deployment history | **bad release, roll back** |
| 13 | Final: release week (Keeper's week) | all of it | one long-lived world | Monday feature, Tuesday conflict, Wednesday red build, Thursday release, Friday rollback |

The leaked secret mission teaches the order that matters: **revoke or rotate first**, because removing a commit does not make a published secret safe again.

---

## 7. What is simulated, and said so in the app

A "How real is this?" panel is in the lab header, and each real-world YAML block says what to change.

| Here | Real GitHub |
| --- | --- |
| Git is a model of common commands | Many more commands and options; no interactive rebase here |
| Jobs finish almost instantly | Each job waits for a fresh virtual machine and takes real time and may cost money |
| `run` understands a few commands | Any shell script runs |
| Only the listed actions exist | Thousands of actions, each with its own risks |
| One repository and one scripted teammate | Forks, organisations, many people |
| Branch protection is a short list of rules | Branch protection rules and rulesets have many more, and layer together |
| Environment reviewers always available | On Free, Pro and Team plans, required reviewers and wait timers work only for public repositories |
| `ubuntu-latest` is a label | It points to Ubuntu 24.04 at the time of checking and moves over time |
| Error text is close to GitHub's | Wording differs and changes |
| Cache mode, OIDC, service containers, containers, self-hosted runners, `schedule`, `pull_request_target` | Explained where relevant, not simulated |

---

## 8. `npm run verify:gha`

Bundles the engine with esbuild (as `verify:devops` does) and fails if:

1. any mission, lesson block or card id is used twice;
2. a mission's starting world already passes all checks;
3. a mission's solution does not pass all checks;
4. a trap passes;
5. a YAML block in the lessons or a `real` workflow does not parse or validate (deliberately broken ones are tagged `yaml broken` and must fail);
6. an engine rule test fails (filters, skipped vs Pending, matrix, permissions, cache scope, merge and rebase);
7. a predict card's engine run errors.

---

## 9. Build order

One commit each, pushed to `main`, after `build`, the verify scripts and a browser check at 1440 and 390 wide (100% and 150% text).

| Step | Delivers |
| --- | --- |
| 1 | Repository engine and `verify:gha` with rule tests |
| 2 | Course wiring (`gha`), Module 1 lessons and test |
| 3 | Lab shell at `/timeline` with the tree, terminal, buttons and Module 1 missions |
| 4 | Modules 2 and 3: merge, rebase, conflicts, undo |
| 5 | Module 4: pull requests |
| 6 | Workflow parser, events, runner core, run view, Module 5 |
| 7 | Module 6 and predict cards |
| 8 | Modules 7 and 8 |
| 9 | Module 9 |
| 10 | Module 10 |
| 11 | Module 11 |
| 12 | Module 12 |
| 13 | Module 13, "How real is this?" review, README and `CLAUDE.md` |

---

## 10. Known risks

| Risk | Handling |
| --- | --- |
| Simulator teaches something false | Every rule has a docs source and a test; unknown YAML errors loudly |
| Tree unreadable on a phone | Vertical lanes, collapsing, tested at 390 in step 3 before more content |
| Mission solvable by cheating | `traps` |
| Docs change | Versions and the check date are written in one place |

---

## 11. Decisions for the owner

| # | Question | Proposed |
| --- | --- | --- |
| 1 | Normal course in the switcher plus a lab at `/timeline`? | Yes |
| 2 | Must missions be solved to unlock the next module? | No. The module test unlocks, as in other courses; missions are shown as progress |
| 3 | 12 modules plus the final, in the order of section 6? | Yes (adds "Undo safely" to your list) |

---

## 12. Sources and open checks

Read in `github/docs` (commit `4810584`) or on docs.github.com:

- Triggering a workflow; Events that trigger workflows (`pull_request`)
- Workflow syntax (permissions, `needs`, matrix, `fail-fast`); Expressions (status functions)
- Dependency caching; Secrets; Secure use; store and share data (artifacts)
- Reusing workflow configurations; reuse workflows (nesting)
- About protected branches; About rulesets; merge methods
- Environments (reviewers, wait timer, plan limits); GitHub-hosted runner labels

Latest action tags read from each `actions/*` repository on 25 December 2026: checkout `v7.0.1`, setup-node `v7.2.0`, cache `v6.1.0`, upload-artifact `v7.0.2`, download-artifact `v8.0.2`.

**Not yet checked** (to be read in the step that needs it): the exact wording of workflow YAML and validation errors; `release` activity types; `concurrency` behaviour; composite action metadata; `workflow_call` inputs, secrets and outputs; re-run behaviour; environment branch rules; the inputs of each action listed above.

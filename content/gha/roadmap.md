# PART 1: TIMELINE KEEPER

## Module 1: Commits and branches

### 1. You are the Keeper

`Git` saves the history of a project. In this course you are the Keeper: the branch called `main` is the one true timeline, and your job is to keep it correct. The project you guard is **The Archive**, a small list of historical events.

> **Imagine:** A diary written in ink. You never rub out a page, you add the next one, and you can always read back.

The story words are only a picture. Commands and errors always use the real Git words.

> **What is simulated:** the **Timeline lab** (the terminal button at the top, beside your lesson) uses a pretend Git inside your browser. The commands below also work with real Git on your computer.

### 2. A commit is a saved moment

A `commit` is a snapshot of your files, with a message and a link to the commit before it. A change passes through three places.

```diagram
{"n":"A:Working files:0:0|B:Staging area:0:1|C:!Commit history:0:2","e":"A>B:git add|B>C:git commit"}
```

```bash
echo "moonLanding = 1969" > events.txt
git add events.txt
git commit -m "Record the Moon landing"
```

`git commit` saves only what you staged. If you edit the file again after `git add`, that newer edit is not in the commit until you add it again.

### 3. Looking around

```bash
git status
git log --oneline
git diff
```

`git status` says what is changed and what is staged. `git log --oneline` lists commits, newest first. `git diff` shows edits you have not staged yet.

### 4. Branches are alternate timelines

A `branch` is a movable name pointing at one commit. Creating one copies no files. `HEAD` marks where you are now, and a new commit moves the current branch forward.

```bash
git switch -c timeline/apollo
echo "apollo11 = crewed" >> events.txt
git commit -am "Add crew note"
git switch main
```

After the last line the crew note is gone from your files. It is safe on `timeline/apollo`, and `main` never saw it.

```diagram
{"n":"A:Start:0:0|B:!main:0:1|C:apollo:1:1","e":"A>B|A>C:branch"}
```

`git commit -am` stages and commits files Git already tracks. A brand new file still needs `git add`.

### 5. Sharing a timeline

`origin` is the usual name for the copy of the repository on a server such as GitHub. A commit stays on your computer until you push it.

```bash
git push -u origin timeline/apollo
```

`-u` links your branch to the one on `origin`, so later a plain `git push` is enough.

## Module 2: Merge, rebase and conflicts

### 1. Bringing a timeline home

`git merge` brings another branch into the one you are on. If `main` has not moved since the branch began, Git only slides `main` forward. This is a **fast-forward**, and no new commit is made.

```bash
git switch main
git merge timeline/apollo
```

> **Practise:** open the **Timeline lab** with the terminal button at the top and pick the free sandbox.

### 2. Merge commits

If both branches have new commits, Git makes a **merge commit** with two parents. `git merge --no-ff` makes one even when a fast-forward was possible, so the branch stays visible in history.

```diagram
{"n":"A:Start:0:0|B:main work:0:1|C:apollo work:1:1|D:!Merge:0:2","e":"A>B|A>C|B>D|C>D"}
```

### 3. Conflicts

A conflict happens when both branches change the same lines differently. Git stops and marks the file.

```text
<<<<<<< HEAD
moonLanding = 1969 NASA
=======
moonLanding = 1969 July
>>>>>>> timeline/apollo
```

Edit the file to what it should say, remove the three marker lines, then `git add` the file and `git commit`. To give up instead, use `git merge --abort`.

> **Practise:** the lab task **Two timelines collide**.

### 4. Rebase

`git rebase main` takes your branch's commits and replays them on top of the latest `main`. The result is a straight line, but the replayed commits are **new commits with new ids**.

```bash
git switch timeline/gemini
git rebase main
```

After a conflict, fix the file, `git add` it, then `git rebase --continue`. Do not rebase commits that other people are already building on. If you rebased a branch you had pushed, `git push --force-with-lease` replaces it only if nobody else added work you have not seen.

### 5. Squash

`git merge --squash` gathers a branch's changes into your files and staging area without committing. Your next `git commit` records them as one ordinary commit with one parent.

## Module 3: Undo safely

### 1. Changes you have not committed

`git restore events.txt` throws away unstaged edits to that file, and they cannot be recovered from history. `git restore --staged events.txt` only takes the file out of the staging area and keeps your edit.

### 2. Revert: the safe undo for shared history

`git revert` adds a new commit that cancels an earlier one. Nothing is removed, so it is safe on `main`.

```bash
git revert HEAD
```

To revert a merge commit you must say which parent to keep, usually `git revert -m 1`.

> **Practise:** the lab task **Mend a shared timeline**.

### 3. Reset: moving a branch

`git reset` moves the current branch to another commit. `--soft` keeps the changes staged, the default keeps them as unstaged edits, and `--hard` discards them along with any uncommitted work in tracked files. Use it on commits you have not shared.

### 4. Reflog: finding lost moments

`git reflog` lists where `HEAD` has been on your computer. After a mistaken reset or a deleted branch, find the commit id there and give it a name again, using your own id in place of `abc1234`.

```text
git reflog
git branch rescued abc1234
```

Git removes old unreachable commits in time, so do this soon.

### 5. Tags: sealing a moment

A `tag` is a name that stays on one commit. Releases are usually tags.

```bash
git tag v1.0
git push origin v1.0
```

A plain `git push` does not send this tag, so push it by name.

## Module 4: Pull requests and reviews

### 1. Asking the council

A `pull request` asks to merge one branch into another on GitHub. Others can read the changes and comment before anything reaches `main`. Push your branch first, then open the request.

```bash
git push -u origin timeline/apollo
gh pr create
```

`gh` is the GitHub CLI. The website has a button for the same thing. The real `gh pr create` also asks for a title and a description.

### 2. Reviews

A reviewer can comment, approve or request changes. To answer, commit on the same branch and push. The pull request updates by itself.

> **What to remember:** a requested change does not block merging by itself. It blocks only when the branch is protected by a rule that requires reviews.

### 3. Three ways to merge

A **merge commit** keeps every commit and adds one with two parents. **Squash and merge** turns the branch into one commit. **Rebase and merge** copies the commits onto `main` as new commits with new ids.

```diagram
{"n":"A:Pull request:0:1|B:Merge commit:1:0|C:Squash:1:1|D:Rebase:1:2","e":"A>B|A>C|A>D"}
```

### 4. After the merge

The merge happens on `origin`. Your local `main` does not change until you pull.

```bash
git switch main
git pull
```

> **Practise:** open the **Timeline lab** and pick **Face the council**. The reviewer there is scripted and only looks for unfinished `TODO` lines.

## Module 5: Your first workflow

### 1. A sentry that runs by itself

A `workflow` is a YAML file in `.github/workflows/`. When something happens in the repository, such as a push, GitHub runs it. In the story it is your sentry.

```yaml
name: Sentry
on:
  push:
    branches: [main]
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

To use it in your own repository, save it as `.github/workflows/ci.yml`. Your project needs a `package.json` with a `test` script.

### 2. Events, jobs and steps

`on` says which events start the run. Each entry under `jobs` runs on its own fresh machine, named by `runs-on`. A job's `steps` run in order, and a failing step stops the job.

```diagram
{"n":"A:!Push:0:0|B:Workflow:0:1|C:Job:0:2|D:Steps:0:3","e":"A>B|B>C|C>D"}
```

A step either `run`s a shell command or `uses` a ready-made action. The job starts without your code, so `actions/checkout` must fetch it first.

### 3. Jobs that wait

Jobs run side by side unless one `needs` another. If the needed job fails, the waiting job is skipped.

### 4. YAML is strict

Indentation gives the structure. Use spaces, never tabs, and put a colon after every key. A file that cannot be read starts no jobs.

> **What is simulated:** the **Timeline lab** runs only a few commands and actions, finishes instantly, and words errors differently from GitHub. Try the task **The sleeping sentry**.

## Module 6: Events and filters

### 1. What wakes a sentry

`on` lists the events a workflow listens for. `push` fires when commits or tags reach GitHub. `pull_request` fires when a pull request is opened, reopened or receives new commits. `workflow_dispatch` is a manual start.

### 2. Branch filters

Under `pull_request`, `branches` means the branch the request goes **into**, not the one it comes from.

```yaml
name: Gate
on:
  push:
    branches: [main, 'release/**']
  pull_request:
    branches: [main]
  workflow_dispatch:
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm test
```

`*` stops at a `/` and `**` does not. A later pattern starting with `!` takes branches back out. One event cannot use both `branches` and `branches-ignore`.

### 3. Path filters

`paths` runs the workflow only if a changed file matches. `paths-ignore` skips it only when every changed file matches. Tag pushes ignore path filters.

> **What to remember:** a workflow skipped by a filter reports nothing. If its check is required, it stays **Pending** and the merge is blocked.

### 4. Tags and branches

With only a `branches` filter, pushing a tag does not start the workflow. With only a `tags` filter, pushing a branch does not.

### 5. Starting by hand

A workflow with `workflow_dispatch` can be started from the website or with `gh workflow run ci.yml`. The file must be on the default branch.

> **Practise:** open the **Timeline lab** and pick **The silent sentry**.

## Module 7: Job graph and matrix

### 1. One job, many versions

A `matrix` runs the same job once for every value in a list. Two lists give every combination.

```yaml
name: Rota
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: [22, 24]
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: ${{ matrix.node }}
      - run: npm test
  report:
    needs: test
    if: ${{ always() }}
    runs-on: ubuntu-latest
    steps:
      - run: echo Tests ended with ${{ needs.test.result }}
```

`exclude` removes combinations and `include` adds values or extra jobs.

### 2. Fail fast

By default, one failing matrix job cancels the ones still queued or running. Set `fail-fast: false` to let them all finish.

> **What is simulated:** the lab runs matrix jobs one after another. GitHub usually runs them side by side, so which ones get cancelled can differ.

### 3. Conditions

A job or step with `if:` runs only when the condition is true. Without a status function, everything before it must also have succeeded. `failure()` runs after a failure, and `always()` runs either way.

### 4. Passing a value on

Each job starts fresh, so hand values over as outputs.

```text
steps:
  - id: pick
    run: echo "year=1969" >> "$GITHUB_OUTPUT"
```

The job lists it under `outputs:`, and a job that `needs` it reads `needs.<job>.outputs.year`.

> **Practise:** open the **Timeline lab** and pick **The watch rota**.

## Module 8: Artifacts and caching

### 1. Why the second job finds nothing

Each job on a GitHub-hosted runner starts on a fresh machine. Files made in one job are not there in the next.

### 2. Artifacts carry results

`upload-artifact` stores files with the run, and `download-artifact` fetches them in a later job.

```yaml
name: Ship
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm run build
      - uses: actions/upload-artifact@v7
        with:
          name: site
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/download-artifact@v8
        with:
          name: site
          path: dist
      - run: ./deploy.sh
```

Uploading the folder `dist` stores what is inside it, so download with `path: dist` to put it back. An artifact name can be used only once in a run. To copy this, your project needs a build script and your own `deploy.sh`.

### 3. Caches save time

A cache keeps things you could fetch again, such as downloaded packages.

```text
- uses: actions/cache@v6
  with:
    path: ~/.npm
    key: npm-${{ runner.os }}-${{ hashFiles('package-lock.json') }}
    restore-keys: npm-${{ runner.os }}-
```

An exact `key` match is a hit. Otherwise `restore-keys` can restore an older, close match. A new cache is saved only if the job succeeds.

### 4. Who can see a cache

A run can use caches from its own branch, the pull request's base branch and the default branch. It cannot use a sibling branch's cache.

> **What is simulated:** the lab has no `runner.os`, no home folder and no size limits. Try the task **Lost luggage**.

## Module 9: Secrets, permissions and security

### 1. Sealed scrolls

A `secret` is a value stored in repository settings, not in your files. A workflow reads it as `secrets.NAME`, and GitHub replaces the value with `***` in logs. Masking is a safety net, not a guarantee: a changed or encoded value may still show. Pull requests from forks do not receive your secrets.

```bash
gh secret set API_KEY --body demo-new-key
```

On your own computer, leave out `--body` so the value is asked for and stays out of your shell history.

### 2. When a secret leaks

**Revoke or replace it first.** Deleting the line, or even rewriting history, does not make a published key safe again. In the lab, setting a new value stands for making a new key at the service that issued it.

### 3. The token and its permissions

Each job gets a `GITHUB_TOKEN`. `permissions` says what it may do. Once you list any permission, the ones you leave out are set to none. Give the least that works.

```yaml
name: Seal
on:
  push:
    tags: ['v*']
permissions:
  contents: write
jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: gh release create "$TAG" --generate-notes
        env:
          GH_TOKEN: ${{ github.token }}
          TAG: ${{ github.ref_name }}
```

### 4. Do not paste outside text into scripts

A pull request title can be written by anyone. Putting it straight into `run` with `${{ }}` lets it run as a command. Pass it through `env` and quote the variable.

```text
- run: echo "$TITLE"
  env:
    TITLE: ${{ github.event.pull_request.title }}
```

### 5. Trusting actions

An action runs with your job's access. Pinning it to a full commit SHA means the code cannot change under you. A tag such as `v7` can be moved.

> **Practise:** the lab tasks **The sealed door** and **The spilled scroll**.

## Module 10: Required checks and branch protection

### 1. The gate

A workflow only reports. To make it stop a bad change, **protect** the branch: require a pull request and require named checks to pass. On GitHub this is under the repository settings, as a branch protection rule or a ruleset.

```diagram
{"n":"A:Pull request:0:0|B:Check test:0:1|C:!main:0:2","e":"A>B|B>C:passed"}
```

A required check is matched by the **job** name. With this workflow, require the check `test`.

```yaml
name: Gate
on:
  pull_request:
    branches: [main]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm test
```

### 2. Pending is not passing

If a whole workflow is skipped by a branch or path filter, its check is never reported. It stays **Pending** and the merge stays blocked. A job skipped by `if:` counts as passing, so be careful that a condition does not skip your only test.

### 3. More rules

You can require approving reviews, and you can require the branch to be up to date with `main` before merging. Rules can have people who are allowed to bypass them, so check that setting on your repository.

> **What is simulated:** the lab command `protect` stands for the settings page. It is not a real Git or GitHub command. Try the task **The gate that never opens**.

## Module 11: Reusable workflows and composite actions

### 1. Write the orders once

When two workflows repeat the same work, share it. A **reusable workflow** shares whole jobs. A **composite action** shares a group of steps.

### 2. A reusable workflow

It listens for `workflow_call` and declares its inputs. Save this as `.github/workflows/checks.yml`.

```yaml
name: Checks
on:
  workflow_call:
    inputs:
      node:
        required: true
        type: string
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: ${{ inputs.node }}
      - run: npm test
```

A job calls it with `uses`. That job has no `runs-on` and no `steps` of its own.

```yaml
name: CI
on: push
jobs:
  check:
    uses: ./.github/workflows/checks.yml
    with:
      node: '24'
```

Secrets are not passed on unless you give them under `secrets:` or write `secrets: inherit`. The check is then named `check / test`.

### 3. A composite action

Save this as `.github/actions/greet/action.yml`. Every `run` step in it must name a `shell`.

```text
name: Greet
inputs:
  who:
    default: Keeper
runs:
  using: composite
  steps:
    - run: echo hello ${{ inputs.who }}
      shell: bash
```

A step uses it with `uses: ./.github/actions/greet`, after checking out the code.

> **Practise:** open the **Timeline lab** and pick **Standing orders**.

## Module 12: Environments, releases and rollback

### 1. Sealing an age

A release marks a version, usually with a tag such as `v1.0`. A workflow can start when the tag is pushed.

```yaml
name: Publish
on:
  push:
    tags: ['v*']
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/checkout@v7
      - run: ./release.sh
```

To copy this, add your own `release.sh`.

### 2. Environments

An `environment` names a place you deploy to. In the repository settings it can require a reviewer, add a wait timer, limit which branches or tags may deploy, and hold its own secrets. A job waits until the rules pass.

> **Check your plan:** on GitHub Free, Pro and Team, required reviewers and wait timers work only for public repositories.

### 3. Rolling back

When a release is bad, ship a good one. `git revert` the bad commit, push, and let the workflow deploy again. History shows what happened. Changes to stored data may need their own repair, because reverting code does not undo them.

```bash
git revert HEAD
```

### 4. One deployment at a time

Two quick pushes can deploy in the wrong order. `concurrency` groups runs so that only one of a group runs at a time.

```text
concurrency:
  group: production
```

> **What is simulated:** `environment` and `approve` are lab-only commands for the settings page and the review button. Concurrency is not simulated. Try **Bad release, roll back**.

## Module 13: The release week

### 1. A week on watch

This final module puts the parts together. The routine is the one many teams follow: branch, pull request, checks, merge, deploy, release, and roll back when needed.

```diagram
{"n":"A:Branch:0:0|B:Pull request:0:1|C:Checks:0:2|D:!Merge:1:2|E:Deploy:1:1|F:Release:1:0","e":"A>B|B>C|C>D|D>E|E>F"}
```

### 2. Your task

Open the **Timeline lab** and pick **Final: the release week**. `main` requires the `test` check, and production waits for your approval. The checklist ticks each day as you finish it.

### 3. Taking it to GitHub

Use the workflows from Modules 5 to 12 in a practice repository of your own. Then set the branch rules and the environment in the repository settings, which the lab only imitates.

> **What is simulated:** the whole lab. Real runs take time, can cost money, and fail for reasons a pretend runner never will.

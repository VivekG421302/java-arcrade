import { run } from './git'
import { ancestors, emptyRepo, headFiles, headId, type Repo } from './repo'

export interface Task { id: string; title: string; goal: string; hint: string; setup: string[]; solution: string[]; done: (r: Repo) => boolean }

const start = ['echo "moonLanding = 1969" > events.txt', 'git add .', 'git commit -m "Start the Archive"']
export const build = (lines: string[]) => lines.reduce((r, l) => run(r, l).repo, emptyRepo())
const merged = (r: Repo, b: string) => !!r.branches[b] && ancestors(r, r.branches.main).has(r.branches[b])
const conflictSetup = [...start, 'git switch -c apollo', 'echo "moonLanding = 1969 July" > events.txt', 'git commit -am "Add month"', 'git switch main', 'echo "moonLanding = 1969 NASA" > events.txt', 'git commit -am "Add agency"']

const add = (file: string, msg: string) => [`echo "${msg}" >> ${file}.txt`, 'git add .', `git commit -m "${msg}"`]
const demo = [
  ...start,
  'git switch -c feature/ui', ...add('ui', 'Draw the map'), ...add('ui', 'Add labels'),
  'git switch main', ...add('log', 'Log an entry'), 'git merge --no-ff feature/ui',
  'git switch -c fix/auth', ...add('auth', 'Check the seal'), ...add('auth', 'Lock the gate'),
  'git switch main', ...add('log', 'Note the age'), 'git merge --no-ff fix/auth',
  'git switch -c feature/api', ...add('api', 'Open the Archive'),
  'git switch main', ...add('log', 'Another entry'),
]

const sentry = [
  'echo {} > package.json', 'echo "moonLanding = 1969" > tests/history.test.txt',
  `echo "name: Sentry
on:
  push:
    branches: [main]
jobs:
  test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm test" > .github/workflows/ci.yml`,
]

const gate = (branch: string) => `echo "name: Sentry
on:
  pull_request:
    branches: [${branch}]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm test" > .github/workflows/ci.yml`
const year = (y: number) => `echo "moonLanding = ${y}" > events.txt`

const rota = (versions: string, extra = '') => `echo "name: Rota
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: ${versions}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: \${{ matrix.node }}
      - run: npm test${extra}" > .github/workflows/ci.yml`
const report = `
  report:
    needs: test
    if: \${{ always() }}
    runs-on: ubuntu-latest
    steps:
      - run: echo Tests ended with \${{ needs.test.result }}`

const ship = (save: string, load: string) => `echo "name: Ship
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm run build${save}
  deploy:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7${load}
      - run: ./deploy.sh" > .github/workflows/ci.yml`
const save = `
      - uses: actions/upload-artifact@v7
        with:
          name: site
          path: dist`
const load = `
      - uses: actions/download-artifact@v8
        with:
          name: site
          path: dist`

const releaseFlow = (level: string) => `echo "name: Seal
on: push
permissions:
  contents: ${level}
jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: gh release create v1.0
        env:
          GH_TOKEN: \${{ github.token }}" > .github/workflows/ci.yml`
const notify = (key: string) => `echo "name: Herald
on: push
jobs:
  tell:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: ./notify.sh
        env:
          API_KEY: ${key}" > .github/workflows/ci.yml`

const guard = (filter: string) => `echo "name: Gate
on:
  pull_request:
    branches: [main]${filter}
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm test" > .github/workflows/ci.yml`

const checks = `echo "name: Checks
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
          node-version: \${{ inputs.node }}
      - run: npm test" > .github/workflows/checks.yml`
const caller = (extra: string) => `echo "name: CI
on: push
jobs:
  check:
    uses: ./.github/workflows/checks.yml${extra}" > .github/workflows/ci.yml`

const ship2 = `echo "name: Release
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/checkout@v7
      - run: ./release.sh" > .github/workflows/ci.yml`

export const TASKS: Task[] = [
  { id: 'rollback', title: 'Bad release, roll back', goal: 'Production shows the wrong year. Cancel the bad commit without rewriting history, push, approve the deployment, and check production.', hint: 'git revert HEAD, git push, then approve the waiting run.',
    setup: [...start, 'echo ship > release.sh', ship2, 'git add .', 'git commit -m "Add the release"', 'environment production --reviewers', 'git push -u origin main', 'approve 1', year(1968), 'git commit -am "Change the year"', 'git push', 'approve 2'],
    solution: ['git revert HEAD', 'git push', 'approve 3'],
    done: (r) => r.deployments?.[r.deployments.length - 1]?.content === 'deployed: moonLanding = 1969' && !!r.environments?.production && r.commits[r.origin.branches.main].message.startsWith('Revert') },
  { id: 'orders', title: 'Standing orders', goal: 'ci.yml calls the shared checks workflow, but the run is invalid. Call it correctly and get a green run.', hint: 'Read the error. checks.yml requires an input named node. Pass it with with:.',
    setup: [...start, 'echo {} > package.json', checks, caller(''), 'git add .', 'git commit -m "Write standing orders"', 'git push -u origin main'],
    solution: [caller('\n    with:\n      node: 24'), 'git commit -am "Pass the version"', 'git push'],
    done: (r) => { const x = r.runs?.[r.runs.length - 1]; return x?.status === 'success' && x.jobs.some((j) => j.name === 'check / test' && j.log.includes('$ npm test')) } },
  { id: 'gate', title: 'The gate that never opens', goal: 'main requires the check "test", but this pull request waits for it forever. Get it merged without removing the rule.', hint: 'The workflow has a path filter, and this change is outside it, so the check is never reported.',
    setup: [...start, 'echo {} > package.json', 'echo "moonLanding = 1969" > tests/history.test.txt', guard("\n    paths: ['src/**']"), 'git add .', 'git commit -m "Build the gate"', 'git push -u origin main', 'protect --require-pr --check test', 'git switch -c apollo', 'echo "apollo11 = crewed" >> events.txt', 'git commit -am "Add crew"', 'git push -u origin apollo', 'gh pr create'],
    solution: [guard(''), 'git commit -am "Always check"', 'git push', 'gh pr merge 1 --merge'],
    done: (r) => r.prs?.[0]?.state === 'merged' && !!r.protection?.checks.includes('test') },
  { id: 'door', title: 'The sealed door', goal: 'The release job is refused. Give it just the permission it needs and get v1.0 released.', hint: 'Creating a release needs contents: write.',
    setup: [...start, releaseFlow('read'), 'git add .', 'git commit -m "Seal the age"', 'git push -u origin main'],
    solution: [releaseFlow('write'), 'git commit -am "Allow the release"', 'git push'],
    done: (r) => !!r.releases?.includes('v1.0') && /contents: write/.test(headFiles(r)['.github/workflows/ci.yml'] ?? '') },
  { id: 'leak', title: 'The spilled scroll', goal: 'A key is written into the workflow. Replace it with a new key, store it as the secret API_KEY, use the secret, and get a green run.', hint: 'Old commits keep the old key, so change the key first: gh secret set API_KEY --body demo-new-key. Then use ${{ secrets.API_KEY }}.',
    setup: [...start, 'echo tell > notify.sh', notify('demo-old-key'), 'git add .', 'git commit -m "Add the herald"', 'git push -u origin main'],
    solution: ['gh secret set API_KEY --body demo-new-key', notify('\\${{ secrets.API_KEY }}'), 'git commit -am "Use the secret"', 'git push'],
    done: (r) => { const x = r.runs?.[r.runs.length - 1]; const key = r.secrets?.API_KEY; return !!key && key !== 'demo-old-key' && x?.status === 'success' && x.jobs.some((j) => j.log.includes('notifying with key ***')) && !Object.values(headFiles(r)).some((f) => f.includes('demo-old-key') || f.includes(key)) } },
  { id: 'luggage', title: 'Lost luggage', goal: 'The build job makes dist/site.txt, but deploy cannot find it. Carry it across and get a green run.', hint: 'Each job has its own machine. Upload dist in build, download it into dist in deploy.',
    setup: [...start, 'echo {} > package.json', 'echo publish > deploy.sh', ship('', ''), 'git add .', 'git commit -m "Ship it"', 'git push -u origin main'],
    solution: [ship(save, load), 'git commit -am "Carry the build"', 'git push'],
    done: (r) => { const x = r.runs?.[r.runs.length - 1]; return x?.status === 'success' && x.jobs.some((j) => j.name === 'deploy' && j.log.includes('✓ deployed (pretend)')) && x.jobs.some((j) => j.log.includes('$ npm run build')) } },
  { id: 'rota', title: 'The watch rota', goal: 'This project no longer supports Node 20. Get a green run that tests Node 22 and 24, and add a job called report that runs after test even when test fails.', hint: 'Change the matrix list. report needs test, and if: with always().',
    setup: [...start, `echo '{"engines":{"node":">=22"}}' > package.json`, rota('[20, 22, 24]'), 'git add .', 'git commit -m "Set the rota"', 'git push -u origin main'],
    solution: [rota('[22, 24]', report), 'git commit -am "Fix the rota"', 'git push'],
    done: (r) => { const x = r.runs?.[r.runs.length - 1]; const wf = headFiles(r)['.github/workflows/ci.yml'] ?? ''; return x?.status === 'success' && ['test (22)', 'test (24)'].every((n) => x.jobs.some((j) => j.name === n)) && x.jobs.some((j) => j.name === 'report' && !!j.needs?.includes('test')) && /always\(\)/.test(wf) } },
  { id: 'silent', title: 'The silent sentry', goal: 'The pull request for apollo gets no checks. Wake the sentry, fix what it finds, and merge.', hint: 'Look at branches under pull_request. It names the branch the pull request goes into.',
    setup: [...start, 'echo {} > package.json', 'echo "moonLanding = 1969" > tests/history.test.txt', gate('master'), 'git add .', 'git commit -m "Post a sentry"', 'git push -u origin main', 'git switch -c apollo', year(1968), 'git commit -am "Move the landing"', 'git push -u origin apollo', 'gh pr create'],
    solution: [gate('main'), 'git commit -am "Wake the sentry"', 'git push', year(1969), 'git commit -am "Fix the year"', 'git push', 'gh pr merge 1 --merge'],
    done: (r) => r.prs?.[0]?.state === 'merged' && !!r.runs?.some((x) => x.event === 'pull_request' && x.status === 'success' && x.jobs.some((j) => j.log.includes('$ npm test'))) && r.commits[r.origin.branches.main].files['events.txt'] === 'moonLanding = 1969\n' && r.commits[r.origin.branches.main].files['tests/history.test.txt'] === 'moonLanding = 1969\n' },
  { id: 'yaml', title: 'The sleeping sentry', goal: 'The workflow on main is broken. Fix it, commit and push, and get a green run.', hint: 'Read the error in Workflow runs. Look at the line with the job name.',
    setup: [...start, ...sentry, 'git add .', 'git commit -m "Post a sentry"', 'git push -u origin main'],
    solution: [`echo "name: Sentry
on:
  push:
    branches: [main]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm test" > .github/workflows/ci.yml`, 'git commit -am "Fix the sentry"', 'git push'],
    done: (r) => { const x = r.runs?.[r.runs.length - 1]; return x?.status === 'success' && x.branch === 'main' && x.jobs.some((j) => j.log.includes('$ npm test')) && headFiles(r)['tests/history.test.txt'] === 'moonLanding = 1969\n' } },
  { id: 'pr', title: 'Face the council', goal: 'Open a pull request for apollo, get it approved, merge it, then update your local main.', hint: 'Open it, request a review, finish the TODO line, commit, push, request the review again.',
    setup: [...start, 'git push -u origin main', 'git switch -c apollo', 'echo "apollo11 = TODO" >> events.txt', 'git commit -am "Add Apollo 11"', 'git push -u origin apollo'],
    solution: ['gh pr create', 'gh pr edit 1 --add-reviewer keeper', 'echo "moonLanding = 1969" > events.txt', 'git commit -am "Finish"', 'git push', 'gh pr edit 1 --add-reviewer keeper', 'gh pr merge 1 --squash', 'git switch main', 'git pull'],
    done: (r) => !!r.prs?.some((p) => p.state === 'merged' && p.review === 'approved') && r.branches.main === r.origin.branches.main && !(headFiles(r)['events.txt'] ?? 'TODO').includes('TODO') },
  { id: 'free', title: 'Free sandbox', goal: 'Try anything. Nothing here can break.', hint: 'Make a branch, commit on it, then merge it.', setup: demo, solution: [], done: () => false },
  { id: 'branch', title: 'Open a timeline', goal: 'Create a branch called apollo and commit on it. Leave main unchanged.', hint: 'git switch -c apollo, change a file, commit.', setup: start,
    solution: ['git switch -c apollo', 'echo crew >> events.txt', 'git commit -am "Crew"'],
    done: (r) => !!r.branches.apollo && r.branches.apollo !== r.branches.main && ancestors(r, r.branches.apollo).has(r.branches.main) && Object.keys(r.commits).length > 1 && ancestors(r, r.branches.main).size === 1 },
  { id: 'conflict', title: 'Two timelines collide', goal: 'Merge apollo into main. Keep both the month and the agency.', hint: 'git merge apollo, fix events.txt, git add it, then git commit.', setup: conflictSetup,
    solution: ['git merge apollo', 'echo "moonLanding = 1969 July NASA" > events.txt', 'git add events.txt', 'git commit -m "Join"'],
    done: (r) => { const f = headFiles(r)['events.txt'] ?? ''; return r.head.branch === 'main' && !r.pending && merged(r, 'apollo') && /July/.test(f) && /NASA/.test(f) && !/<<<<|>>>>/.test(f) } },
  { id: 'revert', title: 'Mend a shared timeline', goal: 'The last commit on main is wrong. Cancel it without rewriting history.', hint: 'Use git revert, not reset.', setup: [...start, 'echo "moonLanding = 1968" > events.txt', 'git commit -am "Wrong year"'],
    solution: ['git revert HEAD'],
    done: (r) => headFiles(r)['events.txt'] === 'moonLanding = 1969\n' && !!headId(r) && [...ancestors(r, r.branches.main)].some((i) => r.commits[i].message === 'Wrong year') && r.commits[r.branches.main].message.startsWith('Revert') },
]

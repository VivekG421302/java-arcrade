// Stage 7: CI/CD Pipelines (a GitHub-Actions-style pipeline). Source: spec sections 7A-7D.
// The "run viewer" is the real `gh run view` in the terminal; the pipeline file is a real workflow YAML that the simulator parses and runs.
import type { ChaosIncident, CourseStage, InteractiveLab, PlaygroundSpec, TopologyNode } from '../types'
import { LOCAL_FS, REMOTE_FS } from './stage1'
import { validateStage } from './validate'
import { DEPLOY_YML, HEALTH_BROKEN, HEALTH_OK, PROMO_OK, PROD_COMPOSE_PINNED, TEST_FAIL, TEST_OK } from '../engine/stage7world'

const SSH_RX = '^ssh\\s+(-i\\s+\\S+\\s+)?ubuntu@(203\\.0\\.113\\.10|shop\\.example\\.com)\\s*$'
const out = (...args: string[]) => ({ kind: 'output-contains-all' as const, args })
const fact = (path: string, expected: string | number | boolean) => ({ kind: 'state-equals' as const, pattern: `x.d.${path}`, expected })
const rx = (s: string) => ({ kind: 'regex' as const, pattern: s })
const PUSH = (msg: string) => `git add . && git commit -m "${msg}" && git push`
const INFO = 'curl -s http://shop.example.com/actuator/info'
const TEST_PATH = 'src/test/java/com/shop/OrderServiceTest.java'
const HEALTH_PATH = 'src/main/java/com/shop/web/HealthController.java'
const PROMO_PATH = 'src/main/java/com/shop/web/PromoController.java'

// ---------- playground ----------
// Node ids stay the same as in earlier stages so the badges derive from the world: from Stage 7 on they come from the pipeline and production.

export const TOPOLOGY_NODES_7: TopologyNode[] = [
  { id: 'laptop', name: 'Your laptop (git push)', kind: 'laptop', x: 8, y: 45, edges: [{ to: 'systemd', protocol: 'SSH', port: 22, label: 'git push' }] },
  { id: 'systemd', name: 'Pipeline (GitHub Actions)', kind: 'ci', x: 33, y: 45, edges: [{ to: 'nginx', protocol: 'HTTPS', port: 443, label: 'docker push' }] },
  { id: 'nginx', name: 'Image registry', kind: 'registry', x: 58, y: 45, edges: [{ to: 'app', protocol: 'HTTPS', port: 443, label: 'docker pull + deploy' }] },
  { id: 'app', name: 'Production (compose stack)', kind: 'app', x: 83, y: 45, edges: [] },
  { id: 'customer', name: 'Customer browser', kind: 'laptop', x: 83, y: 10, edges: [{ to: 'app', protocol: 'HTTP', port: 80, label: 'HTTP :80' }] },
]

export const PLAYGROUND_STAGE7: PlaygroundSpec = {
  layout: 'split-vertical',
  terminal: { shell: 'bash', supportedCommands: ['everything from Stages 1 to 6', 'git add / commit / push / status / log / diff', 'gh run list / view / rerun', 'gh secret set / list / delete', 'curl http://shop.example.com/actuator/info', 'nano'], filesystem: LOCAL_FS, remoteFilesystem: REMOTE_FS, editor: 'nano' },
  topology: { nodes: TOPOLOGY_NODES_7, showHealthBadges: true },
  rescueConsole: true,
}

// ---------- labs ----------

export const LABS_7: InteractiveLab[] = [
  {
    id: 'lab-7-1', title: 'Lab 7.1 — The automated airport security: a pipeline from git push to production', environment: 'terminal', estimatedMinutes: 35,
    objective: 'Write a pipeline that tests, scans, builds and deploys every push, give it its keys (secrets), watch a failing test stop everything after it, and watch a failing smoke test roll production back by itself.',
    steps: [
      { instruction: 'You work on your laptop, in the shop project. Write the pipeline file. Four stations in a row (test, scan, build, deploy), each one needs the one before it. Paste, Ctrl+O, Ctrl+X.', command: 'nano .github/workflows/deploy.yml', snippet: { title: '.github/workflows/deploy.yml', text: DEPLOY_YML }, validation: fact('workflowOk', true), hintAfterAttempts: 2, hintText: 'Paste the whole snippet. It has four jobs (test, scan, build, deploy) with needs: between them.' },
      { instruction: 'The pipeline logs in to the image registry and to the server, and those keys must never sit in the file. Store them as repository secrets: first the registry user and token.', command: 'gh secret set REGISTRY_USER --body ci-bot\ngh secret set REGISTRY_TOKEN --body tok-s3cr3t-value', validation: fact('secretCount', 2), hintAfterAttempts: 2, hintText: 'gh secret set NAME --body VALUE, once per secret.' },
      { instruction: 'Then the address of the production server and the key to log in to it.', command: 'gh secret set PROD_HOST --body 203.0.113.10\ngh secret set PROD_SSH_KEY --body "-----BEGIN OPENSSH PRIVATE KEY-----"', validation: fact('secretsOk', true), hintAfterAttempts: 2, hintText: 'PROD_HOST and PROD_SSH_KEY.' },
      { instruction: 'List the secrets. You see their names, never their values.', command: 'gh secret list', expectedOutput: 'REGISTRY_USER, REGISTRY_TOKEN, PROD_HOST, PROD_SSH_KEY', validation: out('REGISTRY_TOKEN'), hintAfterAttempts: 2, hintText: 'gh secret list' },
      { instruction: 'Look at what production runs today. The sha is the commit the running image was built from.', command: INFO, expectedOutput: '{"git":{"sha":"a1b2c3d"}, ...}', validation: out('a1b2c3d'), hintAfterAttempts: 2, hintText: INFO },
      { instruction: 'Commit the pipeline and push. The push is the button: the pipeline starts by itself.', command: PUSH('ci: add pipeline'), expectedOutput: 'workflow "deploy" run #1 completed', validation: fact('runCount', 1), hintAfterAttempts: 2, hintText: 'git add . && git commit -m "ci: add pipeline" && git push' },
      { instruction: 'Open the run. Every station should be green.', command: 'gh run view 1', expectedOutput: '✓ test  ✓ scan  ✓ build  ✓ deploy', validation: out('✓ deploy'), hintAfterAttempts: 2, hintText: 'gh run view 1' },
      { instruction: 'Production now runs the commit you just pushed, under a tag made of its sha. Look again.', command: INFO, expectedOutput: '{"git":{"sha":"<the new sha>"}, ...}', validation: out('"sha"'), hintAfterAttempts: 2, hintText: INFO },
      { instruction: 'Now break something on purpose. A test that can never pass: replace the test file with this one.', command: `nano ${TEST_PATH}`, snippet: { title: TEST_PATH, text: TEST_FAIL }, validation: fact('testFails', true), hintAfterAttempts: 2, hintText: 'Paste the snippet over the whole file (it contains assertTrue(false)).' },
      { instruction: 'Push the broken test.', command: PUSH('Add failing test'), expectedOutput: 'workflow "deploy" run #2 failed', validation: fact('lastRun', 'failure'), hintAfterAttempts: 2, hintText: 'git add . && git commit -m "Add failing test" && git push' },
      { instruction: 'See how far it got.', command: 'gh run view 2', expectedOutput: 'X test, then scan, build and deploy skipped', validation: out('X test', 'skipped'), hintAfterAttempts: 2, hintText: 'gh run view 2. A station that fails stops the line: nothing after it runs.' },
      { instruction: 'Read why the test failed.', command: 'gh run view 2 --log-failed', expectedOutput: '... Tests run: 14, Failures: 1 ... BUILD FAILURE', validation: out('Failures: 1'), hintAfterAttempts: 2, hintText: 'gh run view 2 --log-failed' },
      { instruction: 'Customers never noticed. Production still runs the previous commit.', command: INFO, expectedOutput: '{"git":{"sha":"<the same as before>"}, ...}', validation: out('"sha"'), hintAfterAttempts: 2, hintText: INFO },
      { instruction: 'Fix the test: put the good test file back.', command: `nano ${TEST_PATH}`, snippet: { title: TEST_PATH, text: TEST_OK }, validation: fact('testFails', false), hintAfterAttempts: 2, hintText: 'Paste the passing test over the whole file.' },
      { instruction: 'Push the fix.', command: PUSH('Fix the test'), expectedOutput: 'workflow "deploy" run #3 completed', validation: fact('runCount', 3), hintAfterAttempts: 2, hintText: 'git add . && git commit -m "Fix the test" && git push' },
      { instruction: 'Production moved to the fixed commit.', command: INFO, expectedOutput: '{"git":{"sha":"<a new sha>"}, ...}', validation: out('"sha"'), hintAfterAttempts: 2, hintText: INFO },
      { instruction: 'Second experiment. A change that compiles, passes the tests and still breaks the shop: the health endpoint now answers 503.', command: `nano ${HEALTH_PATH}`, snippet: { title: HEALTH_PATH, text: HEALTH_BROKEN }, validation: fact('healthBroken', true), hintAfterAttempts: 2, hintText: 'Paste the snippet over the whole file.' },
      { instruction: 'Push it.', command: PUSH('Refactor health endpoint'), expectedOutput: 'workflow "deploy" run #4 failed', validation: fact('runCount', 4), hintAfterAttempts: 2, hintText: 'git add . && git commit -m "Refactor health endpoint" && git push' },
      { instruction: 'The tests were green, so what failed? Read the log.', command: 'gh run view 4 --log-failed', expectedOutput: '... SMOKE TEST FAILED — rolling back', validation: out('SMOKE TEST FAILED — rolling back'), hintAfterAttempts: 2, hintText: 'The last station asks the live site for its health page and puts the previous version back if it is not 200.' },
      { instruction: 'And production is fine, because the pipeline rolled it back by itself.', command: 'curl -s http://shop.example.com/api/health', expectedOutput: '{"status":"UP"}', validation: out('UP'), hintAfterAttempts: 2, hintText: 'curl -s http://shop.example.com/api/health' },
      { instruction: 'Put the good health endpoint back.', command: `nano ${HEALTH_PATH}`, snippet: { title: HEALTH_PATH, text: HEALTH_OK }, validation: fact('healthBroken', false), hintAfterAttempts: 2, hintText: 'Paste the original file over the broken one.' },
      { instruction: 'Push once more.', command: PUSH('Restore health endpoint'), expectedOutput: 'workflow "deploy" run #5 completed', validation: fact('runCount', 5), hintAfterAttempts: 2, hintText: 'git add . && git commit -m "Restore health endpoint" && git push' },
      { instruction: 'The whole story at a glance.', command: 'gh run list', expectedOutput: '✓ Restore health endpoint, X Refactor health endpoint, ✓ Fix the test, X Add failing test, ✓ ci: add pipeline', validation: out('✓', 'X'), hintAfterAttempts: 2, hintText: 'gh run list' },
    ],
  },
]

// ---------- chaos labs ----------

export const CHAOS_7: ChaosIncident[] = [
  {
    id: 'chaos-7-1', title: 'The Delivery Truck Has No Keys', injectionScript: 'missingSecrets()',
    symptom: 'The pipeline was pushed and went red at once. The build job cannot log in to the image registry.',
    imagineAnalogy: 'The robot delivery truck is built and fuelled, but nobody gave it the keys to the loading dock. It idles at the gate and the whole line behind it stops.',
    diagnosticTrail: [
      { instruction: 'Look at the runs.', command: 'gh run list', validation: out('X', 'ci: add pipeline'), hintAfterAttempts: 2, hintText: 'gh run list' },
      { instruction: 'Open the failed run and read the reason.', command: 'gh run view 1 --log-failed', validation: out('Username and password required'), hintAfterAttempts: 2, hintText: 'gh run view 1 --log-failed' },
      { instruction: 'What keys does the repository hold?', command: 'gh secret list', validation: out('NAME'), hintAfterAttempts: 2, hintText: 'gh secret list. An empty list means the pipeline has no keys.' },
    ],
    exactFix: [
      { instruction: 'Give the pipeline its four keys: the registry user, the registry token, the server address and the server key.', command: 'gh secret set REGISTRY_USER --body ci-bot\ngh secret set REGISTRY_TOKEN --body tok-s3cr3t-value\ngh secret set PROD_HOST --body 203.0.113.10\ngh secret set PROD_SSH_KEY --body "-----BEGIN OPENSSH PRIVATE KEY-----"', validation: fact('secretsOk', true), hintAfterAttempts: 2, hintText: 'Four gh secret set commands: REGISTRY_USER, REGISTRY_TOKEN, PROD_HOST, PROD_SSH_KEY.' },
      { instruction: 'Run the same commit again, no new push needed.', command: 'gh run rerun 1', validation: fact('lastRun', 'success'), hintAfterAttempts: 2, hintText: 'gh run rerun 1' },
      { instruction: 'Production runs the commit now.', command: INFO, validation: out('"sha"'), hintAfterAttempts: 2, hintText: INFO },
    ],
    lesson: 'A pipeline needs keys, and the keys live in the repository secrets, never in the file. gh secret list shows the names; a red run with "Username and password required" means one of them is missing.',
    relatedScenarios: [],
  },
  {
    id: 'chaos-7-2', title: 'The Express Lane Always Says Latest', injectionScript: 'staleLatest()',
    symptom: 'The pipeline is green and you pushed a new promo code, but customers still see the old behaviour. Production runs old code.',
    imagineAnalogy: 'Every package in the express lane is stamped "latest". The delivery robot sees a package stamped "latest" is already on the shelf, so it does not fetch the new one that has the same stamp.',
    diagnosticTrail: [
      { instruction: 'What does production say it runs?', command: INFO, validation: out('a1b2c3d'), hintAfterAttempts: 2, hintText: INFO },
      { instruction: 'What did you push last?', command: 'git log --oneline', validation: out('New promo code'), hintAfterAttempts: 2, hintText: 'git log --oneline. The newest commit should be the promo code.' },
      { instruction: 'Log in to the server and look at the compose file.', command: 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10', validation: rx(SSH_RX), hintAfterAttempts: 2, hintText: 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10' },
      { instruction: 'Which image does the app service use?', command: 'cd shop-app && docker compose config | grep image', validation: out('shop:latest'), hintAfterAttempts: 2, hintText: 'cd shop-app && docker compose config | grep image' },
      { instruction: 'How old is the image the server holds under that name?', command: 'docker images', validation: out('latest'), hintAfterAttempts: 2, hintText: 'docker images. The image under the tag latest is older than your push.' },
    ],
    exactFix: [
      { instruction: 'Make the server follow a tag the pipeline chooses (IMAGE_TAG) and pull before it starts.', command: 'nano docker-compose.yml', snippet: { title: 'docker-compose.yml (server)', text: PROD_COMPOSE_PINNED }, validation: fact('pullPolicyAlways', true), hintAfterAttempts: 2, hintText: 'The app service image becomes registry.example.com/shop:${IMAGE_TAG:-1.0.0-baseline} and gets pull_policy: always.' },
      { instruction: 'Back to your laptop.', command: 'exit', validation: rx('^exit\\s*$'), hintAfterAttempts: 2, hintText: 'exit' },
      { instruction: 'Put the pipeline back to unique tags made of the commit sha (the original pipeline file).', command: 'nano .github/workflows/deploy.yml', snippet: { title: '.github/workflows/deploy.yml', text: DEPLOY_YML }, validation: fact('workflowPinned', true), hintAfterAttempts: 2, hintText: 'Paste the original pipeline: the tag is 1.0.0-<short commit sha>, and the deploy step pulls it.' },
      { instruction: 'Push the change. The pipeline builds, tags with the sha, and the server pulls exactly that tag.', command: PUSH('Pin image tags to the commit'), validation: fact('prodMatchesHead', true), hintAfterAttempts: 2, hintText: 'git add . && git commit -m "Pin image tags to the commit" && git push' },
      { instruction: 'Production shows the new sha.', command: INFO, validation: out('"sha"'), hintAfterAttempts: 2, hintText: INFO },
    ],
    lesson: 'Never deploy a moving tag like latest. Tag every image with the commit that built it, pass that exact tag to the server, and let compose pull it. Then "what is running?" has one answer.',
    relatedScenarios: [],
  },
  {
    id: 'chaos-7-3', title: 'The Customs Officer Caught the Bad Package', injectionScript: 'brokenRelease()',
    symptom: 'The latest push went red at the very last step. Production is still alive, but your change is not live. The log mentions an error.',
    imagineAnalogy: 'The airport has a last smoke detector at the boarding gate. It sniffed smoke from your new package and sent it back automatically: nobody boarded, and the plane that is flying is the old one.',
    diagnosticTrail: [
      { instruction: 'Look at the runs.', command: 'gh run list', validation: out('X', 'Add promo banner'), hintAfterAttempts: 2, hintText: 'gh run list' },
      { instruction: 'Why did run 2 fail?', command: 'gh run view 2 --log-failed', validation: out('NullPointerException'), hintAfterAttempts: 2, hintText: 'gh run view 2 --log-failed. Find the line with the exception and the file name with its line number.' },
      { instruction: 'Is production hurt?', command: INFO, validation: out('"sha"'), hintAfterAttempts: 2, hintText: INFO + '. It answers, with the previous commit.' },
    ],
    exactFix: [
      { instruction: 'The stack trace points at PromoController.java:27: a value that is null gets used. Put the corrected file in place.', command: `nano ${PROMO_PATH}`, snippet: { title: PROMO_PATH, text: PROMO_OK }, validation: fact('npeBug', false), hintAfterAttempts: 2, hintText: 'Paste the corrected PromoController: code now has a value.' },
      { instruction: 'Push the fix.', command: PUSH('Fix promo NPE'), validation: fact('prodMatchesHead', true), hintAfterAttempts: 2, hintText: 'git add . && git commit -m "Fix promo NPE" && git push' },
      { instruction: 'The pipeline should be green again.', command: 'gh run list', validation: out('✓', 'Fix promo NPE'), hintAfterAttempts: 2, hintText: 'gh run list' },
    ],
    lesson: 'A smoke test after the deploy is the last safety net: it checks the live site, and a rollback turns a bad release into a red run instead of an outage. Read the failed log first: it already names the file and the line.',
    relatedScenarios: [],
  },
]

// ---------- the stage ----------

export const STAGE_7: CourseStage = {
  id: 'stage-7-cicd', number: 7, title: 'CI/CD Pipelines', eraName: 'The Automated Airport Security',
  imagineCard: {
    headline: 'The Automated Airport Security',
    analogy: [
      'Imagine your factory ships goods by air, and every package must pass an automated airport before it boards.',
      'A commit is a package arriving at the terminal. Station one is the ticket check (the tests): is the package what it claims to be? Station two is the X-ray (the security scan): is anything dangerous inside? Station three is the packing counter (the build): the package gets sealed and stamped with a unique tag made from the commit, never just "latest". Station four is the boarding gate (the deploy): the package goes onto the plane (production).',
      'If one station says no, the line stops and nothing behind it moves. A failing test means no package is built; the plane in the air is untouched.',
      'At the gate stands a last smoke detector (the smoke test). It asks the plane that just landed: "are you alive?" If the answer is no, the airport puts the previous plane back by itself, before any passenger notices.',
      'The keys to the packing counter and the boarding gate are not written on the packages. They sit in a safe called secrets: names are visible, values never are.',
    ].join('\n\n'),
    mappingTable: {
      id: 'stage7-imagine-map', title: 'The airport, translated', columns: ['Concept', 'In the Analogy'],
      rows: [
        ['git push', 'A package arrives at the terminal'],
        ['The pipeline (workflow file)', 'The automated airport: stations in a fixed order'],
        ['Tests, security scan', 'Ticket check and X-ray'],
        ['Build and tag with the commit sha', 'Sealing the package and stamping a unique label'],
        ['Registry', 'The warehouse of sealed packages'],
        ['Deploy step (ssh)', 'Loading the package onto the plane'],
        ['Smoke test + rollback', 'The last smoke detector, and the previous plane put back'],
        ['Secrets', 'The key safe: names visible, values never'],
        ['A failed run', 'The line stopped at one station; everything behind it skipped'],
      ],
    },
    illustrationPrompt: 'Warm flat illustration of an airport baggage line seen from the side. Packages move on a belt through four glowing gates labelled test, scan, build, deploy. A red lamp over one gate with the packages behind it faded out. A small smoke detector over the last gate and a green plane taking off. A key safe on the wall. Pastel, friendly, minimal text.',
  },
  architectureFlow: [
    {
      id: 'stage-7-layout', kind: 'ascii', title: 'Stage 7 layout: from git push to production', caption: 'Every station can stop the line. The last one can put the previous version back.',
      asciiArt: `laptop ── git push ──▶ [ pipeline ]
                         │
        ┌────────────────┼────────────────┬──────────────────┐
        ▼                ▼                ▼                  ▼
     test            scan             build              deploy
  (mvn verify)   (dependencies)  (docker build +      (ssh, pull the tag,
                                  tag 1.0.0-<sha>)    compose up -d app)
                                       │                     │
                                       ▼                     ▼
                                  [ registry ]        production stack
                                                        │
                                          smoke test: GET /actuator/health
                                          not 200? put the previous tag back`,
    },
    {
      id: 'stage-7-mermaid', kind: 'mermaid-flowchart', title: 'Stage 7 as a flowchart',
      mermaidCode: `flowchart LR
    DEV[Developer<br/>git push to main] --> T[test<br/>mvn verify]
    T -- pass --> S[scan<br/>dependencies + files]
    S -- pass --> B[build<br/>docker build, tag 1.0.0-sha]
    B -- push --> REG[(Registry)]
    B -- pass --> D[deploy<br/>ssh + docker compose up -d app]
    REG -. pull exact tag .-> D
    D --> SM{smoke test<br/>health is 200?}
    SM -- yes --> LIVE[Production serves the new commit]
    SM -- no --> RB[roll back to the previous tag]
    T -- fail --> STOP[run is red: later jobs skipped]`,
      asciiArt: `push ─▶ test ─▶ scan ─▶ build ─▶ deploy ─▶ smoke test ──ok──▶ live
          │fail                                  └─fail─▶ previous tag back`,
    },
    {
      id: 'stage-7-before-after', kind: 'before-after-diff', title: 'What changed since Stage 6', caption: 'A human no longer carries the package.',
      beforeAscii: `BEFORE (Stage 6)
┌───────────────────────────────────┐
│ ssh in, docker pull, docker run   │
│ "latest" everywhere               │
│ broken commit reaches production  │
│ rollback = guess and pray         │
└───────────────────────────────────┘`,
      afterAscii: `AFTER (Stage 7)
┌────────────────────────────────────────┐
│ git push runs test, scan, build, deploy│
│ every image tagged with its commit     │
│ red tests stop the line                │
│ smoke test rolls back by itself        │
└────────────────────────────────────────┘`,
    },
  ],
  labs: LABS_7,
  extraTables: [
    {
      id: 'stage7-command-map', title: 'The Stage 7 toolbox in plain English', columns: ['Command', 'What it does', 'Trap'],
      rows: [
        ['git add . && git commit -m "..." && git push', 'Record your change and send it to the shared repository; the push starts the pipeline.', 'A push with no workflow file starts nothing.'],
        ['gh run list', 'The history of pipeline runs: ✓ green, X red.', 'A green run only means every station passed.'],
        ['gh run view N [--log-failed]', 'The stations of one run and, with the flag, only the logs of what failed.', 'Read the failed log first: it names the file and the line.'],
        ['gh run rerun N', 'Run the same commit again (after fixing a secret, for example).', 'It reads the secrets as they are NOW.'],
        ['gh secret set NAME --body VALUE / list', 'Store a key where the pipeline can read it and nobody else can.', 'The value is never shown again.'],
        ['needs: build', 'A job waits for another and is skipped when it fails.', 'A skipped job is not a green job.'],
        ['tag=1.0.0-$(git rev-parse --short HEAD)', 'A unique, traceable image tag.', 'latest is not a version.'],
        ['curl .../actuator/info', 'What commit does production run?', 'Compare it with git log.'],
      ],
    },
  ],
  chaosLabs: CHAOS_7,
  painPointTable: {
    id: 'stage7-pain', title: 'Pain points that unlock Stage 8', columns: ['#', 'Pain', 'Root Cause', 'Why Stage 7 Still Isn\'t Enough'],
    rows: [
      ['P7.1', 'Black Friday traffic needs five copies of the app; today somebody edits the compose file and runs commands by hand, and scaling back is another round of commands.', 'Capacity is a human-managed number on one machine.', 'No automatic scaling or scheduling across machines.'],
      ['P7.2', 'The app crashes at 3 AM and stays down until somebody wakes up; a restart policy helps on one box, but the box itself can die.', 'Self-healing is limited to one host.', 'No cluster that replaces failed instances.'],
      ['P7.3', 'A release restarts the single container: a few seconds of downtime on every deploy, and a bad release hits everybody at once.', 'No rolling or gradual replacement of instances.', 'Need rolling updates, readiness gates and instant rollback.'],
      ['P7.4', 'Configuration and secrets live in .env files on one server and in the pipeline; every environment drifts a little.', 'No declarative, versioned description of the running system.', 'Need declarative desired state (Kubernetes).'],
    ],
  },
  cheatSheet: {
    id: 'stage7-cheatsheet', title: 'Stage 7 cheat sheet: the pipeline in plain English', columns: ['Item', 'What it is (plain English)', 'Where you see it', 'Trap'],
    rows: [
      ['.github/workflows/deploy.yml', 'The pipeline: when to run and which stations, in order.', 'The repository', 'Indentation matters; a broken file runs nothing.'],
      ['on: push: branches: [main]', 'The trigger.', 'Top of the file', 'Pushes to other branches do nothing.'],
      ['needs:', 'Order and dependency between jobs.', 'scan needs test...', 'A failed job skips everything that needs it.'],
      ['secrets.NAME', 'A key stored outside the file.', 'gh secret list', 'A missing secret is an empty string, so the step fails.'],
      ['steps.meta.outputs.tag', 'A value one step hands to the next.', 'The build job', 'Use the same tag for build and deploy.'],
      ['Smoke test + rollback', 'Check the live site, put the previous tag back on failure.', 'The last step', 'The check URL must be a page that tells the truth.'],
      ['git log --oneline vs actuator/info', 'What you pushed vs what runs.', 'Terminal', 'They must match after a green run.'],
    ],
  },
  unlockGate: {
    description: 'To open Stage 8: finish the lab, reproduce and fix Chaos 7.3 (the broken release caught by the smoke test), pass the quiz, and show a green run and a production that answers with the commit sha.',
    requiredLabIds: LABS_7.map((l) => l.id),
    requiredChaosIds: ['chaos-7-3'],
    checks: [
      { id: 'gate-green', label: 'Show the run history with a green run (gh run list)', commandPattern: '^gh\\s+run\\s+list\\b', rule: out('✓') },
      { id: 'gate-sha', label: 'Ask production what it runs (actuator/info shows the sha)', commandPattern: '^curl\\s+(-\\S+\\s+)*https?://shop\\.example\\.com/actuator/info\\s*$', rule: out('"sha"') },
    ],
    quiz: {
      id: 'quiz-7', title: 'Stage 7 check-in', passMark: 0.8,
      questions: [
        { id: 'q1', prompt: 'The test job fails. What happens to the scan, build and deploy jobs (which need it)?', options: ['They run anyway', 'They are skipped and production is untouched', 'They run in parallel with a warning', 'Production is rolled back'], answerIndex: 1, explanation: 'needs: means "wait for it and only continue if it succeeded". A red station stops the line.' },
        { id: 'q2', prompt: 'Why tag the image with the commit sha instead of latest?', options: ['It is shorter', 'Every image is traceable and a deploy pulls exactly that one; latest can be a stale copy', 'The registry requires it', 'It makes builds faster'], answerIndex: 1, explanation: 'With latest, "what is running?" has no answer and a server may keep an old copy under the same name.' },
        { id: 'q3', prompt: 'The build job fails with "Username and password required". What do you check?', options: ['The Dockerfile', 'The repository secrets (REGISTRY_USER and REGISTRY_TOKEN)', 'The unit tests', 'The server firewall'], answerIndex: 1, explanation: 'The login step reads secrets; a missing one is an empty string.' },
        { id: 'q4', prompt: 'All tests are green but the run fails at the smoke test and production is fine. Why is production fine?', options: ['The smoke test never touched it', 'The pipeline rolled back to the previous tag when the live health check failed', 'The registry blocked the image', 'Nginx cached the old page'], answerIndex: 1, explanation: 'The smoke test checks the live site after the deploy and puts the previous version back on failure.' },
        { id: 'q5', prompt: 'Where should the server password or key for the deploy live?', options: ['In the workflow file', 'In a README', 'In repository secrets, referenced as ${{ secrets.NAME }}', 'In the Dockerfile'], answerIndex: 2, explanation: 'Secrets stay outside the code and are masked in the logs.' },
      ],
    },
  },
}

validateStage(STAGE_7)

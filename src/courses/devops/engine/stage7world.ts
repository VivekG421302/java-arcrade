// Stage 7 (CI/CD): the files the labs and the incidents are made of. (The world builder `enterStage7` comes with phase 7b.)

export const DEPLOY_YML = `name: deploy
on:
  push:
    branches: [main]
env:
  IMAGE: registry.example.com/shop
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with: { java-version: '17', distribution: temurin, cache: maven }
      - name: Unit and integration tests
        run: mvn -B verify

  scan:
    runs-on: ubuntu-latest
    needs: test
    steps:
      - uses: actions/checkout@v4
      - name: Dependency and filesystem scan
        run: docker run --rm -v "$PWD":/repo aquasec/trivy fs --exit-code 1 --severity HIGH,CRITICAL /repo

  build:
    runs-on: ubuntu-latest
    needs: scan
    outputs:
      tag: \${{ steps.meta.outputs.tag }}
    steps:
      - uses: actions/checkout@v4
      - id: meta
        run: echo "tag=1.0.0-$(git rev-parse --short HEAD)" >> "$GITHUB_OUTPUT"
      - uses: docker/login-action@v3
        with:
          registry: registry.example.com
          username: \${{ secrets.REGISTRY_USER }}
          password: \${{ secrets.REGISTRY_TOKEN }}
      - name: Build and push the image
        run: |
          docker build -t "$IMAGE:\${{ steps.meta.outputs.tag }}" .
          docker push "$IMAGE:\${{ steps.meta.outputs.tag }}"

  deploy:
    runs-on: ubuntu-latest
    needs: build
    steps:
      - uses: appleboy/ssh-action@v1
        with:
          host: \${{ secrets.PROD_HOST }}
          username: deploy
          key: \${{ secrets.PROD_SSH_KEY }}
          script: |
            export IMAGE_TAG=\${{ needs.build.outputs.tag }}
            docker pull registry.example.com/shop:$IMAGE_TAG
            docker compose up -d app
      - name: Smoke test, roll back on failure
        run: |
          for i in 1 2 3 4 5; do
            curl -fsS https://shop.example.com/actuator/health && exit 0
            sleep 10
          done
          echo "SMOKE TEST FAILED — rolling back"
          exit 1
`

/** Chaos 7.2: the pipeline pushes a moving tag and nothing on the server ever re-pulls it. */
export const DEPLOY_YML_LATEST = DEPLOY_YML
  .replace(/echo "tag=1\.0\.0-\$\(git rev-parse --short HEAD\)"/, 'echo "tag=latest"')
  .replace(/ {12}docker pull .*\n/, '')

export const HEALTH_OK = `package com.shop.web;

@RestController
public class HealthController {
  @GetMapping("/api/health")
  public ResponseEntity<Map<String, String>> health() {
    return ResponseEntity.ok(Map.of("status", "UP"));
  }
}
`
export const HEALTH_BROKEN = HEALTH_OK.replace('ResponseEntity.ok(Map.of("status", "UP"))', 'ResponseEntity.status(503).body(Map.of("status", "DOWN"))')

export const PROMO_OK = `package com.shop.web;

@RestController
public class PromoController {
  @GetMapping("/api/promos")
  public List<String> promos() {
    String code = "WELCOME10";
    return List.of(code, "length=" + code.length());
  }
}
`
export const PROMO_NPE = PROMO_OK.replace('String code = "WELCOME10";', 'String code = null;')

export const TEST_OK = `package com.shop;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class OrderServiceTest {
  @Test void totalIsSumOfLines() { assertEquals(6, 1 + 2 + 3); }
}
`
export const TEST_FAIL = TEST_OK.replace('assertEquals(6, 1 + 2 + 3);', 'assertTrue(false);')

export const DOCKERFILE_CI = `FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
COPY target/*.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java","-jar","app.jar"]
`

// ---------------------------------------------------------------------------------------------------------------------------------------
// The world builders
// ---------------------------------------------------------------------------------------------------------------------------------------
import { enterStage5, COMPOSE_SHOP } from './stage5world'
import { silentCtx, SHOP_DIR } from './composefacts'
import { composeUp, loadProject } from './compose'
import { ci, makeCommit, shortSha, workTree, WORKFLOW_DIR, type Commit, type Job, type Run } from './ci'
import { mkdirp, writeFile } from './fs'
import { dk } from './docker'
import { LOCAL_PROJECT, syncWorld, type World } from './world'

const BASELINE_SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'

/** The production compose file: the app comes from the registry, pinned by IMAGE_TAG (the baseline until a deploy sets one). */
export const PROD_COMPOSE = COMPOSE_SHOP.replace('    build: .\n', '    image: registry.example.com/shop:${IMAGE_TAG:-1.0.0-baseline}\n')
/** Chaos 7.2: the server was set up with a moving tag. */
export const PROD_COMPOSE_LATEST = COMPOSE_SHOP.replace('    build: .\n', '    image: registry.example.com/shop:latest\n')
/** The fix for Chaos 7.2: the tag comes from the pipeline, and compose pulls before it starts. */
export const PROD_COMPOSE_PINNED = PROD_COMPOSE.replace('    image: registry.example.com/shop:${IMAGE_TAG:-1.0.0-baseline}\n', '    image: registry.example.com/shop:${IMAGE_TAG:-1.0.0-baseline}\n    pull_policy: always\n')

function bringUp(w: World, tag: string | null) {
  const env: Record<string, string> = tag ? { IMAGE_TAG: tag } : {}
  const c = { ...silentCtx(w), env }
  const res = loadProject(c, SHOP_DIR, {})
  if (!('project' in res)) throw new Error(res.err.join('\n'))
  if (composeUp(c, res.project, { build: false, force: false, only: [] }) !== 0) throw new Error('compose up failed while building a Stage 7 world')
}

export function enterStage7(w: World) {
  enterStage5(w)
  w.state.stage = 7
  const r = w.fs.remote, t = w.clock
  // the server: the Stage 5 stack, with the app now coming from the registry
  writeFile(r, `${SHOP_DIR}/docker-compose.yml`, PROD_COMPOSE, 'ubuntu', t - 86_400)
  writeFile(r, `${SHOP_DIR}/.env`, 'DB_PASSWORD=ShopPass123!\n', 'ubuntu', t - 86_400, '600')
  // the laptop: the project, one commit, no pipeline yet
  const l = w.fs.local
  for (const d of ['src/main/java/com/shop/web', 'src/test/java/com/shop', '.github', `${WORKFLOW_DIR}`]) mkdirp(l, `${LOCAL_PROJECT}/${d}`, 'learner', t)
  writeFile(l, `${LOCAL_PROJECT}/src/main/java/com/shop/web/HealthController.java`, HEALTH_OK, 'learner', t - 5 * 86_400)
  writeFile(l, `${LOCAL_PROJECT}/src/main/java/com/shop/web/PromoController.java`, PROMO_OK, 'learner', t - 5 * 86_400)
  writeFile(l, `${LOCAL_PROJECT}/src/test/java/com/shop/OrderServiceTest.java`, TEST_OK, 'learner', t - 5 * 86_400)
  writeFile(l, `${LOCAL_PROJECT}/Dockerfile`, DOCKERFILE_CI, 'learner', t - 5 * 86_400)
  w.x.ci = undefined
  const s = ci(w)
  s.registry['1.0.0-baseline'] = { tag: '1.0.0-baseline', sha: BASELINE_SHA, bugs: [], at: t - 86_400 }
  s.commits.push(makeCommit(w, 'Initial commit', workTree(w))); s.pushed = 0
  bringUp(w, null)
  syncWorld(w)
}

/** Incidents start from a clean Stage 7 shop. */
function freshStage7(w: World) {
  w.x.docker = undefined; w.x.ci = undefined
  for (const p of Object.keys(w.fs.local)) if (p.startsWith(`${LOCAL_PROJECT}/.github/`)) delete w.fs.local[p]
}

const STEP = (name: string, ok = true, log: string[] = [], skipped = false) => ({ name, ok, log, skipped })
function jobsFor(sha: string, outcome: 'green' | 'login-fail' | 'smoke-fail', extra: string[] = []): Job[] {
  const tag = `1.0.0-${shortSha(sha)}`
  const co = STEP('Run actions/checkout@v4', true, ['Syncing repository: learner/shop-app'])
  const test: Job = { name: 'test', conclusion: 'success', steps: [co, STEP('Run actions/setup-java@v4', true, ['Resolved Java 17.0.13+11 from tool-cache']), STEP('Unit and integration tests', true, ['[INFO] Tests run: 14, Failures: 0, Errors: 0, Skipped: 0', '[INFO] BUILD SUCCESS'])], outputs: {}, secs: 72 }
  const scan: Job = { name: 'scan', conclusion: 'success', steps: [co, STEP('Dependency and filesystem scan', true, ['Total: 0 (HIGH: 0, CRITICAL: 0)'])], outputs: {}, secs: 25 }
  const login = outcome === 'login-fail' ? STEP('Run docker/login-action@v3', false, ['Error: Username and password required']) : STEP('Run docker/login-action@v3', true, ['Login Succeeded!'])
  const build: Job = {
    name: 'build', conclusion: outcome === 'login-fail' ? 'failure' : 'success', outputs: { tag }, secs: 41,
    steps: [co, STEP('Run echo "tag=1.0.0-$(git rev-parse --short HEAD)" >> "$GITHUB_OUTPUT"', true, [`$ echo "tag=${tag}" >> "$GITHUB_OUTPUT"`]), login,
      outcome === 'login-fail' ? STEP('Build and push the image', false, [], true) : STEP('Build and push the image', true, [`Successfully tagged registry.example.com/shop:${tag}`])],
  }
  const deploy: Job = outcome === 'login-fail' ? { name: 'deploy', conclusion: 'skipped', steps: [], outputs: {}, secs: 1 } : {
    name: 'deploy', conclusion: outcome === 'green' ? 'success' : 'failure', outputs: {}, secs: 30,
    steps: [STEP('Run appleboy/ssh-action@v1', true, ['✅ Successfully executed commands to all host.']), outcome === 'green' ? STEP('Smoke test, roll back on failure', true, ['{"status":"UP"}']) : STEP('Smoke test, roll back on failure', false, ['curl: (22) The requested URL returned error: 500 (attempt 5/5)', 'SMOKE TEST FAILED — rolling back', ...extra, 'Error: Process completed with exit code 1.'])],
  }
  return [test, scan, build, deploy]
}
function record(w: World, commit: Commit, outcome: 'green' | 'login-fail' | 'smoke-fail', extra: string[] = []): Run {
  const s = ci(w)
  const jobs = jobsFor(commit.sha, outcome, extra)
  const run: Run = { id: s.runs.length + 1, workflow: 'deploy', sha: commit.sha, msg: commit.msg, branch: 'main', conclusion: outcome === 'green' ? 'success' : 'failure', jobs, at: w.clock, secs: jobs.reduce((n, j) => n + j.secs, 0) }
  s.runs.push(run); w.clock += 60
  return run
}
function commitAndPush(w: World, msg: string): Commit {
  const s = ci(w)
  const c = makeCommit(w, msg, workTree(w))
  s.commits.push(c); s.pushed = s.commits.length - 1
  return c
}
const setSecrets = (w: World) => { Object.assign(ci(w).secrets, { REGISTRY_USER: 'ci-bot', REGISTRY_TOKEN: 'tok-s3cr3t-value', PROD_HOST: '203.0.113.10', PROD_SSH_KEY: '-----BEGIN OPENSSH PRIVATE KEY-----' }) }

/** Chaos 7.1, "The Delivery Truck Has No Keys": the pipeline is written and pushed, but the repository secrets were never set. */
export function chaos71(w: World) {
  freshStage7(w); enterStage7(w)
  writeFile(w.fs.local, `${LOCAL_PROJECT}/${WORKFLOW_DIR}/deploy.yml`, DEPLOY_YML, 'learner', w.clock)
  const c = commitAndPush(w, 'ci: add pipeline')
  record(w, c, 'login-fail')
  syncWorld(w)
}

/** Chaos 7.2, "The Express Lane Always Says Latest": the pipeline is green, the server never re-pulls the moving tag, production runs old code. */
export function chaos72(w: World) {
  freshStage7(w); enterStage7(w)
  const s = ci(w), t = w.clock
  writeFile(w.fs.remote, `${SHOP_DIR}/docker-compose.yml`, PROD_COMPOSE_LATEST, 'ubuntu', t - 86_400)
  dk(w).containers = dk(w).containers.filter((x) => !x.labels)   // the baseline stack is replaced by one that follows `latest`
  w.x.docker!.volumes = w.x.docker!.volumes.filter((v) => !v.name.startsWith('shop_')); w.x.docker!.networks = w.x.docker!.networks.filter((n) => !n.name.startsWith('shop_'))
  s.registry.latest = { tag: 'latest', sha: BASELINE_SHA, bugs: [], at: t - 86_400 }
  bringUp(w, null)
  setSecrets(w)
  writeFile(w.fs.local, `${LOCAL_PROJECT}/${WORKFLOW_DIR}/deploy.yml`, DEPLOY_YML_LATEST, 'learner', t)
  const c1 = commitAndPush(w, 'ci: add pipeline')
  record(w, c1, 'green')
  writeFile(w.fs.local, `${LOCAL_PROJECT}/src/main/java/com/shop/web/PromoController.java`, PROMO_OK.replace('WELCOME10', 'WELCOME20'), 'learner', w.clock)
  const c2 = commitAndPush(w, 'New promo code')
  s.registry.latest = { tag: 'latest', sha: c2.sha, bugs: [], at: w.clock }   // the pipeline pushed a new image under the same name; the server still holds the old one
  record(w, c2, 'green')
  syncWorld(w)
}

/** Chaos 7.3, "The Customs Officer Caught the Bad Package": a commit breaks the promo endpoint; the smoke test failed and rolled production back. */
export function chaos73(w: World) {
  freshStage7(w); enterStage7(w)
  const s = ci(w)
  setSecrets(w)
  writeFile(w.fs.local, `${LOCAL_PROJECT}/${WORKFLOW_DIR}/deploy.yml`, DEPLOY_YML, 'learner', w.clock)
  const c1 = commitAndPush(w, 'ci: add pipeline')
  const tag1 = `1.0.0-${shortSha(c1.sha)}`
  s.registry[tag1] = { tag: tag1, sha: c1.sha, bugs: [], at: w.clock }
  record(w, c1, 'green')
  bringUp(w, tag1)
  writeFile(w.fs.local, `${LOCAL_PROJECT}/src/main/java/com/shop/web/PromoController.java`, PROMO_NPE, 'learner', w.clock)
  const c2 = commitAndPush(w, 'Add promo banner')
  const tag2 = `1.0.0-${shortSha(c2.sha)}`
  s.registry[tag2] = { tag: tag2, sha: c2.sha, bugs: ['npe'], at: w.clock }
  record(w, c2, 'smoke-fail', ['shop-app-1  | ERROR 1 --- [nio-8080-exec-1] c.s.web.PromoController                  : java.lang.NullPointerException: Cannot invoke "String.length()" because "code" is null', 'shop-app-1  | \tat com.shop.web.PromoController.apply(PromoController.java:27)', `ssh deploy@*** "docker compose up -d app  # points at previous tag ${tag1}"`])
  syncWorld(w)
}

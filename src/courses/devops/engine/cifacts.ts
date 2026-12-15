// Derived facts for Stage 7 lab rules (read as `x.d.*`): what is in the pipeline file, which secrets exist, how the runs went, and what production runs.
import { bugsOf, failingTests, head, REGISTRY } from './ci'
import { SHOP_DIR } from './composefacts'
import { LOCAL_PROJECT, type World } from './world'

export function deriveCi(w: World) {
  const d = w.x.d, s = w.x.ci
  const wf = w.fs.local[`${LOCAL_PROJECT}/.github/workflows/deploy.yml`]?.content ?? ''
  d.workflowOk = /on:\s*\n\s*push:/.test(wf) && ['test', 'scan', 'build', 'deploy'].every((j) => new RegExp(`^  ${j}:`, 'm').test(wf)) && /needs:\s*test/.test(wf) && /needs:\s*scan/.test(wf) && /needs:\s*build/.test(wf)
    && /secrets\.REGISTRY_TOKEN/.test(wf) && /secrets\.PROD_SSH_KEY/.test(wf) && /curl -fsS/.test(wf) && /rolling back/.test(wf)
  d.workflowPinned = d.workflowOk === true && !/tag=latest/.test(wf) && /git rev-parse --short HEAD/.test(wf)
  const sec = s?.secrets ?? {}
  d.secretCount = Object.keys(sec).length
  d.secretsOk = ['REGISTRY_USER', 'REGISTRY_TOKEN', 'PROD_HOST', 'PROD_SSH_KEY'].every((k) => (sec[k] ?? '') !== '')
  d.runCount = s?.runs.length ?? 0
  d.lastRun = s?.runs.length ? s.runs[s.runs.length - 1].conclusion : 'none'
  const tree: Record<string, string> = {}
  for (const [p, e] of Object.entries(w.fs.local)) if (p.startsWith(`${LOCAL_PROJECT}/`) && e.type === 'file' && !p.includes('/target/')) tree[p.slice(LOCAL_PROJECT.length + 1)] = e.content ?? ''
  d.testFails = failingTests(tree).length > 0
  const bugs = bugsOf(tree)
  d.healthBroken = bugs.includes('health503')
  d.npeBug = bugs.includes('npe')
  d.commitCount = s?.commits.length ?? 0
  d.unpushed = s ? s.commits.length - 1 - s.pushed : 0
  // production: the tag the app container runs, and whether that image was built from the newest commit
  const app = w.x.docker?.containers.find((c) => c.labels?.['com.docker.compose.service'] === 'app')
  const tag = app?.image.startsWith(`${REGISTRY}/shop:`) ? app.image.slice(app.image.lastIndexOf(':') + 1) : ''
  d.prodTag = tag
  d.prodTagIsSha = /^1\.0\.0-[0-9a-f]{7}$/.test(tag)
  d.prodLatest = tag === 'latest'
  const h = s ? head(s) : undefined
  d.prodMatchesHead = !!h && !!tag && !!app && app.status === 'running' && w.x.docker?.images.find((i) => `${i.repo}:${i.tag}` === app.image)?.gitSha === h.sha
  const compose = w.fs.remote[`${SHOP_DIR}/docker-compose.yml`]?.content ?? ''
  d.composePinned = /image:\s*registry\.example\.com\/shop:\$\{IMAGE_TAG/.test(compose)
  d.pullPolicyAlways = /pull_policy:\s*always/.test(compose)
}

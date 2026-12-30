// Stage 8: Kubernetes Production Orchestration. Source: spec sections 8A-8D.
// The cluster is a small local one (two nodes). Everything is `kubectl` in the terminal, with manifests the learner writes and applies.
import type { ChaosIncident, CourseStage, InteractiveLab, PlaygroundSpec, TopologyNode } from '../types'
import { LOCAL_FS, REMOTE_FS } from './stage1'
import { validateStage } from './validate'
import { K8S_CONFIG, K8S_DB, K8S_HPA, K8S_INGRESS, K8S_SECRET, APP_IMAGE_V2, k8sApp } from '../engine/stage8world'

const out = (...args: string[]) => ({ kind: 'output-contains-all' as const, args })
const fact = (path: string, expected: string | number | boolean) => ({ kind: 'state-equals' as const, pattern: `x.d.${path}`, expected })
const rx = (s: string) => ({ kind: 'regex' as const, pattern: s })
const file = (name: string) => ({ kind: 'file-exists' as const, args: [`/home/learner/shop-app/k8s/${name}`, 'local'] })
const APP_YAML = k8sApp()
const SLOW_IMAGE = 'registry.example.com/shop:1.0.0-slowboot'

// ---------- playground ----------

export const TOPOLOGY_NODES_8: TopologyNode[] = [
  { id: 'customer', name: 'Customer browser', kind: 'laptop', x: 8, y: 16, edges: [{ to: 'nginx', protocol: 'HTTP', port: 80, label: 'HTTP :80' }] },
  { id: 'nginx', name: 'Ingress (the front gate)', kind: 'proxy', x: 38, y: 16, edges: [{ to: 'app', protocol: 'HTTP', port: 8080, label: 'Service shop-app' }] },
  { id: 'app', name: 'shop-app pods (Deployment)', kind: 'app', x: 70, y: 16, edges: [{ to: 'db', protocol: 'JDBC', port: 5432, label: 'Service db :5432' }] },
  { id: 'db', name: 'db-0 (StatefulSet + volume)', kind: 'database', x: 70, y: 74, edges: [] },
  { id: 'laptop', name: 'Your laptop (kubectl)', kind: 'laptop', x: 8, y: 74, edges: [{ to: 'vps', protocol: 'HTTPS', port: 6443, label: 'API :6443' }] },
  { id: 'vps', name: 'Cluster (2 nodes)', kind: 'ci', x: 38, y: 74, edges: [{ to: 'app', protocol: 'TCP', label: 'schedules pods' }] },
]

export const PLAYGROUND_STAGE8: PlaygroundSpec = {
  layout: 'split-vertical',
  terminal: { shell: 'bash', supportedCommands: ['everything from Stages 1 to 7', 'kubectl apply / get / describe / logs / delete / scale / rollout / set image / port-forward / top / patch', 'chaos-load start | stop', 'nano'], filesystem: LOCAL_FS, remoteFilesystem: REMOTE_FS, editor: 'nano' },
  topology: { nodes: TOPOLOGY_NODES_8, showHealthBadges: true },
  rescueConsole: false,
}

// ---------- the lab ----------

export const LABS_8: InteractiveLab[] = [
  {
    id: 'lab-8-1', title: 'Lab 8.1 — The autonomous fleet commander: the whole shop as Kubernetes manifests', environment: 'terminal', estimatedMinutes: 45,
    objective: 'Describe the shop to the cluster in YAML (settings, secrets, the database that keeps its disk, the app with its probes, the front gate), watch the commander build it, update it without downtime, undo an update, watch it heal itself and grow under load.',
    steps: [
      { instruction: 'You work on your laptop, where a small two-node cluster is already running. Meet the machines.', command: 'kubectl get nodes', expectedOutput: 'learning-control-plane Ready, learning-worker Ready', validation: out('learning-control-plane', 'Ready'), hintAfterAttempts: 2, hintText: 'kubectl get nodes' },
      { instruction: 'First the settings card (a ConfigMap): the things pods read that are not secret. Paste, Ctrl+O, Ctrl+X.', command: 'nano k8s/config.yaml', snippet: { title: 'k8s/config.yaml', text: K8S_CONFIG }, validation: file('config.yaml'), hintAfterAttempts: 2, hintText: 'Paste the whole snippet and save.' },
      { instruction: 'Hand it to the commander. `apply` means "make the cluster look like this file".', command: 'kubectl apply -f k8s/config.yaml', expectedOutput: 'configmap/shop-config created', validation: fact('k8sCm', true), hintAfterAttempts: 2, hintText: 'kubectl apply -f k8s/config.yaml' },
      { instruction: 'The safe (a Secret) holds the password. The file can say it in plain text (stringData), the cluster stores it encoded.', command: 'nano k8s/secret.yaml', snippet: { title: 'k8s/secret.yaml', text: K8S_SECRET }, validation: file('secret.yaml'), hintAfterAttempts: 2, hintText: 'Paste the snippet and save.' },
      { instruction: 'Apply it, then look at how it is stored: encoded, not encrypted.', command: 'kubectl apply -f k8s/secret.yaml', expectedOutput: 'secret/shop-secret created', validation: fact('k8sSecretHasDbPassword', true), hintAfterAttempts: 2, hintText: 'kubectl apply -f k8s/secret.yaml' },
      { instruction: 'Read it back. The values are base64: anyone who can read the Secret can decode them.', command: 'kubectl get secret shop-secret -o yaml', expectedOutput: 'DB_PASSWORD: U2hvcFBhc3MxMjMh', validation: out('DB_PASSWORD: U2hvcFBhc3MxMjMh'), hintAfterAttempts: 2, hintText: 'kubectl get secret shop-secret -o yaml' },
      { instruction: 'The database is a StatefulSet: a pod with a stable name (db-0) that keeps its own disk. A Service called db gives the app a fixed address for it.', command: 'nano k8s/db.yaml', snippet: { title: 'k8s/db.yaml', text: K8S_DB }, validation: file('db.yaml'), hintAfterAttempts: 2, hintText: 'Paste the snippet (two documents separated by ---) and save.' },
      { instruction: 'Apply it. One file, two objects.', command: 'kubectl apply -f k8s/db.yaml', expectedOutput: 'service/db created, statefulset.apps/db created', validation: out('statefulset.apps/db created'), hintAfterAttempts: 2, hintText: 'kubectl apply -f k8s/db.yaml' },
      { instruction: 'The StatefulSet rented its own disk. Check the claim.', command: 'kubectl get pvc', expectedOutput: 'pgdata-db-0 Bound', validation: out('pgdata-db-0', 'Bound'), hintAfterAttempts: 2, hintText: 'kubectl get pvc' },
      { instruction: 'Give the database a few seconds to start, then look at the pods.', command: 'sleep 15', validation: rx('^sleep\\s+\\d+\\s*$'), hintAfterAttempts: 2, hintText: 'sleep 15 passes simulated time.' },
      { instruction: 'db-0 should be 1/1 Running.', command: 'kubectl get pods', expectedOutput: 'db-0   1/1   Running', validation: out('db-0', '1/1'), hintAfterAttempts: 2, hintText: 'kubectl get pods' },
      { instruction: 'Now the shop itself: a Deployment of 3 identical pods, with limits on what they may use and three guards (startup, readiness, liveness probes), plus a Service in front.', command: 'nano k8s/app.yaml', snippet: { title: 'k8s/app.yaml', text: APP_YAML }, validation: file('app.yaml'), hintAfterAttempts: 2, hintText: 'Paste the snippet and save.' },
      { instruction: 'Apply it.', command: 'kubectl apply -f k8s/app.yaml', expectedOutput: 'service/shop-app created, deployment.apps/shop-app created', validation: fact('k8sAppDesired', 3), hintAfterAttempts: 2, hintText: 'kubectl apply -f k8s/app.yaml' },
      { instruction: 'Watch the fleet appear. -w prints a line whenever something changes: ContainerCreating, then 0/1 Running while the app boots, then 1/1.', command: 'kubectl get pods -w', expectedOutput: 'shop-app-...   1/1   Running', validation: out('1/1', 'Running'), hintAfterAttempts: 2, hintText: 'kubectl get pods -w (it stops by itself when nothing changes any more).' },
      { instruction: 'The Deployment says what it wants and what it has.', command: 'kubectl get deploy', expectedOutput: 'shop-app   3/3   3   3', validation: out('3/3'), hintAfterAttempts: 2, hintText: 'kubectl get deploy' },
      { instruction: 'The Service is a stable name in front of the moving pods. Its endpoints are the ready pods.', command: 'kubectl describe svc shop-app', expectedOutput: 'Endpoints: 10.244.x.x:8080,... (three)', validation: out('Endpoints'), hintAfterAttempts: 2, hintText: 'kubectl describe svc shop-app' },
      { instruction: 'Open a tunnel from your laptop to the Service.', command: 'kubectl port-forward svc/shop-app 8080:80', expectedOutput: 'Forwarding from 127.0.0.1:8080 -> 80', validation: rx('^kubectl\\s+port-forward\\s+svc/shop-app\\s+8080:80\\s*$'), hintAfterAttempts: 2, hintText: 'kubectl port-forward svc/shop-app 8080:80' },
      { instruction: 'Knock on it.', command: 'curl -s localhost:8080/api/health', expectedOutput: '{"status":"UP"}', validation: out('UP'), hintAfterAttempts: 2, hintText: 'curl -s localhost:8080/api/health' },
      { instruction: 'The front gate (an Ingress) maps a host name and path to a Service.', command: 'nano k8s/ingress.yaml', snippet: { title: 'k8s/ingress.yaml', text: K8S_INGRESS }, validation: file('ingress.yaml'), hintAfterAttempts: 2, hintText: 'Paste the snippet and save.' },
      { instruction: 'Apply it.', command: 'kubectl apply -f k8s/ingress.yaml', expectedOutput: 'ingress.networking.k8s.io/shop created', validation: fact('k8sHasIngress', true), hintAfterAttempts: 2, hintText: 'kubectl apply -f k8s/ingress.yaml' },
      { instruction: 'Visit the shop by its host name. The gate sends you to one of the three pods.', command: 'curl -s http://shop.localtest.me/api/orders', expectedOutput: '[{"id":1,"customer":...}]', validation: out('customer'), hintAfterAttempts: 2, hintText: 'curl -s http://shop.localtest.me/api/orders' },
      { instruction: 'Which build do the pods run? The sha is the commit the image was built from.', command: 'curl -s http://shop.localtest.me/actuator/info', expectedOutput: '{"git":{"sha":"a1b2c3d"}, ...}', validation: out('a1b2c3d'), hintAfterAttempts: 2, hintText: 'curl -s http://shop.localtest.me/actuator/info' },
      { instruction: 'Ship a new version with no downtime: change the image of the Deployment.', command: `kubectl set image deployment/shop-app app=${APP_IMAGE_V2}`, expectedOutput: 'deployment.apps/shop-app image updated', validation: out('image updated'), hintAfterAttempts: 2, hintText: `kubectl set image deployment/shop-app app=${APP_IMAGE_V2}` },
      { instruction: 'Watch the rollout: one new pod, wait until it is ready, retire one old pod, repeat.', command: 'kubectl rollout status deployment/shop-app', expectedOutput: 'Waiting for deployment "shop-app" rollout to finish ... successfully rolled out', validation: out('successfully rolled out'), hintAfterAttempts: 2, hintText: 'kubectl rollout status deployment/shop-app' },
      { instruction: 'Two ReplicaSets now: the new one has all the pods, the old one is kept at zero for an instant undo.', command: 'kubectl get rs', expectedOutput: 'shop-app-<new> 3 3 3, shop-app-<old> 0 0 0', validation: out('shop-app-'), hintAfterAttempts: 2, hintText: 'kubectl get rs' },
      { instruction: 'The pods run the new build.', command: 'curl -s http://shop.localtest.me/actuator/info', expectedOutput: '{"git":{"sha":"b4c5d6e"}, ...}', validation: out('b4c5d6e'), hintAfterAttempts: 2, hintText: 'curl -s http://shop.localtest.me/actuator/info' },
      { instruction: 'The Deployment remembers its revisions.', command: 'kubectl rollout history deployment/shop-app', expectedOutput: 'REVISION  CHANGE-CAUSE', validation: out('REVISION'), hintAfterAttempts: 2, hintText: 'kubectl rollout history deployment/shop-app' },
      { instruction: 'Changed your mind? Undo.', command: 'kubectl rollout undo deployment/shop-app', expectedOutput: 'deployment.apps/shop-app rolled back', validation: out('rolled back'), hintAfterAttempts: 2, hintText: 'kubectl rollout undo deployment/shop-app' },
      { instruction: 'Wait for the undo to finish.', command: 'kubectl rollout status deployment/shop-app', validation: out('successfully rolled out'), hintAfterAttempts: 2, hintText: 'kubectl rollout status deployment/shop-app' },
      { instruction: 'Look at the pods and pick one of the shop-app pods to sacrifice.', command: 'kubectl get pods', validation: out('shop-app-'), hintAfterAttempts: 2, hintText: 'kubectl get pods' },
      { instruction: 'Delete that pod (type the whole name from the list). The commander notices there are only two and builds a replacement.', command: 'kubectl delete pod shop-app-<name from the list>', expectedOutput: 'pod "shop-app-..." deleted', validation: rx('^kubectl\\s+delete\\s+pod\\s+shop-app-\\S+\\s*$'), hintAfterAttempts: 2, hintText: 'kubectl delete pod NAME, with a real pod name from kubectl get pods.' },
      { instruction: 'A moment later all three are back.', command: 'sleep 40', validation: rx('^sleep\\s+\\d+\\s*$'), hintAfterAttempts: 2, hintText: 'sleep 40' },
      { instruction: 'Healed.', command: 'kubectl get deploy', expectedOutput: 'shop-app   3/3', validation: out('3/3'), hintAfterAttempts: 2, hintText: 'kubectl get deploy' },
      { instruction: 'Teach the commander to add pods when the load rises: an autoscaler (HPA), between 3 and 10 pods, aiming at 70 percent of the CPU each pod asked for.', command: 'nano k8s/hpa.yaml', snippet: { title: 'k8s/hpa.yaml', text: K8S_HPA }, validation: fact('k8sHpaFile', true), hintAfterAttempts: 2, hintText: 'Paste the snippet and save.' },
      { instruction: 'Apply it.', command: 'kubectl apply -f k8s/hpa.yaml', expectedOutput: 'horizontalpodautoscaler.autoscaling/shop-app created', validation: fact('k8sHasHpa', true), hintAfterAttempts: 2, hintText: 'kubectl apply -f k8s/hpa.yaml' },
      { instruction: 'Start the simulator\'s load generator (a Black Friday crowd).', command: 'chaos-load start', expectedOutput: 'load generator started', validation: out('load generator started'), hintAfterAttempts: 2, hintText: 'chaos-load start' },
      { instruction: 'Give the autoscaler a minute and a half.', command: 'sleep 90', validation: rx('^sleep\\s+\\d+\\s*$'), hintAfterAttempts: 2, hintText: 'sleep 90' },
      { instruction: 'Look: the autoscaler added pods until the use per pod fell back under the 70 percent target.', command: 'kubectl get hpa', expectedOutput: 'shop-app  Deployment/shop-app  64%/70%  3  10  7', validation: out('64%/70%'), hintAfterAttempts: 2, hintText: 'kubectl get hpa. If TARGETS is still above 70%, the new pods are booting: sleep 30 and look again.' },
      { instruction: 'The crowd goes home.', command: 'chaos-load stop', expectedOutput: 'load generator stopped', validation: out('stopped'), hintAfterAttempts: 2, hintText: 'chaos-load stop' },
    ],
  },
]

// ---------- chaos labs ----------

export const CHAOS_8: ChaosIncident[] = [
  {
    id: 'chaos-8-1', title: 'The Warehouse Door Opens With the Wrong Key Name', injectionScript: 'secretTypo()',
    symptom: 'You restarted the Deployment and the new pods never become ready: they start, then fall over and come back, again and again. Your old pods are still serving.',
    imagineAnalogy: 'The new guards arrive with the right keys, but the key ring is labelled DB_PASSW0RD (a zero) while the lock is labelled DB_PASSWORD. They stand at the door, find nothing, go home, and try again later, each time waiting a little longer.',
    diagnosticTrail: [
      { instruction: 'Look at the pods.', command: 'kubectl get pods', validation: out('CrashLoopBackOff'), hintAfterAttempts: 2, hintText: 'kubectl get pods. Find the status column of the shop-app pods.' },
      { instruction: 'The crash message is in the PREVIOUS run of the container. Read it for a crashing pod (copy a name from the list).', command: 'kubectl logs shop-app-<name> --previous', validation: out("Required key 'DB_PASSWORD' not found"), hintAfterAttempts: 2, hintText: 'kubectl logs POD --previous shows what the last container run printed before it died.' },
      { instruction: 'Look at what the Secret really contains.', command: 'kubectl get secret shop-secret -o yaml', validation: out('DB_PASSW0RD'), hintAfterAttempts: 2, hintText: 'kubectl get secret shop-secret -o yaml. Read the key names letter by letter.' },
    ],
    exactFix: [
      { instruction: 'Fix the key name in the file.', command: 'nano k8s/secret.yaml', snippet: { title: 'k8s/secret.yaml', text: K8S_SECRET }, validation: fact('k8sSecretFileOk', true), hintAfterAttempts: 2, hintText: 'Paste the corrected Secret: the key is DB_PASSWORD with a letter O.' },
      { instruction: 'Apply the corrected Secret.', command: 'kubectl apply -f k8s/secret.yaml', validation: fact('k8sSecretHasDbPassword', true), hintAfterAttempts: 2, hintText: 'kubectl apply -f k8s/secret.yaml' },
      { instruction: 'Pods read their Secret only when they start. Restart the rollout so new pods pick up the corrected key.', command: 'kubectl rollout restart deployment/shop-app', validation: out('restarted'), hintAfterAttempts: 2, hintText: 'kubectl rollout restart deployment/shop-app' },
      { instruction: 'Wait for it.', command: 'kubectl rollout status deployment/shop-app', validation: out('successfully rolled out'), hintAfterAttempts: 2, hintText: 'kubectl rollout status deployment/shop-app' },
    ],
    lesson: 'A pod that crashes right after it starts almost always says why in its previous logs. Config and Secrets are read when the pod starts: after fixing them, restart the pods. The rolling update protected users: the old pods kept serving the whole time.',
    relatedScenarios: [],
  },
  {
    id: 'chaos-8-2', title: 'The Cargo Label Names a Crate That Does Not Exist', injectionScript: 'wrongTag()',
    symptom: 'You applied a new version of the manifest and the rollout never finishes. New pods sit at ImagePullBackOff.',
    imagineAnalogy: 'The delivery slip says "crate 1.0.9-wrongtag" but the warehouse has no such crate. The driver keeps coming back, and every time the wait between visits grows.',
    diagnosticTrail: [
      { instruction: 'Look at the pods.', command: 'kubectl get pods', validation: out('ImagePull'), hintAfterAttempts: 2, hintText: 'kubectl get pods. ErrImagePull and ImagePullBackOff are the same problem at two moments.' },
      { instruction: 'Ask the pod why (copy a name of a pod that is not ready).', command: 'kubectl describe pod shop-app-<name>', validation: out('Failed to pull image'), hintAfterAttempts: 2, hintText: 'kubectl describe pod NAME. Read the Events at the bottom.' },
    ],
    exactFix: [
      { instruction: 'Put the correct image tag back in the manifest.', command: 'nano k8s/app.yaml', snippet: { title: 'k8s/app.yaml', text: APP_YAML }, validation: fact('k8sAppFileTagOk', true), hintAfterAttempts: 2, hintText: 'Paste the original app.yaml: the image tag is 1.0.0-baseline.' },
      { instruction: 'Apply it.', command: 'kubectl apply -f k8s/app.yaml', validation: fact('k8sAppImage', '1.0.0-baseline'), hintAfterAttempts: 2, hintText: 'kubectl apply -f k8s/app.yaml' },
      { instruction: 'Wait for the rollout.', command: 'kubectl rollout status deployment/shop-app', validation: out('successfully rolled out'), hintAfterAttempts: 2, hintText: 'kubectl rollout status deployment/shop-app' },
    ],
    lesson: 'ImagePullBackOff means the image name or tag cannot be pulled: check the exact tag in the manifest and in the registry. A rolling update that cannot start its new pods leaves the old ones running.',
    relatedScenarios: [],
  },
  {
    id: 'chaos-8-3', title: 'The Harbour Has Only Two Free Docks', injectionScript: 'pendingPods()',
    symptom: 'After the last apply, one of the three pods never starts. It just says Pending.',
    imagineAnalogy: 'Each pod asks the harbour for a berth that takes up nine tenths of a dock. The harbour has two docks (the nodes). Two pods fit; the third waits at sea.',
    diagnosticTrail: [
      { instruction: 'Which pod is waiting?', command: 'kubectl get pods', validation: out('Pending'), hintAfterAttempts: 2, hintText: 'kubectl get pods' },
      { instruction: 'Ask the pending pod why (copy its name).', command: 'kubectl describe pod shop-app-<name>', validation: out('Insufficient cpu'), hintAfterAttempts: 2, hintText: 'kubectl describe pod NAME. The Events say FailedScheduling and the reason.' },
      { instruction: 'Are the machines healthy?', command: 'kubectl get nodes', validation: out('Ready'), hintAfterAttempts: 2, hintText: 'kubectl get nodes. Healthy machines with no room is a requests problem, not a hardware problem.' },
    ],
    exactFix: [
      { instruction: 'Ask for what the app really needs (100m of a CPU) instead of 900m.', command: 'nano k8s/app.yaml', snippet: { title: 'k8s/app.yaml', text: k8sApp({ cpu: '100m' }) }, validation: fact('k8sAppFileCpuOk', true), hintAfterAttempts: 2, hintText: 'Paste the manifest with requests cpu 100m.' },
      { instruction: 'Apply it.', command: 'kubectl apply -f k8s/app.yaml', validation: fact('k8sAppCpu', 100), hintAfterAttempts: 2, hintText: 'kubectl apply -f k8s/app.yaml' },
      { instruction: 'Wait for the rollout.', command: 'kubectl rollout status deployment/shop-app', validation: out('successfully rolled out'), hintAfterAttempts: 2, hintText: 'kubectl rollout status deployment/shop-app' },
    ],
    lesson: 'The scheduler places a pod only where its requests fit. Pending with "Insufficient cpu" means the sum of requests, not the real usage, is more than the nodes offer. Right-size requests from measured use (kubectl top).',
    relatedScenarios: [],
  },
  {
    id: 'chaos-8-4', title: 'The Impatient Guard Keeps Shooting the Slow Starter', injectionScript: 'impatientProbe()',
    symptom: 'The new version takes almost two minutes to start. The pods keep restarting before they ever become ready.',
    imagineAnalogy: 'The new employee needs two minutes to put on the uniform. The guard at the door checks after thirty seconds, sees nobody, checks again, and gives up: he fires the employee and hires another one, who is equally slow.',
    diagnosticTrail: [
      { instruction: 'Look at the pods: look at the RESTARTS column.', command: 'kubectl get pods', validation: out('shop-app-'), hintAfterAttempts: 2, hintText: 'kubectl get pods. Pods that never become ready and keep a growing restart count.' },
      { instruction: 'Ask a shop-app pod what happened (copy a name).', command: 'kubectl describe pod shop-app-<name>', validation: out('Liveness probe failed'), hintAfterAttempts: 2, hintText: 'kubectl describe pod NAME. Look for Unhealthy and Killing in the Events.' },
    ],
    exactFix: [
      { instruction: 'Give the slow starter a startup probe: no liveness checks until it has had up to three minutes to boot.', command: 'nano k8s/app.yaml', snippet: { title: 'k8s/app.yaml', text: k8sApp({ image: SLOW_IMAGE }) }, validation: fact('k8sAppFileStartup', true), hintAfterAttempts: 2, hintText: 'Paste the manifest with the startupProbe (failureThreshold 18 x period 10 = 180 s).' },
      { instruction: 'Apply it.', command: 'kubectl apply -f k8s/app.yaml', validation: fact('k8sStartupProbe', true), hintAfterAttempts: 2, hintText: 'kubectl apply -f k8s/app.yaml' },
      { instruction: 'Wait: the rollout takes a few minutes of simulated time.', command: 'kubectl rollout status deployment/shop-app', validation: out('successfully rolled out'), hintAfterAttempts: 2, hintText: 'kubectl rollout status deployment/shop-app' },
    ],
    lesson: 'A liveness probe kills a container that is stuck; it must not start before the app can answer. For a slow start use a startup probe, which holds the other probes off until it succeeds once.',
    relatedScenarios: [],
  },
]

// ---------- the stage ----------

export const STAGE_8: CourseStage = {
  id: 'stage-8-kubernetes', number: 8, title: 'Kubernetes Production Orchestration', eraName: 'The Autonomous Fleet Commander',
  imagineCard: {
    headline: 'The Autonomous Fleet Commander',
    analogy: [
      'Imagine you stop driving the delivery trucks yourself and hire an autonomous fleet commander.',
      'You hand the commander a written order: "keep three shop trucks on the road, each with this cargo, each allowed this much fuel." That order is a manifest, and the commander keeps it true all day. If a truck breaks down, he sends a replacement. If you change the cargo, he swaps trucks one at a time so the road is never empty. If a crowd arrives, he adds trucks; when it leaves, he sends them home.',
      'A Pod is one truck. A Deployment is the standing order for identical trucks. A Service is the phone number of the dispatch office: the trucks come and go, the number stays. An Ingress is the front gate that routes visitors by name. A ConfigMap is the settings card in the cab; a Secret is the key safe.',
      'The database is different: it must keep its cargo. A StatefulSet gives it a name that never changes (db-0) and its own warehouse (a volume) that survives when the truck is replaced.',
      'Probes are the commander\'s three questions: "have you finished starting?" (startup), "are you ready for visitors?" (readiness) and "are you still alive?" (liveness). A truck that answers no to the last one is replaced.',
    ].join('\n\n'),
    mappingTable: {
      id: 'stage8-imagine-map', title: 'The fleet, translated', columns: ['Concept', 'In the Analogy'],
      rows: [
        ['Manifest (YAML)', 'The written order you hand the commander'],
        ['Pod', 'One truck'],
        ['Deployment / ReplicaSet', 'The standing order: N identical trucks, replaced one at a time on a change'],
        ['Service', 'The dispatch office phone number: stable while trucks change'],
        ['Ingress', 'The front gate that routes visitors by host name and path'],
        ['ConfigMap / Secret', 'The settings card / the key safe'],
        ['StatefulSet + volume claim', 'A named truck with its own warehouse'],
        ['Probes', 'Started? Ready? Still alive?'],
        ['HPA', 'The commander adds trucks when the crowd grows'],
        ['kubectl', 'Your radio to the commander'],
      ],
    },
    illustrationPrompt: 'Warm flat illustration of a fleet depot at dusk. A friendly commander at a glowing map table with a written order, small trucks leaving the depot in a neat row, one broken truck being replaced by a new one, a front gate with a sign, a safe with keys, and a named truck beside a warehouse labelled db-0. Pastel, friendly, minimal text.',
  },
  architectureFlow: [
    {
      id: 'stage-8-layout', kind: 'ascii', title: 'Stage 8 layout: the cluster', caption: 'You describe the state you want; the control loop makes it true and keeps it true.',
      asciiArt: `                 kubectl apply -f k8s/
                        │
                ┌───────▼────────┐   control loop: compare wanted and actual,
                │  API + control │   create / replace / remove pods, every second
                └───────┬────────┘
   Ingress shop.localtest.me ──▶ Service shop-app ──▶ shop-app pods (Deployment, 3+)
                                         │ envFrom: ConfigMap shop-config, Secret shop-secret
                                         └──▶ Service db ──▶ db-0 (StatefulSet) ──▶ volume pgdata-db-0
   HPA: 3 to 10 pods, aims at 70 % of the CPU each pod asked for
   nodes: learning-control-plane, learning-worker`,
    },
    {
      id: 'stage-8-mermaid', kind: 'mermaid-flowchart', title: 'Stage 8 as a flowchart',
      mermaidCode: `flowchart LR
    U[Visitor] --> ING[Ingress<br/>shop.localtest.me]
    ING --> SVC[Service shop-app]
    SVC --> P1[Pod shop-app 1]
    SVC --> P2[Pod shop-app 2]
    SVC --> P3[Pod shop-app 3]
    P1 --> DBS[Service db]
    P2 --> DBS
    P3 --> DBS
    DBS --> DB[(db-0 StatefulSet)]
    DB --- PVC[(volume claim pgdata-db-0)]
    CM[ConfigMap + Secret] -. envFrom .-> P1
    HPA[HPA 3 to 10] -. scales .-> DEP[Deployment shop-app]
    DEP -. owns .-> P1`,
      asciiArt: `visitor ─▶ ingress ─▶ service ─▶ 3 pods ─▶ service db ─▶ db-0 ─▶ volume
                         ▲                ▲
                  rolling updates     ConfigMap, Secret`,
    },
    {
      id: 'stage-8-before-after', kind: 'before-after-diff', title: 'What changed since Stage 7', caption: 'Operations became a description that the cluster keeps true.',
      beforeAscii: `BEFORE (Stage 7)
┌────────────────────────────────────┐
│ one server, compose up -d          │
│ scaling = edit file, run commands  │
│ a crash = wait for a human         │
│ a deploy = a few seconds of outage │
└────────────────────────────────────┘`,
      afterAscii: `AFTER (Stage 8)
┌──────────────────────────────────────────┐
│ many pods across nodes, described in YAML│
│ replicas, autoscaling, self-healing      │
│ rolling updates and instant undo         │
│ probes decide who gets traffic           │
└──────────────────────────────────────────┘`,
    },
  ],
  labs: LABS_8,
  extraTables: [
    {
      id: 'stage8-command-map', title: 'The Stage 8 toolbox in plain English', columns: ['Command', 'What it does', 'Trap'],
      rows: [
        ['kubectl apply -f file.yaml', 'Make the cluster match the file (create or change).', 'Edit the file, not the cluster, so the file stays the truth.'],
        ['kubectl get pods [-w]', 'List pods; -w prints every change.', 'READY 0/1 Running means started but not ready for traffic.'],
        ['kubectl describe pod NAME', 'Everything about one pod, with its Events.', 'The Events at the bottom explain Pending, ImagePullBackOff and failed probes.'],
        ['kubectl logs NAME [--previous]', 'What the container printed (before its last crash).', 'A crash-looping pod only explains itself with --previous.'],
        ['kubectl rollout status | history | undo | restart', 'Watch, list, revert or redo a rollout.', 'Config and Secrets are read at start: restart after changing them.'],
        ['kubectl set image deployment/X app=IMAGE', 'Roll out a new image.', 'A wrong tag leaves the new pods in ImagePullBackOff and the old ones serving.'],
        ['kubectl delete pod NAME', 'Remove one pod; the Deployment replaces it.', 'Delete the Deployment (or edit the file) to stop it for good.'],
        ['kubectl get hpa', 'Real versus target CPU use and the replica count.', 'Percentages are of the pods\' requests, not of the machine.'],
        ['kubectl port-forward svc/X 8080:80', 'A private tunnel to a Service.', 'It is a debugging tool, not how users reach the shop.'],
      ],
    },
  ],
  chaosLabs: CHAOS_8,
  painPointTable: {
    id: 'stage8-pain', title: 'Where Kubernetes still hurts (the next frontier)', columns: ['#', 'Pain', 'Root Cause', 'What teams add next'],
    rows: [
      ['P8.1', 'The same manifests are copied per environment (dev, staging, prod) with small differences, and they drift.', 'Plain YAML has no templating or inheritance.', 'Helm or Kustomize, GitOps (Argo CD, Flux).'],
      ['P8.2', 'Secrets are only base64 in a file and in the cluster: anyone with read access can decode them.', 'Base64 is encoding, not encryption.', 'Sealed Secrets, an external secrets manager, encryption at rest.'],
      ['P8.3', 'Requests are guesses: too high wastes nodes, too low gets pods throttled or evicted.', 'Capacity is configured by humans before the load is known.', 'Right-sizing from metrics, the cluster autoscaler, resource quotas.'],
      ['P8.4', 'A problem spans many pods and nodes, and kubectl logs shows one pod at a time.', 'Logs, metrics and traces are scattered.', 'Prometheus + Grafana, centralised logging, distributed tracing.'],
    ],
  },
  cheatSheet: {
    id: 'stage8-cheatsheet', title: 'Stage 8 cheat sheet: the fleet in plain English', columns: ['Item', 'What it is (plain English)', 'Where you see it', 'Trap'],
    rows: [
      ['Pod', 'One truck: a container with its own address.', 'kubectl get pods', 'Pods are disposable: never rely on one staying alive.'],
      ['Deployment', 'The standing order for N identical pods.', 'kubectl get deploy', 'READY 2/3 means one pod is missing or not ready.'],
      ['Service', 'A stable name for a changing set of pods.', 'kubectl describe svc', 'No endpoints means no ready pod matches the selector.'],
      ['Ingress', 'The gate that maps host and path to a Service.', 'kubectl get ingress', 'It needs a Service with ready pods behind it.'],
      ['ConfigMap / Secret', 'Settings and keys injected as environment.', 'envFrom in the pod', 'Read at start: restart pods after a change.'],
      ['StatefulSet + PVC', 'A named pod with its own disk.', 'kubectl get pvc', 'A claim for a storage class that does not exist stays Pending.'],
      ['Probes', 'startup / readiness / liveness.', 'kubectl describe pod', 'A liveness probe that starts too early kills a slow app.'],
      ['requests / limits', 'What a pod reserves / may use at most.', 'resources in the manifest', 'The scheduler sums requests, not real usage.'],
      ['HPA', 'Adds and removes pods from CPU use.', 'kubectl get hpa', 'It needs requests to compute percentages.'],
    ],
  },
  unlockGate: {
    description: 'To finish the course: complete the lab, reproduce and fix Chaos 8.4 (the impatient probe), pass the quiz, and show a healthy cluster with the shop answering through its ingress.',
    requiredLabIds: LABS_8.map((l) => l.id),
    requiredChaosIds: ['chaos-8-4'],
    checks: [
      { id: 'gate-pods', label: 'Show the pods (kubectl get pods): the database and the shop pods are 1/1', commandPattern: '^kubectl\\s+get\\s+pods?\\s*$', rule: out('db-0', '1/1') },
      { id: 'gate-ingress', label: 'Ask the shop through its host name and get {"status":"UP"}', commandPattern: '^curl\\s+(-\\S+\\s+)*https?://shop\\.localtest\\.me/api/health\\s*$', rule: out('"status":"UP"') },
    ],
    quiz: {
      id: 'quiz-8', title: 'Stage 8 check-in', passMark: 0.8,
      questions: [
        { id: 'q1', prompt: 'You delete one pod of a Deployment with three replicas. What happens?', options: ['The Deployment now has two pods until you apply again', 'The Deployment creates a replacement because it keeps the wanted number true', 'The whole Deployment is deleted', 'Nothing, the pod comes back by itself without the Deployment'], answerIndex: 1, explanation: 'The controller compares what you asked for with what exists and creates the missing pod.' },
        { id: 'q2', prompt: 'A pod shows CrashLoopBackOff. Which command shows why the last run died?', options: ['kubectl get nodes', 'kubectl logs POD --previous', 'kubectl scale', 'kubectl port-forward'], answerIndex: 1, explanation: 'The container has been replaced; --previous prints the output of the run that crashed.' },
        { id: 'q3', prompt: 'A pod is Pending and describe says "Insufficient cpu". What is the problem?', options: ['The image is missing', 'The sum of CPU requests does not fit on any node', 'The probes are wrong', 'The Secret is missing'], answerIndex: 1, explanation: 'The scheduler places pods by their requests. Ask for what the app needs, or add capacity.' },
        { id: 'q4', prompt: 'An app needs about two minutes to start and keeps getting killed by its liveness probe. What is the right fix?', options: ['Remove all probes', 'Add a startup probe that gives the boot enough time', 'Add more replicas', 'Raise the memory limit'], answerIndex: 1, explanation: 'A startup probe holds the liveness and readiness probes back until the app has started.' },
        { id: 'q5', prompt: 'You fixed a typo in a Secret and applied it, but the running pods still fail. Why?', options: ['Secrets cannot be changed', 'Environment values are read when the container starts, so the pods must be restarted', 'The cluster caches Secrets for a day', 'The Service points at the old Secret'], answerIndex: 1, explanation: 'Restart the rollout so new pods start with the corrected value.' },
      ],
    },
  },
}

validateStage(STAGE_8)

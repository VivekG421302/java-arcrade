// Stage 8 (Kubernetes): the manifests the lab and the incidents are made of. (The world builder `enterStage8` comes with phase 8b.)

export const K8S_CONFIG = `apiVersion: v1
kind: ConfigMap
metadata:
  name: shop-config
data:
  DB_URL: jdbc:postgresql://db:5432/shopdb
  DB_USER: shopuser
  POSTGRES_DB: shopdb
  POSTGRES_USER: shopuser
`

export const K8S_SECRET = `apiVersion: v1
kind: Secret
metadata:
  name: shop-secret
type: Opaque
stringData:
  POSTGRES_PASSWORD: ShopPass123!
  DB_PASSWORD: ShopPass123!
`

/** Chaos 8.1: one letter wrong in the key name. */
export const K8S_SECRET_TYPO = K8S_SECRET.replace('  DB_PASSWORD: ShopPass123!', '  DB_PASSW0RD: ShopPass123!')

export const K8S_DB = `apiVersion: v1
kind: Service
metadata:
  name: db
spec:
  selector:
    app: db
  ports:
    - port: 5432
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: db
spec:
  serviceName: db
  replicas: 1
  selector:
    matchLabels:
      app: db
  template:
    metadata:
      labels:
        app: db
    spec:
      containers:
        - name: postgres
          image: postgres:16-alpine
          envFrom:
            - configMapRef:
                name: shop-config
            - secretRef:
                name: shop-secret
          ports:
            - containerPort: 5432
          volumeMounts:
            - name: pgdata
              mountPath: /var/lib/postgresql/data
  volumeClaimTemplates:
    - metadata:
        name: pgdata
      spec:
        accessModes: ["ReadWriteOnce"]
        resources:
          requests:
            storage: 1Gi
`

/** Chaos 8.3 (second kind): the claim asks for a storage class that does not exist. */
export const K8S_DB_BAD_STORAGE = K8S_DB.replace('      spec:\n        accessModes', '      spec:\n        storageClassName: fast-ssd\n        accessModes')

export const APP_IMAGE = 'registry.example.com/shop:1.0.0-baseline'
export const APP_IMAGE_V2 = 'registry.example.com/shop:1.0.1-b4c5d6e'

export const k8sApp = (o: { image?: string; replicas?: number; cpu?: string; probes?: boolean; liveDelay?: number } = {}) => `apiVersion: v1
kind: Service
metadata:
  name: shop-app
spec:
  selector:
    app: shop-app
  ports:
    - port: 80
      targetPort: 8080
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: shop-app
spec:
  replicas: ${o.replicas ?? 3}
  selector:
    matchLabels:
      app: shop-app
  template:
    metadata:
      labels:
        app: shop-app
    spec:
      containers:
        - name: app
          image: ${o.image ?? APP_IMAGE}
          ports:
            - containerPort: 8080
          envFrom:
            - configMapRef: { name: shop-config }
            - secretRef: { name: shop-secret }
          resources:
            requests: { cpu: ${o.cpu ?? '100m'}, memory: 256Mi }
            limits: { cpu: 1, memory: 512Mi }
${o.probes === false ? '' : `          startupProbe:
            httpGet: { path: /actuator/health, port: 8080 }
            periodSeconds: 10
            failureThreshold: 18
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: 8080 }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: 8080 }
            periodSeconds: 10
            failureThreshold: 3
`}`

/** Chaos 8.4: the probes of an impatient guard: no startup probe, the liveness check starts after 30 s and gives up after two misses. */
export const K8S_APP_IMPATIENT = k8sApp({ image: 'registry.example.com/shop:1.0.0-slowboot', probes: false }).replace('          resources:', `          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: 8080 }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: 8080 }
            initialDelaySeconds: 30
            periodSeconds: 30
            failureThreshold: 2
          resources:`)

export const K8S_HPA = `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: shop-app
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: shop-app
  minReplicas: 3
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
`

export const K8S_INGRESS = `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
spec:
  ingressClassName: nginx
  rules:
    - host: shop.localtest.me
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: shop-app
                port:
                  number: 80
`

// ---------------------------------------------------------------------------------------------------------------------------------------
// The world builders
// ---------------------------------------------------------------------------------------------------------------------------------------
import { parseYamlAll } from './yaml'
import { applyDoc, emptyK8s, hashTpl, k8s, runK8s } from './k8s'
import { enterStage7 } from './stage7world'
import { ci } from './ci'
import { mkdirp, writeFile } from './fs'
import { LOCAL_PROJECT, syncWorld, type World } from './world'

const K8S_DIR = `${LOCAL_PROJECT}/k8s`

export function enterStage8(w: World) {
  enterStage7(w)                     // the laptop project and the registry machinery
  w.x.docker = undefined
  w.state.stage = 8
  const reg = ci(w).registry
  const mk = (tag: string, sha: string, bugs: string[] = []) => { reg[tag] = { tag, sha, bugs, at: w.clock - 86_400 } }
  mk('1.0.0-baseline', 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678')
  mk('1.0.1-b4c5d6e', 'b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7')
  mk('1.0.0-slowboot', 'c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f001122334', ['slowboot'])
  w.x.k8s = emptyK8s(w)
  mkdirp(w.fs.local, K8S_DIR, 'learner', w.clock)   // the lab saves its manifests here with nano
  syncWorld(w)
}

/** Apply manifest text the way `kubectl apply -f` does, silently. */
function applyText(w: World, text: string) { for (const d of parseYamlAll(text)) { const r = applyDoc(w, d); if (r.err) throw new Error(r.err) } }
function put(w: World, name: string, text: string) { mkdirp(w.fs.local, K8S_DIR, 'learner', w.clock); writeFile(w.fs.local, `${K8S_DIR}/${name}`, text, 'learner', w.clock) }
function healthyStack(w: World) {
  for (const [n, t] of [['config.yaml', K8S_CONFIG], ['secret.yaml', K8S_SECRET], ['db.yaml', K8S_DB], ['app.yaml', k8sApp()], ['ingress.yaml', K8S_INGRESS]] as [string, string][]) { put(w, n, t); applyText(w, t) }
  runK8s(w, 120)
}
function restartApp(w: World) {
  const k = k8s(w)
  const wl = k.workloads.find((x) => x.name === 'shop-app')!
  wl.tpl = { ...wl.tpl, restartedAt: k.t }; wl.hash = hashTpl(wl.tpl)
}

/** Chaos 8.1, "The Warehouse Door Opens With the Wrong Key Name": a typo in a Secret key, so the new pods cannot start. */
export function chaos81(w: World) {
  enterStage8(w); healthyStack(w)
  put(w, 'secret.yaml', K8S_SECRET_TYPO); applyText(w, K8S_SECRET_TYPO); restartApp(w); runK8s(w, 70)
  syncWorld(w)
}
/** Chaos 8.2, "The Cargo Label Names a Crate That Does Not Exist": the image tag was mistyped. */
export function chaos82(w: World) {
  enterStage8(w); healthyStack(w)
  const bad = k8sApp({ image: 'registry.example.com/shop:1.0.9-wrongtag' })
  put(w, 'app.yaml', bad); applyText(w, bad); runK8s(w, 40)
  syncWorld(w)
}
/** Chaos 8.3, "The Harbour Has Only Two Free Docks": the pods ask for more CPU than two nodes have. */
export function chaos83(w: World) {
  enterStage8(w); healthyStack(w)
  const big = k8sApp({ cpu: '900m', replicas: 3 })
  put(w, 'app.yaml', big); applyText(w, big); runK8s(w, 100)
  syncWorld(w)
}
/** Chaos 8.4, "The Impatient Guard Keeps Shooting the Slow Starter": a slow app and a liveness probe that gives up too soon. */
export function chaos84(w: World) {
  enterStage8(w)
  for (const [n, t] of [['config.yaml', K8S_CONFIG], ['secret.yaml', K8S_SECRET], ['db.yaml', K8S_DB]] as [string, string][]) { put(w, n, t); applyText(w, t) }
  runK8s(w, 30)
  put(w, 'app.yaml', K8S_APP_IMPATIENT); applyText(w, K8S_APP_IMPATIENT); put(w, 'ingress.yaml', K8S_INGRESS); applyText(w, K8S_INGRESS)
  runK8s(w, 210)
  syncWorld(w)
}

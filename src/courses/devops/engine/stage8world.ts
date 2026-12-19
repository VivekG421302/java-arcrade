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

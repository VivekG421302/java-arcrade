// The Stage 4 starting world: the finished Stage 3 shop, plus Docker installed, the project's sources on the server, and the
// systemd copy of the app stopped so port 8080 is free for a container. The learner writes the Dockerfile and .dockerignore.
import { enterStage3 } from './stage3world'
import { addNetwork, buildImage, dk, emptyDocker, runContainer, settleDocker } from './docker'
import { disableUnit, stopUnit } from './systemd'
import { mkdirp, writeFile } from './fs'
import { syncWorld, type World } from './world'

export const PROJECT_DIR = '/home/ubuntu/shop-app'

export const DOCKERFILE_SHOP = `# ---- Stage 1: the build kitchen (only needed to compile; thrown away after) ----
FROM maven:3.9-eclipse-temurin-17 AS builder
WORKDIR /build
COPY pom.xml .
RUN mvn dependency:go-offline          # cache layer trick: deps cached unless pom.xml changes
COPY src ./src
RUN mvn clean package -DskipTests

# ---- Stage 2: the shipping container (tiny, production-only) ----
FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=builder /build/target/*.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java","-XX:+UseG1GC","-Xms256m","-Xmx768m","-jar","app.jar"]
`

export const DOCKERIGNORE = `target/
*.log
.git/
.idea/
`

export const DB_ENV = { POSTGRES_DB: 'shopdb', POSTGRES_USER: 'shopuser', POSTGRES_PASSWORD: 'ShopPass123!' }
export const APP_ENV = { DB_URL: 'jdbc:postgresql://db:5432/shopdb', DB_USER: 'shopuser', DB_PASSWORD: 'ShopPass123!' }

export function enterStage4(w: World) {
  enterStage3(w)
  const r = w.fs.remote, t = w.clock
  // the host's own copy of the app steps aside: the container will own port 8080
  stopUnit(w, 'springboot')
  disableUnit(w, 'springboot')
  // the project the learner packs into a container
  mkdirp(r, `${PROJECT_DIR}/src/main/java/com/shop`, 'ubuntu', t)
  mkdirp(r, `${PROJECT_DIR}/src/main/resources`, 'ubuntu', t)
  writeFile(r, `${PROJECT_DIR}/pom.xml`, '<project>\n  <artifactId>shop-app</artifactId>\n  <version>1.0.0</version>\n</project>\n', 'ubuntu', t - 5 * 86_400)
  writeFile(r, `${PROJECT_DIR}/src/main/java/com/shop/ShopApplication.java`, 'package com.shop;\npublic class ShopApplication {}\n', 'ubuntu', t - 5 * 86_400)
  writeFile(r, `${PROJECT_DIR}/src/main/resources/application.properties`, 'server.port=8080\n', 'ubuntu', t - 5 * 86_400)
  w.x.docker = { ...emptyDocker(), installed: true }
  w.state.stage = 4
  syncWorld(w)
}

/** An incident starts from a clean Stage 4 shop, whatever the learner did in the labs. */
function freshStage4(w: World) {
  const r = w.fs.remote
  for (const p of Object.keys(r)) if (p.startsWith(`${PROJECT_DIR}/`) || p === PROJECT_DIR) delete r[p]
  w.x.docker = undefined
}

/** The packed image: what Lab 4.1 produces. */
function withImage(w: World) {
  writeFile(w.fs.remote, `${PROJECT_DIR}/Dockerfile`, DOCKERFILE_SHOP, 'ubuntu', w.clock)
  writeFile(w.fs.remote, `${PROJECT_DIR}/.dockerignore`, DOCKERIGNORE, 'ubuntu', w.clock)
  const res = buildImage(w, w.fs.remote, PROJECT_DIR, 'shop:1.0', `${PROJECT_DIR}/Dockerfile`)
  if (!res.ok) throw new Error(res.err.join('\n'))
  addNetwork(w, 'shopnet')
}

/** Chaos 4.1, "The Dock Safety Officer Slams the Kitchen": the JVM may use 768 MB inside a 512 MB container. */
export function chaos41(w: World) {
  freshStage4(w); enterStage4(w); withImage(w)
  runContainer(w, { name: 'db', image: 'postgres:16-alpine', env: DB_ENV, net: 'shopnet', volume: 'pgdata' })
  runContainer(w, { name: 'shop-app', image: 'shop:1.0', env: APP_ENV, net: 'shopnet', ports: [{ host: 8080, ctr: 8080 }], mem: 512 * 1024 * 1024 })
  w.clock += 20
  settleDocker(w)
  syncWorld(w)
}

/** Chaos 4.2, "The Crates Thrown Into the Ocean": the db container was recreated without a volume, so its tables are gone. */
export function chaos42(w: World) {
  freshStage4(w); enterStage4(w); withImage(w)
  const db = runContainer(w, { name: 'db', image: 'postgres:16-alpine', env: DB_ENV, net: 'shopnet' })
  db.tmp.orders = [['1'], ['2'], ['3']]
  // the first container had data; someone ran docker rm and docker run again, and the new one starts empty
  dk(w).containers = dk(w).containers.filter((c) => c !== db)
  runContainer(w, { name: 'db', image: 'postgres:16-alpine', env: DB_ENV, net: 'shopnet' })
  runContainer(w, { name: 'shop-app', image: 'shop:1.0', env: APP_ENV, net: 'shopnet', ports: [{ host: 8080, ctr: 8080 }] })
  syncWorld(w)
}

/** Chaos 4.3, "The Kitchen Knocks on Its Own Container Wall": DB_URL says localhost, so the app knocks on its own wall. */
export function chaos43(w: World) {
  freshStage4(w); enterStage4(w); withImage(w)
  runContainer(w, { name: 'db', image: 'postgres:16-alpine', env: DB_ENV, net: 'shopnet', volume: 'pgdata' })
  runContainer(w, { name: 'shop-app', image: 'shop:1.0', env: { ...APP_ENV, DB_URL: 'jdbc:postgresql://localhost:5432/shopdb' }, net: 'shopnet', ports: [{ host: 8080, ctr: 8080 }] })
  syncWorld(w)
}

/** Drill BF-34: a forgotten container still publishes port 8080. */
export function drillPortTaken(w: World) {
  freshStage4(w); enterStage4(w); withImage(w)
  runContainer(w, { name: 'db', image: 'postgres:16-alpine', env: DB_ENV, net: 'shopnet', volume: 'pgdata' })
  runContainer(w, { name: 'old-shop', image: 'shop:1.0', env: APP_ENV, net: 'shopnet', ports: [{ host: 8080, ctr: 8080 }] })
  w.clock += 30
  settleDocker(w)
  syncWorld(w)
}

/** Drill BF-36: the image was built from a Dockerfile without a USER line. */
export function drillRunsAsRoot(w: World) {
  freshStage4(w); enterStage4(w); withImage(w)
  writeFile(w.fs.remote, `${PROJECT_DIR}/Dockerfile`, DOCKERFILE_SHOP.replace(/^USER app\n/m, ''), 'ubuntu', w.clock)
  const res = buildImage(w, w.fs.remote, PROJECT_DIR, 'shop:1.0', `${PROJECT_DIR}/Dockerfile`)
  if (!res.ok) throw new Error(res.err.join('\n'))
  syncWorld(w)
}

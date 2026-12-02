// Stage 5 (Docker Compose): the files the lab and the incidents are made of. (The world builder `enterStage5` comes with phase 5b.)

export const COMPOSE_SHOP = `name: shop
services:
  nginx:
    image: nginx:1.27-alpine
    ports: ["80:80", "443:443"]
    volumes: ["./nginx/conf.d:/etc/nginx/conf.d:ro"]
    depends_on: [app]
    networks: [frontend]

  app:
    build: .
    environment:
      DB_URL: jdbc:postgresql://db:5432/shopdb
      DB_USER: shopuser
      DB_PASSWORD: \${DB_PASSWORD}
      REDIS_HOST: redis
    depends_on:
      db:
        condition: service_healthy
    networks: [frontend, backend]
    restart: unless-stopped

  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: shopdb
      POSTGRES_USER: shopuser
      POSTGRES_PASSWORD: \${DB_PASSWORD}
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U shopuser -d shopdb"]
      interval: 5s
      timeout: 3s
      retries: 10
    networks: [backend]

  redis:
    image: redis:7-alpine
    networks: [backend]

volumes:
  pgdata:

networks:
  frontend:
  backend:
`

export const NGINX_CONF = `server {
    listen 80;
    location / {
        proxy_pass http://app:8080;
        proxy_set_header Host $host;
    }
}
`

export const ENV_FILE_5 = 'DB_PASSWORD=ShopPass123!\n'

/** Chaos 5.1: no healthcheck on db and a plain depends_on, so "started" is taken to mean "ready". */
export const COMPOSE_BOOT_RACE = COMPOSE_SHOP
  .replace('    depends_on:\n      db:\n        condition: service_healthy\n', '    depends_on: [db]\n')
  .replace(/    healthcheck:\n(      .*\n)+/, '')

/** Chaos 5.2: the app is only on the frontend network, so the backstage name `db` does not exist for it. */
export const COMPOSE_WRONG_NET = COMPOSE_SHOP.replace('    networks: [frontend, backend]\n    restart: unless-stopped', '    networks: [frontend]\n    restart: unless-stopped')

/** Chaos 5.3: `$$` escapes the dollar, so the app receives the words "${DB_PASSWORD}" instead of the password. */
export const COMPOSE_LITERAL_PW = COMPOSE_SHOP.replace('      DB_PASSWORD: ${DB_PASSWORD}\n      REDIS_HOST', () => '      DB_PASSWORD: $${DB_PASSWORD}\n      REDIS_HOST')

// ---------- the Stage 5 world and its incidents ----------

import { enterStage4, DOCKERFILE_SHOP, DOCKERIGNORE } from './stage4world'
import { composeUp, loadProject } from './compose'
import { silentCtx, SHOP_DIR } from './composefacts'
import { emptyDocker } from './docker'
import { mkdirp, writeFile } from './fs'
import { nginxStop } from './nginx'
import { syncWorld, type World } from './world'

/**
 * Stage 5 starts from the Stage 4 shop with Docker installed and no containers running: the host's nginx is stopped (the nginx container
 * will own ports 80 and 443), the project holds the Dockerfile from Stage 4 and the nginx config, and the learner writes docker-compose.yml and .env.
 */
export function enterStage5(w: World) {
  enterStage4(w)
  nginxStop(w)                                   // the host's own nginx steps aside: the nginx container will own ports 80 and 443
  if (w.x.sd.units.nginx) w.x.sd.units.nginx.enabled = false
  const r = w.fs.remote, t = w.clock
  mkdirp(r, `${SHOP_DIR}/nginx/conf.d`, 'ubuntu', t)
  writeFile(r, `${SHOP_DIR}/nginx/conf.d/default.conf`, NGINX_CONF, 'ubuntu', t - 3 * 86_400)
  writeFile(r, `${SHOP_DIR}/Dockerfile`, DOCKERFILE_SHOP, 'ubuntu', t - 2 * 86_400)
  writeFile(r, `${SHOP_DIR}/.dockerignore`, DOCKERIGNORE, 'ubuntu', t - 2 * 86_400)
  w.x.docker = { ...emptyDocker(), installed: true }
  w.state.stage = 5
  syncWorld(w)
}

/** An incident starts from a clean Stage 5 shop, whatever the learner did in the lab. */
function freshStage5(w: World) {
  const r = w.fs.remote
  for (const p of [`${SHOP_DIR}/docker-compose.yml`, `${SHOP_DIR}/.env`]) delete r[p]
  w.x.docker = undefined
}

function withStack(w: World, compose: string) {
  const r = w.fs.remote, t = w.clock
  writeFile(r, `${SHOP_DIR}/docker-compose.yml`, compose, 'ubuntu', t)
  writeFile(r, `${SHOP_DIR}/.env`, ENV_FILE_5, 'ubuntu', t, '600')
  const c = silentCtx(w)
  const res = loadProject(c, SHOP_DIR, {})
  if (!('project' in res)) throw new Error(res.err.join('\n'))
  const code = composeUp(c, res.project, { build: true, force: false, only: [] })
  if (code !== 0) throw new Error('compose up failed while building an incident')
  syncWorld(w)
}

/** Chaos 5.1, "The Musicians Started Playing Before the Drummer Sat Down": no health gate on the database. */
export function chaos51(w: World) { freshStage5(w); enterStage5(w); withStack(w, COMPOSE_BOOT_RACE) }

/** Chaos 5.2, "Two Musicians in Different Rooms": the app is not on the network the database lives on. */
export function chaos52(w: World) { freshStage5(w); enterStage5(w); withStack(w, COMPOSE_WRONG_NET) }

/** Chaos 5.3, "The Score Has a Blank Where the Password Should Be": a `$$` turned the placeholder into plain text. */
export function chaos53(w: World) { freshStage5(w); enterStage5(w); withStack(w, COMPOSE_LITERAL_PW) }

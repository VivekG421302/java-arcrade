// Stage 5: Multi-Container Orchestration with Docker Compose. Source: spec sections 5A-5D.
import type { ChaosIncident, CourseStage, InteractiveLab, PlaygroundSpec, TopologyNode } from '../types'
import { LOCAL_FS, REMOTE_FS } from './stage1'
import { validateStage } from './validate'
import { COMPOSE_SHOP, ENV_FILE_5 } from '../engine/stage5world'

const SSH_RX = '^ssh\\s+(-i\\s+\\S+\\s+)?ubuntu@(203\\.0\\.113\\.10|shop\\.example\\.com)\\s*$'
const ENV_CMD = 'echo "DB_PASSWORD=ShopPass123!" > .env && chmod 600 .env'
const PROBE_SQL = 'docker compose exec db psql -U shopuser -d shopdb -c "CREATE TABLE probe(id int); INSERT INTO probe VALUES (1);"'
const SELECT_PROBE = 'docker compose exec db psql -U shopuser -d shopdb -c "SELECT * FROM probe;"'

// ---------- playground ----------
// Same node ids as before, so the badges derive from the world; in Docker worlds they come from the containers.

export const TOPOLOGY_NODES_5: TopologyNode[] = [
  { id: 'customer', name: 'Customer browser', kind: 'laptop', x: 10, y: 16, edges: [{ to: 'nginx', protocol: 'HTTP', port: 80, label: 'HTTP :80' }] },
  { id: 'nginx', name: 'nginx container', kind: 'proxy', x: 43, y: 16, edges: [{ to: 'app', protocol: 'HTTP', port: 8080, label: 'proxy_pass app:8080' }] },
  { id: 'app', name: 'app container', kind: 'app', x: 76, y: 16, edges: [{ to: 'db', protocol: 'JDBC', port: 5432, label: 'db:5432' }, { to: 'redis', protocol: 'TCP', port: 6379, label: 'redis:6379' }] },
  { id: 'redis', name: 'redis container', kind: 'cache', x: 43, y: 45, edges: [] },
  { id: 'db', name: 'db container + pgdata', kind: 'database', x: 76, y: 74, edges: [] },
  { id: 'laptop', name: 'Your laptop', kind: 'laptop', x: 10, y: 74, edges: [{ to: 'vps', protocol: 'SSH', port: 22, label: 'SSH :22' }] },
  { id: 'vps', name: 'Docker host (the VPS)', kind: 'ci', x: 43, y: 74, edges: [{ to: 'app', protocol: 'TCP', label: 'runs the stack' }] },
]

export const PLAYGROUND_STAGE5: PlaygroundSpec = {
  layout: 'split-vertical',
  terminal: { shell: 'bash', supportedCommands: ['everything from Stages 1 to 4', 'docker compose config', 'docker compose up -d --build', 'docker compose ps', 'docker compose logs', 'docker compose exec', 'docker compose down', 'docker network inspect', 'nano'], filesystem: LOCAL_FS, remoteFilesystem: REMOTE_FS, editor: 'nano' },
  topology: { nodes: TOPOLOGY_NODES_5, showHealthBadges: true },
  rescueConsole: true,
}

// ---------- labs ----------

export const LABS_5: InteractiveLab[] = [
  {
    id: 'lab-5-1', title: 'Lab 5.1 — The conductor\'s score: one file for the whole stack', environment: 'terminal', estimatedMinutes: 25,
    objective: 'Write one docker-compose.yml that starts nginx, the shop, PostgreSQL and Redis in the right order, wait for the database to be truly ready before the shop starts, and prove the whole orchestra comes back from nothing with two commands.',
    steps: [
      { instruction: 'Log in to the server.', command: 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10', validation: { kind: 'regex', pattern: SSH_RX }, hintAfterAttempts: 2, hintText: 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10' },
      { instruction: 'Go to the project folder. It already has the Dockerfile from Stage 4 and the nginx config.', command: 'cd /home/ubuntu/shop-app && ls', expectedOutput: 'Dockerfile  nginx  pom.xml  src', validation: { kind: 'output-contains-all', args: ['Dockerfile', 'nginx'] }, hintAfterAttempts: 2, hintText: 'cd /home/ubuntu/shop-app && ls' },
      { instruction: 'Write the conductor\'s score: four musicians, two stage areas (networks), one warehouse (volume). Paste it, Ctrl+O, Ctrl+X. Notice the database healthcheck and the shop\'s condition: service_healthy.', command: 'nano docker-compose.yml', snippet: { title: 'docker-compose.yml', text: COMPOSE_SHOP }, validation: { kind: 'state-equals', pattern: 'x.d.composeHealthGate', expected: true }, hintAfterAttempts: 2, hintText: 'Paste the whole snippet. The key lines are the db healthcheck and depends_on with condition: service_healthy.' },
      { instruction: 'Open the locked drawer: the password lives in .env, never in the shared score. Only you may read it (chmod 600).', command: ENV_CMD, validation: { kind: 'state-equals', pattern: 'x.d.envPrivate', expected: true }, hintAfterAttempts: 2, hintText: ENV_CMD },
      { instruction: 'Ask Compose to read the score back with every placeholder filled in. A typo shows up here, before anything starts.', command: 'docker compose config', expectedOutput: 'DB_PASSWORD: ShopPass123!', validation: { kind: 'output-contains-all', args: ['DB_PASSWORD: ShopPass123!', 'condition: service_healthy'] }, hintAfterAttempts: 2, hintText: 'docker compose config (run it in the project folder, next to docker-compose.yml)' },
      { instruction: 'Raise the baton. Watch the event stream: the database must be Healthy BEFORE the shop is Started.', command: 'docker compose up -d --build', expectedOutput: 'Container shop-db-1 Healthy ... Container shop-app-1 Started', validation: { kind: 'output-contains-all', args: ['shop-db-1', 'Healthy', 'shop-app-1', 'Started'] }, hintAfterAttempts: 2, hintText: 'docker compose up -d --build (-d runs in the background, --build builds the shop image first).' },
      { instruction: 'See all four musicians. The database should say (healthy).', command: 'docker compose ps', expectedOutput: 'four services, db (healthy)', validation: { kind: 'output-contains-all', args: ['shop-nginx-1', 'shop-app-1', 'shop-redis-1', '(healthy)'] }, hintAfterAttempts: 2, hintText: 'docker compose ps' },
      { instruction: 'Knock on the front door. The request goes nginx container, then app container, then database.', command: 'curl localhost/api/health', expectedOutput: '{"status":"UP"}', validation: { kind: 'output-contains-all', args: ['"status":"UP"'] }, hintAfterAttempts: 2, hintText: 'curl localhost/api/health (port 80 is the nginx container now).' },
      { instruction: 'Watch the shop\'s log live. Ctrl+C stops watching, not the shop.', command: 'docker compose logs -f app', expectedOutput: 'Tomcat started on port 8080', validation: { kind: 'output-contains-all', args: ['Tomcat started'] }, hintAfterAttempts: 2, hintText: 'docker compose logs -f app, then Ctrl+C when you have seen enough.' },
      { instruction: 'Reach inside the database container and ask it a question.', command: 'docker compose exec db psql -U shopuser -d shopdb -c "SELECT 1;"', expectedOutput: '1', validation: { kind: 'output-contains-all', args: ['(1 row)'] }, hintAfterAttempts: 2, hintText: 'docker compose exec db psql -U shopuser -d shopdb -c "SELECT 1;"' },
      { instruction: 'Put a crate in the warehouse so we can prove it survives.', command: PROBE_SQL, expectedOutput: 'INSERT 0 1', validation: { kind: 'output-contains-all', args: ['INSERT 0 1'] }, hintAfterAttempts: 2, hintText: PROBE_SQL },
      { instruction: 'The big test: tear the whole stage down and raise it again. Containers and networks vanish; the warehouse stays.', command: 'docker compose down && docker compose up -d', expectedOutput: 'Removed ... Healthy ... Started', validation: { kind: 'output-contains-all', args: ['Removed', 'Healthy', 'shop-app-1'] }, hintAfterAttempts: 2, hintText: 'docker compose down && docker compose up -d' },
      { instruction: 'Open the warehouse. The crate should still be there.', command: SELECT_PROBE, expectedOutput: '1 (1 row)', validation: { kind: 'output-contains-all', args: ['(1 row)'] }, hintAfterAttempts: 2, hintText: SELECT_PROBE },
      { instruction: 'And the front door answers again, exactly as before. The whole orchestra fits in one file.', command: 'curl localhost/api/health', expectedOutput: '{"status":"UP"}', validation: { kind: 'output-contains-all', args: ['"status":"UP"'] }, hintAfterAttempts: 2, hintText: 'curl localhost/api/health' },
    ],
  },
]

// ---------- chaos labs ----------

export const CHAOS_5: ChaosIncident[] = [
  {
    id: 'chaos-5-1', title: 'The Singer Walked On Before the Drums', injectionScript: 'bootRace()',
    symptom: 'docker compose up leaves the shop in Restarting. The log says Connection to db:5432 refused. Sometimes it works, sometimes it does not.',
    imagineAnalogy: 'Without a conductor the singer starts on beat 1, but the drummer is still setting up his kit (PostgreSQL runs its init scripts for several seconds on a first boot). The song collapses; the singer walks off and tries again, hoping for luck.',
    diagnosticTrail: [
      { instruction: 'Go to the project folder and read the shop\'s last words.', command: 'cd /home/ubuntu/shop-app && docker compose logs app | head -30', validation: { kind: 'output-contains-all', args: ['refused'] }, hintAfterAttempts: 2, hintText: 'cd /home/ubuntu/shop-app && docker compose logs app | head -30' },
      { instruction: 'Who is playing and who is not?', command: 'docker compose ps', validation: { kind: 'output-contains-all', args: ['shop-app-1', 'Restarting'] }, hintAfterAttempts: 2, hintText: 'docker compose ps. The shop restarts; the database has no (healthy) tag at all.' },
      { instruction: 'Read how the score tells the shop to wait. grep -A4 prints a few lines after each match.', command: 'docker compose config | grep -A4 depends_on', validation: { kind: 'output-contains-all', args: ['service_started'] }, hintAfterAttempts: 2, hintText: 'docker compose config | grep -A4 depends_on. service_started means "the container exists", not "the database is ready".' },
    ],
    exactFix: [
      { instruction: 'Rewrite the score with a healthcheck on the database and condition: service_healthy on the shop.', command: 'nano docker-compose.yml', snippet: { title: 'docker-compose.yml', text: COMPOSE_SHOP }, validation: { kind: 'state-equals', pattern: 'x.d.composeHealthGate', expected: true }, hintAfterAttempts: 2, hintText: 'Paste the canonical score. The healthcheck block belongs to db; depends_on with condition belongs to app.' },
      { instruction: 'Start from a fresh warehouse so the slow first boot is part of the test.', command: 'docker compose down -v', validation: { kind: 'regex', pattern: '^docker\\s+compose\\s+down\\s+-v\\s*$' }, hintAfterAttempts: 2, hintText: 'docker compose down -v (-v also removes the volume)' },
      { instruction: 'Raise the baton again.', command: 'docker compose up -d', validation: { kind: 'output-contains-all', args: ['shop-db-1', 'Healthy', 'shop-app-1', 'Started'] }, hintAfterAttempts: 2, hintText: 'docker compose up -d. Compose now waits for the database.' },
      { instruction: 'All four musicians, the database healthy.', command: 'docker compose ps', validation: { kind: 'output-contains-all', args: ['(healthy)'] }, hintAfterAttempts: 2, hintText: 'docker compose ps' },
      { instruction: 'And the front door.', command: 'curl localhost/api/health', validation: { kind: 'output-contains-all', args: ['"status":"UP"'] }, hintAfterAttempts: 2, hintText: 'curl localhost/api/health' },
    ],
    lesson: 'depends_on alone only orders the start, it does not wait for readiness. Give the database a healthcheck and make the app wait with condition: service_healthy, and the order becomes the same every time.',
    relatedScenarios: ['BF-37'],
  },
  {
    id: 'chaos-5-2', title: 'The Musician Moved Dressing Rooms', injectionScript: 'brokenAlias()',
    symptom: 'Everything shows Up in docker compose ps and the database is healthy, but the health page says DOWN and the shop log says UnknownHostException: db.',
    imagineAnalogy: 'The drummer is playing in dressing room 3, but the singer is in a different building: same theatre, no corridor between them. Compose gives every service a DNS name only on the networks it shares.',
    diagnosticTrail: [
      { instruction: 'Ask the front door.', command: 'cd /home/ubuntu/shop-app && curl localhost/api/health', validation: { kind: 'output-contains-all', args: ['DOWN'] }, hintAfterAttempts: 2, hintText: 'cd /home/ubuntu/shop-app && curl localhost/api/health' },
      { instruction: 'Read the shop\'s log.', command: 'docker compose logs app', validation: { kind: 'output-contains-all', args: ['UnknownHostException: db'] }, hintAfterAttempts: 2, hintText: 'docker compose logs app' },
      { instruction: 'From inside the shop container, can it find the name db? An empty answer means no.', command: 'docker compose exec app getent hosts db', validation: { kind: 'regex', pattern: '^docker\\s+compose\\s+exec\\s+app\\s+getent\\s+hosts\\s+db\\s*$', expected: 'any-exit' }, hintAfterAttempts: 2, hintText: 'docker compose exec app getent hosts db. It prints nothing when the name does not resolve.' },
      { instruction: 'Who is on the backstage network?', command: "docker network inspect shop_backend --format '{{json .Containers}}'", validation: { kind: 'output-contains-all', args: ['shop-db-1'] }, hintAfterAttempts: 2, hintText: "docker network inspect shop_backend --format '{{json .Containers}}'. The shop container is missing from the list." },
    ],
    exactFix: [
      { instruction: 'Put the shop on both networks again: frontend for the public, backend for the database.', command: 'nano docker-compose.yml', snippet: { title: 'docker-compose.yml', text: COMPOSE_SHOP }, validation: { kind: 'state-equals', pattern: 'x.d.composeBackend', expected: true }, hintAfterAttempts: 2, hintText: 'The app service needs networks: [frontend, backend].' },
      { instruction: 'A running container keeps the network it was born with. Recreate just the shop.', command: 'docker compose up -d --force-recreate app', validation: { kind: 'state-equals', pattern: 'x.d.svcAppOnBackend', expected: true }, hintAfterAttempts: 2, hintText: 'docker compose up -d --force-recreate app' },
      { instruction: 'Now the name resolves to an address.', command: 'docker compose exec app getent hosts db', validation: { kind: 'output-contains-all', args: ['172.18.0'] }, hintAfterAttempts: 2, hintText: 'docker compose exec app getent hosts db' },
      { instruction: 'And the health page.', command: 'curl localhost/api/health', validation: { kind: 'output-contains-all', args: ['"status":"UP"'] }, hintAfterAttempts: 2, hintText: 'curl localhost/api/health' },
    ],
    lesson: 'A service name only resolves on a network both containers share. When a name does not resolve, check getent hosts from inside the container and docker network inspect for who is actually on the network. Editing the file is not enough: recreate the container.',
    relatedScenarios: ['BF-39'],
  },
  {
    id: 'chaos-5-3', title: 'The Placeholder That Wasn\'t', injectionScript: 'placeholder()',
    symptom: 'The database log says FATAL: password authentication failed for user "shopuser", even though the password is in .env.',
    imagineAnalogy: 'The singer\'s lyric sheet literally says "the password goes here": someone sang the stage direction out loud. The words ${DB_PASSWORD} became the actual password for one service.',
    diagnosticTrail: [
      { instruction: 'Read what the database complained about.', command: 'cd /home/ubuntu/shop-app && docker compose logs db | grep FATAL', validation: { kind: 'output-contains-all', args: ['password authentication failed'] }, hintAfterAttempts: 2, hintText: 'cd /home/ubuntu/shop-app && docker compose logs db | grep FATAL' },
      { instruction: 'Ask Compose how it understands the score. Compare every password line.', command: 'docker compose config | grep -i password', validation: { kind: 'output-contains-all', args: ['DB_PASSWORD: ${DB_PASSWORD}', 'POSTGRES_PASSWORD: ShopPass123!'] }, hintAfterAttempts: 2, hintText: 'docker compose config | grep -i password. One of them shows the words, not the value.' },
      { instruction: 'Confirm what the shop container actually received (inspect works even while the container keeps restarting).', command: "docker inspect shop-app-1 --format '{{json .Config.Env}}'", validation: { kind: 'output-contains-all', args: ['DB_PASSWORD=${DB_PASSWORD}'] }, hintAfterAttempts: 2, hintText: "docker inspect shop-app-1 --format '{{json .Config.Env}}'. Look for the DB_PASSWORD entry: it holds the words, not the value." },
    ],
    exactFix: [
      { instruction: 'In the score, a double dollar sign ($$) means a literal dollar. Put the single placeholder back.', command: 'nano docker-compose.yml', snippet: { title: 'docker-compose.yml', text: COMPOSE_SHOP }, validation: { kind: 'state-equals', pattern: 'x.d.composeLiteralPw', expected: false }, hintAfterAttempts: 2, hintText: 'The shop\'s DB_PASSWORD line must read ${DB_PASSWORD} with ONE dollar sign.' },
      { instruction: 'Check how the score renders now.', command: 'docker compose config | grep -i password', validation: { kind: 'output-contains-all', args: ['DB_PASSWORD: ShopPass123!', 'POSTGRES_PASSWORD: ShopPass123!'] }, hintAfterAttempts: 2, hintText: 'docker compose config | grep -i password. Both lines must now show the value.' },
      { instruction: 'Recreate the shop so it receives the right value.', command: 'docker compose up -d --force-recreate app', validation: { kind: 'regex', pattern: '^docker\\s+compose\\s+up\\s+-d\\s+--force-recreate\\s+(app|db\\s+app|app\\s+db)\\s*$' }, hintAfterAttempts: 2, hintText: 'docker compose up -d --force-recreate app' },
      { instruction: 'Give it a moment to start.', command: 'sleep 10', validation: { kind: 'regex', pattern: '^sleep\\s+\\d+\\s*$' }, hintAfterAttempts: 2, hintText: 'sleep 10' },
      { instruction: 'The login should work now.', command: 'curl localhost/api/health', validation: { kind: 'output-contains-all', args: ['"status":"UP"'] }, hintAfterAttempts: 2, hintText: 'curl localhost/api/health' },
    ],
    lesson: 'Always run docker compose config before up: it shows what Compose really understood. $$ escapes a dollar, and a missing .env turns placeholders into blanks. A fixed file only takes effect once the container is recreated.',
    relatedScenarios: ['BF-38'],
  },
]

// ---------- the stage ----------

export const STAGE_5: CourseStage = {
  id: 'stage-5-compose', number: 5, title: 'Multi-Container Orchestration with Docker Compose', eraName: 'The Conductor\'s Musical Score',
  imagineCard: {
    headline: 'The Conductor\'s Musical Score',
    analogy: [
      'Imagine a full orchestra where the rhythm section (drums and bass = the database), the strings (the cache = Redis) and the lead singer (your Spring Boot app) must start in perfect order.',
      'docker-compose.yml is the conductor\'s score: one sheet of music every musician reads. The conductor (Compose) taps the rhythm section first, waits until they are actually playing (the healthcheck, pg_isready), and only then raises the baton for the singer (the app with condition: service_healthy). No more singers walking on stage before the drums are ready.',
      'Services are the musicians. Networks are the stage layout: the frontend network carries public traffic to nginx, the backend network is backstage where the app talks to the database. The audience cannot walk backstage.',
      '.env is the locked drawer of personal sheet annotations: passwords never appear in the shared score, only placeholders like ${DB_PASSWORD}.',
    ].join('\n\n'),
    mappingTable: {
      id: 'stage5-imagine-map', title: 'The orchestra, translated', columns: ['Concept', 'In the Analogy'],
      rows: [
        ['docker-compose.yml', 'The conductor\'s score, one sheet for everyone'],
        ['Service', 'A musician'],
        ['depends_on + condition: service_healthy', 'The singer waits until the drummer is really playing'],
        ['healthcheck', 'The conductor listening for the beat'],
        ['frontend / backend networks', 'Front of stage (public) and backstage (private)'],
        ['.env and ${DB_PASSWORD}', 'The locked drawer and the placeholder in the shared score'],
        ['Named volume pgdata', 'The warehouse that outlives the orchestra'],
        ['docker compose down / up', 'Everyone leaves the stage and returns exactly as before'],
      ],
    },
    illustrationPrompt: 'Warm flat illustration of a small theatre stage seen from the audience. A conductor with a baton holds a single sheet of music. Behind a curtain labelled backstage sit a drummer with a database cylinder, a violinist with a red cache cube, and in front a singer with a leaf-green logo. A locked drawer with a key sits beside the conductor. Pastel, friendly, minimal text.',
  },
  architectureFlow: [
    {
      id: 'stage-5-layout', kind: 'ascii', title: 'Stage 5 layout: one score, four musicians', caption: 'Public traffic stops at nginx. The database is only reachable backstage.',
      asciiArt: `                    ┌──────────── docker compose project "shop" ────────────────┐
  internet ── :80 ─▶│ nginx ──proxy_pass app:8080──▶ app ──JDBC db:5432──▶ db   │
                    │  (frontend network)      (frontend + backend)    │        │
                    │                                  │               ▼        │
                    │                           redis:6379     volume pgdata    │
                    │                          (backend network)  (survives)    │
                    └───────────────────────────────────────────────────────────┘
  .env  (DB_PASSWORD, chmod 600)  fills the placeholders in docker-compose.yml`,
    },
    {
      id: 'stage-5-mermaid', kind: 'mermaid-flowchart', title: 'Stage 5 as a flowchart',
      mermaidCode: `flowchart LR
    subgraph compose["docker-compose.yml: the conductor's score"]
        NG[Nginx :80/:443<br/>front stage network]
        APP[Spring Boot app<br/>depends_on: db healthy]
        RD[(Redis)]
        DB[(PostgreSQL<br/>healthcheck pg_isready)]
    end
    U[User] -- "HTTP :80" --> NG
    NG -- "proxy_pass app:8080" --> APP
    APP -- "JDBC db:5432" --> DB
    APP -- "cache redis:6379" --> RD`,
      asciiArt: `user ──:80──▶ nginx ──app:8080──▶ app ──db:5432──▶ db (pg_isready healthcheck)
                                      └──redis:6379──▶ redis`,
    },
    {
      id: 'stage-5-before-after', kind: 'before-after-diff', title: 'What changed since Stage 4', caption: 'The whole stack is now a file you can read, review and commit.',
      beforeAscii: `BEFORE (Stage 4)
┌───────────────────────────────────┐
│ a 15-flag docker run per container│
│ start order by memory             │
│ passwords in shell history        │
│ the setup lives in someone's head │
└───────────────────────────────────┘`,
      afterAscii: `AFTER (Stage 5)
┌───────────────────────────────────┐
│ docker compose up -d, one command │
│ healthy database before the app   │
│ passwords in .env, not in the file│
│ the setup is a file in git        │
└───────────────────────────────────┘`,
    },
  ],
  labs: LABS_5,
  extraTables: [
    {
      id: 'stage5-command-map', title: 'The Stage 5 toolbox in plain English', columns: ['Command', 'What it does', 'Trap'],
      rows: [
        ['docker compose config', 'Show the score with every placeholder filled in.', 'Run it before up. A blank or literal password shows here first.'],
        ['docker compose up -d --build', 'Create networks and volumes, build images, start everything in order.', 'Without -d it holds your terminal. Without --build an old image is reused.'],
        ['docker compose ps', 'List this project\'s containers and their health.', '(health: starting) is not ready yet. Restarting means it keeps crashing.'],
        ['docker compose logs -f app', 'Follow one service\'s log.', 'Ctrl+C stops watching only.'],
        ['docker compose exec db psql ...', 'Run a command inside a service.', 'The service name, not the container name.'],
        ['docker compose up -d --force-recreate app', 'Throw away and rebuild one container.', 'Editing the file does not change a running container.'],
        ['docker compose down', 'Remove containers and networks.', 'The named volume stays. down -v deletes the data too.'],
        ['depends_on: condition: service_healthy', 'Wait until the other service\'s healthcheck passes.', 'Needs a healthcheck on that service.'],
        ['$$', 'A literal dollar sign in the score.', 'It turns ${VAR} into plain text.'],
      ],
    },
  ],
  chaosLabs: CHAOS_5,
  painPointTable: {
    id: 'stage5-pain', title: 'Pain points that unlock Stage 6', columns: ['#', 'Pain', 'Root Cause', 'Why Stage 5 Still Isn\'t Enough'],
    rows: [
      ['P5.1', 'One VPS is a single point of failure. The host dies and the entire orchestra is silenced.', 'One machine.', 'Need multi-host and cloud.'],
      ['P5.2', 'Traffic spikes 10x during a flash sale; the single host saturates CPU and disk.', 'Vertical-only scaling.', 'Need elastic capacity and load balancing.'],
      ['P5.3', 'Self-managed Postgres: patching, replication, backups and failover are all on you.', 'You are the DBA on call.', 'Need a managed database service.'],
      ['P5.4', 'Secrets in .env on disk; firewall rules are manual; there is no audit trail of who opened what port.', 'Home-grown security.', 'Need cloud IAM and security groups.'],
    ],
  },
  cheatSheet: {
    id: 'stage5-cheatsheet', title: 'Stage 5 cheat sheet: Compose in plain English', columns: ['Item', 'What it is (plain English)', 'Where you see it', 'Trap'],
    rows: [
      ['docker-compose.yml', 'The conductor\'s score.', '/home/ubuntu/shop-app/docker-compose.yml', 'Two spaces of indentation matter. One wrong space is a YAML error with a line number.'],
      ['.env', 'The locked drawer with the secrets.', 'Same folder, chmod 600', 'It must sit next to the compose file, or placeholders become blanks.'],
      ['Service name', 'The DNS name inside the project.', 'db, app, redis', 'It resolves only on a network both containers share.'],
      ['healthcheck', 'How Compose knows a service is ready.', 'docker compose ps shows (healthy)', 'Without it, depends_on only means "started".'],
      ['Networks frontend / backend', 'Public and private stage.', 'docker network inspect shop_backend', 'Put the database only on backend.'],
      ['Volume pgdata', 'The warehouse.', 'docker volume ls shows shop_pgdata', 'down -v deletes it.'],
      ['--force-recreate', 'Rebuild a container from the current file.', 'After any change to a running service', 'A running container never re-reads the file by itself.'],
      ['docker compose config', 'The score as Compose understands it.', 'Before every up', 'Your first debugging step.'],
    ],
  },
  unlockGate: {
    description: 'To open Stage 6: finish the lab, reproduce and fix Chaos 5.1 (the boot race), pass the quiz, and show the whole stack running and healthy with the front door answering.',
    requiredLabIds: LABS_5.map((l) => l.id),
    requiredChaosIds: ['chaos-5-1'],
    checks: [
      { id: 'gate-stack', label: 'In the project folder: show the stack running with a healthy database (docker compose ps)', commandPattern: '^docker\\s+compose\\s+ps\\s*$', rule: { kind: 'output-contains-all', args: ['shop-app-1', 'shop-db-1', '(healthy)'] } },
      { id: 'gate-health', label: 'Ask the front door (nginx container) and get {"status":"UP"}', commandPattern: '^curl\\s+(-\\S+\\s+)*(https?://)?localhost(:80)?/api/health\\s*$', rule: { kind: 'output-contains-all', args: ['"status":"UP"'] } },
    ],
    quiz: {
      id: 'quiz-5', title: 'Stage 5 check-in', passMark: 0.8,
      questions: [
        { id: 'q1', prompt: 'What does `depends_on: [db]` guarantee on its own?', options: ['The database is ready to accept connections', 'The db container is started first, not that it is ready', 'The app is restarted if the db fails', 'The two share a network'], answerIndex: 1, explanation: 'A plain depends_on only orders the start. For readiness you need a healthcheck and condition: service_healthy.' },
        { id: 'q2', prompt: 'The app log says UnknownHostException: db, but the db container is healthy. What do you check first?', options: ['The disk space', 'Whether the app and db share a network (getent hosts db from inside the app)', 'The Java version', 'The nginx config'], answerIndex: 1, explanation: 'A service name resolves only on a network both containers are on. getent hosts and docker network inspect show who is where.' },
        { id: 'q3', prompt: 'You fix a typo in docker-compose.yml, but the running app still has the old value. Why?', options: ['Compose caches the file for an hour', 'A running container keeps the settings it was created with: recreate it', 'The .env file wins', 'The image must be rebuilt first'], answerIndex: 1, explanation: 'Use docker compose up -d --force-recreate for the service so it is created again from the current file.' },
        { id: 'q4', prompt: 'Why keep the password in .env instead of in docker-compose.yml?', options: ['YAML cannot hold passwords', 'The compose file can be shared and committed; the secret stays in a private file', 'Compose encrypts .env', 'It runs faster'], answerIndex: 1, explanation: 'The score is shared, the drawer is locked: only a ${DB_PASSWORD} placeholder appears in the file.' },
        { id: 'q5', prompt: 'What does `docker compose down` remove by default?', options: ['Containers and networks, but not named volumes', 'Everything including the data', 'Only the images', 'Only stopped containers'], answerIndex: 0, explanation: 'The named volume survives, which is why the data comes back after down and up. down -v removes it as well.' },
      ],
    },
  },
}

validateStage(STAGE_5)

void ENV_FILE_5

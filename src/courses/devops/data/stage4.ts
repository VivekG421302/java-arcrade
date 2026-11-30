// Stage 4: Containerization with Docker. Source: spec sections 4A-4D.
import type { ChaosIncident, CourseStage, InteractiveLab, PlaygroundSpec, TopologyNode } from '../types'
import { LOCAL_FS, REMOTE_FS } from './stage1'
import { validateStage } from './validate'
import { DOCKERFILE_SHOP, DOCKERIGNORE } from '../engine/stage4world'

const SSH_RX = '^ssh\\s+(-i\\s+\\S+\\s+)?ubuntu@(203\\.0\\.113\\.10|shop\\.example\\.com)\\s*$'

const DB_RUN = 'docker run -d --name db --network shopnet -v pgdata:/var/lib/postgresql/data -e POSTGRES_DB=shopdb -e POSTGRES_USER=shopuser -e POSTGRES_PASSWORD=ShopPass123! postgres:16-alpine'
const APP_RUN = 'docker run -d --name shop-app --network shopnet -p 8080:8080 -e DB_URL=jdbc:postgresql://db:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0'
const APP_RUN_1G = 'docker run -d --name shop-app --network shopnet -p 8080:8080 -m 1g -e DB_URL=jdbc:postgresql://db:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0'
const PROBE_SQL = 'docker exec db psql -U shopuser -d shopdb -c "CREATE TABLE probe(id int); INSERT INTO probe VALUES (1);"'
const SELECT_PROBE = 'docker exec db psql -U shopuser -d shopdb -c "SELECT * FROM probe;"'

// ---------- playground ----------
// The same node ids as before, so the badges derive from the world; from Stage 4 on they come from the containers.

export const TOPOLOGY_NODES_4: TopologyNode[] = [
  { id: 'customer', name: 'Customer browser', kind: 'laptop', x: 10, y: 16, edges: [{ to: 'app', protocol: 'HTTP', port: 8080, label: 'published port 8080' }] },
  { id: 'app', name: 'shop-app container', kind: 'app', x: 50, y: 16, edges: [{ to: 'db', protocol: 'JDBC', port: 5432, label: 'jdbc:postgresql://db:5432' }] },
  { id: 'db', name: 'db container + volume pgdata', kind: 'database', x: 84, y: 16, edges: [] },
  { id: 'laptop', name: 'Your laptop', kind: 'laptop', x: 10, y: 74, edges: [{ to: 'vps', protocol: 'SSH', port: 22, label: 'SSH :22' }] },
  { id: 'vps', name: 'Docker host (the VPS)', kind: 'ci', x: 50, y: 74, edges: [{ to: 'app', protocol: 'TCP', label: 'runs containers' }] },
]

export const PLAYGROUND_STAGE4: PlaygroundSpec = {
  layout: 'split-vertical',
  terminal: { shell: 'bash', supportedCommands: ['everything from Stages 1 to 3', 'docker build', 'docker run', 'docker ps', 'docker logs', 'docker exec', 'docker inspect', 'docker stats', 'docker network', 'docker volume', 'docker images', 'docker history', 'nano'], filesystem: LOCAL_FS, remoteFilesystem: REMOTE_FS, editor: 'nano' },
  topology: { nodes: TOPOLOGY_NODES_4, showHealthBadges: true },
  rescueConsole: true,
}

// ---------- labs ----------

export const LABS_4: InteractiveLab[] = [
  {
    id: 'lab-4-1', title: 'Lab 4.1 — The packing manual: a multi-stage Dockerfile', environment: 'terminal', estimatedMinutes: 25,
    objective: 'Write the packing manual for the shop, build a small sealed image from it, and run it. The build kitchen is thrown away; only the shipping container travels.',
    steps: [
      { instruction: 'Log in to the server. It already has the shop\'s source code and Docker installed.', command: 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10', validation: { kind: 'regex', pattern: SSH_RX }, hintAfterAttempts: 2, hintText: 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10' },
      { instruction: 'Look at what you are going to pack: the project folder.', command: 'ls /home/ubuntu/shop-app', expectedOutput: 'pom.xml  src', validation: { kind: 'output-contains-all', args: ['pom.xml', 'src'] }, hintAfterAttempts: 2, hintText: 'ls /home/ubuntu/shop-app' },
      { instruction: 'Check the dock crane is installed.', command: 'docker --version', expectedOutput: 'Docker version 27.3.1', validation: { kind: 'output-contains-all', args: ['Docker version'] }, hintAfterAttempts: 2, hintText: 'docker --version' },
      { instruction: 'Write the packing manual. Stage 1 is the build kitchen (compiles the jar), stage 2 is the small shipping container. Paste it, Ctrl+O, Ctrl+X.', command: 'nano /home/ubuntu/shop-app/Dockerfile', snippet: { title: 'Dockerfile', text: DOCKERFILE_SHOP }, validation: { kind: 'state-equals', pattern: 'x.d.dockerfile', expected: 'ok' }, hintAfterAttempts: 2, hintText: 'Paste the whole snippet: two FROM lines, COPY --from=builder, EXPOSE 8080 and the ENTRYPOINT.' },
      { instruction: 'Tell Docker what to leave out of the box: build output, logs, git history.', command: 'nano /home/ubuntu/shop-app/.dockerignore', snippet: { title: '.dockerignore', text: DOCKERIGNORE }, validation: { kind: 'state-equals', pattern: 'x.d.dockerignore', expected: 'ok' }, hintAfterAttempts: 2, hintText: 'Paste the four lines (target/, *.log, .git/, .idea/).' },
      { instruction: 'Pack the container. Watch the two stages and the layer steps.', command: 'cd /home/ubuntu/shop-app && docker build -t shop:1.0 .', expectedOutput: 'naming to docker.io/library/shop:1.0', validation: { kind: 'output-contains-all', args: ['naming to docker.io/library/shop:1.0'] }, hintAfterAttempts: 2, hintText: 'From the project folder: docker build -t shop:1.0 . (the dot is the folder to pack).' },
      { instruction: 'Compare sizes. The shop image is small; the build kitchen it came from is huge.', command: 'docker images', expectedOutput: 'shop 1.0 ~190MB, maven ~690MB', validation: { kind: 'output-contains-all', args: ['shop', '1.0', 'maven'] }, hintAfterAttempts: 2, hintText: 'docker images' },
      { instruction: 'Read the packing manual back as layers. Each instruction is one layer.', command: 'docker history shop:1.0', expectedOutput: 'ENTRYPOINT ... COPY ...', validation: { kind: 'output-contains-all', args: ['ENTRYPOINT'] }, hintAfterAttempts: 2, hintText: 'docker history shop:1.0' },
      { instruction: 'Build again without changing anything. Docker reuses every layer it already made.', command: 'docker build -t shop:1.0 .', expectedOutput: 'CACHED ...', validation: { kind: 'output-contains-all', args: ['CACHED'] }, hintAfterAttempts: 2, hintText: 'Same command again: docker build -t shop:1.0 .' },
      { instruction: 'Put the container on the dock and light the stove. -d runs it in the background, -p connects the crane (outside 8080 to inside 8080).', command: 'docker run -d --name shop-app -p 8080:8080 shop:1.0', expectedOutput: 'a long container id', validation: { kind: 'regex', pattern: '^docker\\s+run\\b.*--name\\s+shop-app\\b.*-p\\s*8080:8080\\b.*shop:1\\.0\\s*$' }, hintAfterAttempts: 2, hintText: 'docker run -d --name shop-app -p 8080:8080 shop:1.0' },
      { instruction: 'Read the container\'s logbook.', command: 'docker logs shop-app', expectedOutput: 'Tomcat started on port 8080', validation: { kind: 'output-contains-all', args: ['Tomcat started on port 8080'] }, hintAfterAttempts: 2, hintText: 'docker logs shop-app' },
      { instruction: 'Knock on the published door.', command: 'curl localhost:8080/api/health', expectedOutput: '{"status":"UP"}', validation: { kind: 'output-contains-all', args: ['"status":"UP"'] }, hintAfterAttempts: 2, hintText: 'curl localhost:8080/api/health' },
      { instruction: 'Look inside the container. The Java version is the same everywhere, forever.', command: 'docker exec shop-app java -version', expectedOutput: 'openjdk version "17.0.13"', validation: { kind: 'output-contains-all', args: ['17.0'] }, hintAfterAttempts: 2, hintText: 'docker exec shop-app java -version (the interactive -it shell is not simulated: run one command at a time).' },
      { instruction: 'Look at what is running on the dock.', command: 'docker ps', expectedOutput: 'shop-app ... 0.0.0.0:8080->8080/tcp', validation: { kind: 'output-contains-all', args: ['shop-app', '0.0.0.0:8080->8080/tcp'] }, hintAfterAttempts: 2, hintText: 'docker ps' },
      { instruction: 'Clean the dock before Lab 4.2: remove the container (-f stops it first).', command: 'docker rm -f shop-app', validation: { kind: 'regex', pattern: '^docker\\s+rm\\s+-f\\s+shop-app\\s*$' }, hintAfterAttempts: 2, hintText: 'docker rm -f shop-app' },
    ],
  },
  {
    id: 'lab-4-2', title: 'Lab 4.2 — The database in a container, with a warehouse that survives', environment: 'terminal', estimatedMinutes: 15,
    objective: 'Give the two containers a private dock they share, run PostgreSQL with a named volume, connect the shop to it by container name, and prove the data outlives the container.',
    steps: [
      { instruction: 'Create a private dock (a user-defined network). Containers on it can find each other by name.', command: 'docker network create shopnet', validation: { kind: 'regex', pattern: '^docker\\s+network\\s+create\\s+shopnet\\s*$' }, hintAfterAttempts: 2, hintText: 'docker network create shopnet' },
      { instruction: 'Start PostgreSQL in its own container, on that network, with the named volume pgdata mounted where Postgres keeps its files. The first run downloads the image.', command: DB_RUN, validation: { kind: 'state-equals', pattern: 'x.d.dbHasVolume', expected: true }, hintAfterAttempts: 2, hintText: 'The -v pgdata:/var/lib/postgresql/data part is the warehouse. Copy the whole command.' },
      { instruction: 'Wait for it to come up, then read its logbook.', command: 'docker logs db', expectedOutput: 'database system is ready to accept connections', validation: { kind: 'output-contains-all', args: ['ready to accept connections'] }, hintAfterAttempts: 2, hintText: 'docker logs db' },
      { instruction: 'Start the shop on the same network. Its database address is the container NAME: db, not localhost.', command: APP_RUN, validation: { kind: 'state-equals', pattern: 'x.d.appDbHost', expected: 'db' }, hintAfterAttempts: 2, hintText: 'Copy the whole command. DB_URL points at db:5432.' },
      { instruction: 'Confirm the shop found the database.', command: 'docker logs shop-app', expectedOutput: 'HikariPool-1 - Start completed.', validation: { kind: 'output-contains-all', args: ['HikariPool-1 - Start completed'] }, hintAfterAttempts: 2, hintText: 'docker logs shop-app' },
      { instruction: 'Put a crate in the warehouse: create a table and one row, inside the db container.', command: PROBE_SQL, expectedOutput: 'INSERT 0 1', validation: { kind: 'output-contains-all', args: ['INSERT 0 1'] }, hintAfterAttempts: 2, hintText: 'docker exec db psql ... -c "CREATE TABLE probe(id int); INSERT INTO probe VALUES (1);"' },
      { instruction: 'Sink the ship: remove the database container completely.', command: 'docker rm -f db', validation: { kind: 'regex', pattern: '^docker\\s+rm\\s+-f\\s+db\\s*$' }, hintAfterAttempts: 2, hintText: 'docker rm -f db' },
      { instruction: 'Build a new ship with the SAME warehouse (the same docker run command and the same volume name).', command: DB_RUN, validation: { kind: 'state-equals', pattern: 'x.d.dbContainer', expected: 'running' }, hintAfterAttempts: 2, hintText: 'Run the same docker run command as before. The volume pgdata is still there.' },
      { instruction: 'Open the warehouse. The crate should still be there.', command: SELECT_PROBE, expectedOutput: '1 (1 row)', validation: { kind: 'output-contains-all', args: ['(1 row)'] }, hintAfterAttempts: 2, hintText: SELECT_PROBE },
      { instruction: 'See the warehouse on its own dock address.', command: 'docker volume ls', expectedOutput: 'local   pgdata', validation: { kind: 'output-contains-all', args: ['pgdata'] }, hintAfterAttempts: 2, hintText: 'docker volume ls' },
    ],
  },
]

// ---------- chaos labs ----------

export const CHAOS_4: ChaosIncident[] = [
  {
    id: 'chaos-4-1', title: 'The Dock Safety Officer Slams the Kitchen', injectionScript: 'oomKilled()',
    symptom: 'The shop container dies under load. docker ps -a shows Exited (137), and the logs end abruptly in the middle of a request.',
    imagineAnalogy: 'The kitchen\'s gas burners are rated for the menu, but the container\'s fuel line is capped at half capacity. The dock safety officer (the Linux OOM killer) slams the whole kitchen shut mid-service. 137 = 128 + 9: signal 9, SIGKILL.',
    diagnosticTrail: [
      { instruction: 'Look at every container, including the dead ones.', command: 'docker ps -a', validation: { kind: 'output-contains-all', args: ['Exited (137)'] }, hintAfterAttempts: 2, hintText: 'docker ps -a' },
      { instruction: 'Ask Docker directly: did the kernel kill it for memory?', command: "docker inspect shop-app --format '{{.State.OOMKilled}}'", validation: { kind: 'output-contains-all', args: ['true'] }, hintAfterAttempts: 2, hintText: "docker inspect shop-app --format '{{.State.OOMKilled}}'" },
      { instruction: 'How much memory was the container allowed?', command: "docker inspect shop-app --format '{{.HostConfig.Memory}}'", validation: { kind: 'output-contains-all', args: ['536870912'] }, hintAfterAttempts: 2, hintText: "docker inspect shop-app --format '{{.HostConfig.Memory}}'. 536870912 bytes is 512 MB, but the JVM may use -Xmx768m." },
    ],
    exactFix: [
      { instruction: 'Remove the dead container.', command: 'docker rm shop-app', validation: { kind: 'regex', pattern: '^docker\\s+rm\\s+(-f\\s+)?shop-app\\s*$' }, hintAfterAttempts: 2, hintText: 'docker rm shop-app' },
      { instruction: 'Start it again with a limit that fits the JVM (1 GB leaves room for the heap, metaspace and threads).', command: APP_RUN_1G, validation: { kind: 'state-equals', pattern: 'x.d.appMemLimit', expected: 1073741824 }, hintAfterAttempts: 2, hintText: 'The same docker run as before, with -m 1g added.' },
      { instruction: 'Give it time under load: let 30 seconds pass.', command: 'sleep 30', validation: { kind: 'regex', pattern: '^sleep\\s+\\d+\\s*$' }, hintAfterAttempts: 2, hintText: 'sleep 30' },
      { instruction: 'Is it still alive?', command: 'docker ps', validation: { kind: 'output-contains-all', args: ['shop-app', 'Up'] }, hintAfterAttempts: 2, hintText: 'docker ps. It should say Up, not Exited.' },
    ],
    lesson: 'The container limit (-m) must be bigger than the JVM heap (-Xmx) plus metaspace, threads and the OS. Leave headroom, or let the JVM size itself with -XX:MaxRAMPercentage=75.0.',
    relatedScenarios: ['BF-31'],
  },
  {
    id: 'chaos-4-2', title: 'The Crates Thrown Into the Ocean', injectionScript: 'lostCrates()',
    symptom: 'After the database container was recreated, SELECT * FROM probe fails: relation "probe" does not exist. All data is gone.',
    imagineAnalogy: 'The container ship sank and took the unsold crates with it, because nobody rented dockside warehouse space. The warehouse (the named volume) was never attached.',
    diagnosticTrail: [
      { instruction: 'Look for the crates.', command: SELECT_PROBE, validation: { kind: 'output-contains-all', args: ['does not exist'] }, hintAfterAttempts: 2, hintText: SELECT_PROBE },
      { instruction: 'Look at what the container has mounted.', command: "docker inspect db --format '{{json .Mounts}}'", validation: { kind: 'output-contains-all', args: ['[]'] }, hintAfterAttempts: 2, hintText: "docker inspect db --format '{{json .Mounts}}'. An empty list means no warehouse." },
    ],
    exactFix: [
      { instruction: 'Remove the database container.', command: 'docker rm -f db', validation: { kind: 'regex', pattern: '^docker\\s+rm\\s+-f\\s+db\\s*$' }, hintAfterAttempts: 2, hintText: 'docker rm -f db' },
      { instruction: 'Recreate it with the named volume attached.', command: DB_RUN, validation: { kind: 'state-equals', pattern: 'x.d.dbHasVolume', expected: true }, hintAfterAttempts: 2, hintText: 'Use the full docker run command with -v pgdata:/var/lib/postgresql/data.' },
      { instruction: 'Put a crate in the warehouse.', command: PROBE_SQL, validation: { kind: 'output-contains-all', args: ['INSERT 0 1'] }, hintAfterAttempts: 2, hintText: PROBE_SQL },
      { instruction: 'Sink the ship again.', command: 'docker rm -f db', validation: { kind: 'regex', pattern: '^docker\\s+rm\\s+-f\\s+db\\s*$' }, hintAfterAttempts: 2, hintText: 'docker rm -f db' },
      { instruction: 'Build the ship once more with the same warehouse.', command: DB_RUN, validation: { kind: 'state-equals', pattern: 'x.d.dbContainer', expected: 'running' }, hintAfterAttempts: 2, hintText: 'The same docker run command.' },
      { instruction: 'The crate must have survived this time.', command: SELECT_PROBE, validation: { kind: 'output-contains-all', args: ['(1 row)'] }, hintAfterAttempts: 2, hintText: SELECT_PROBE },
    ],
    lesson: 'A stateful container without a volume keeps its data on a bonfire. Always mount a named volume for databases, and recreate the container twice to prove the data persists.',
    relatedScenarios: ['BF-32'],
  },
  {
    id: 'chaos-4-3', title: 'The Kitchen Knocks on Its Own Container Wall', injectionScript: 'localhostTrap()',
    symptom: 'The shop container crashes with "Connection to localhost:5432 refused", but docker ps shows the database container healthy.',
    imagineAnalogy: 'Each container is its own private shipping container. When the kitchen inside container A knocks on "localhost door 5432" it knocks on its own steel wall. Containers reach each other by dock address (the container name on a shared network), never by localhost.',
    diagnosticTrail: [
      { instruction: 'See who is alive.', command: 'docker ps -a', validation: { kind: 'output-contains-all', args: ['Exited (1)', 'db'] }, hintAfterAttempts: 2, hintText: 'docker ps -a. The shop exited with 1, the database is Up.' },
      { instruction: 'Read the shop\'s last words.', command: 'docker logs shop-app', validation: { kind: 'output-contains-all', args: ['localhost:5432'] }, hintAfterAttempts: 2, hintText: 'docker logs shop-app' },
      { instruction: 'Check that both containers share the private dock.', command: "docker network inspect shopnet --format '{{json .Containers}}'", validation: { kind: 'output-contains-all', args: ['"Name":"db"'] }, hintAfterAttempts: 2, hintText: "docker network inspect shopnet --format '{{json .Containers}}'" },
    ],
    exactFix: [
      { instruction: 'Remove the failed shop container.', command: 'docker rm -f shop-app', validation: { kind: 'regex', pattern: '^docker\\s+rm\\s+-f\\s+shop-app\\s*$' }, hintAfterAttempts: 2, hintText: 'docker rm -f shop-app' },
      { instruction: 'Start it again, this time pointing DB_URL at the container name db.', command: APP_RUN, validation: { kind: 'state-equals', pattern: 'x.d.appDbHost', expected: 'db' }, hintAfterAttempts: 2, hintText: 'jdbc:postgresql://db:5432/shopdb, on the network shopnet.' },
      { instruction: 'Check the front door.', command: 'curl localhost:8080/api/health', validation: { kind: 'output-contains-all', args: ['"status":"UP"'] }, hintAfterAttempts: 2, hintText: 'curl localhost:8080/api/health' },
    ],
    lesson: 'Inside a container, localhost is the container itself. Use the other container\'s name on a user-defined network, and remember the default bridge network does not resolve names.',
    relatedScenarios: [],
  },
]

// ---------- the stage ----------

export const STAGE_4: CourseStage = {
  id: 'stage-4-docker', number: 4, title: 'Containerization with Docker', eraName: 'The Standardized Shipping Container',
  imagineCard: {
    headline: 'The Standardized Shipping Container',
    analogy: [
      'Imagine every kitchen in the world suddenly agreed to cook inside a standardized steel shipping container.',
      'Before containers, a chef arriving in Mumbai, London or New York found a different stove, different gas fittings and different water pressure, so the soup tasted different everywhere. That is your JAR running on different Linux boxes.',
      'A Docker image is the sealed container carrying the chef AND the exact stove AND the exact gas fittings AND the recipe: the soup tastes identical on any dock in the world. The Dockerfile is the packing manual that says exactly what goes into the box. A running container is the container sitting on the dock with the stove lit.',
      'Named volumes are the dockside warehouse with its own address: even if the container ship sinks (docker rm), the warehouse keeps your crates. Lose the warehouse link, and docker rm throws your crates into the ocean (Chaos 4.2).',
      'Port mapping -p 80:8080 is the dock crane: outside cranes reach the dock at door 80, and inside, the cargo is handed through the container\'s own door 8080.',
      'OOMKilled (exit 137) is the dock safety officer who slams the container shut when the kitchen\'s gas usage exceeds the dock\'s fuel quota: the whole kitchen dies mid-service.',
    ].join('\n\n'),
    mappingTable: {
      id: 'stage4-imagine-map', title: 'The shipping container, translated', columns: ['Concept', 'In the Analogy'],
      rows: [
        ['Dockerfile', 'The packing manual'],
        ['Image', 'The sealed container with chef, stove and recipe'],
        ['Container', 'The container on the dock with the stove lit'],
        ['Named volume', 'The dockside warehouse with its own address'],
        ['Port mapping -p', 'The dock crane'],
        ['User-defined network', 'The private dock where containers find each other by name'],
        ['OOMKilled (137)', 'The dock safety officer slamming the kitchen shut'],
        ['Multi-stage build', 'The build kitchen is thrown away, only the shipping container travels'],
      ],
    },
    illustrationPrompt: 'Warm flat illustration of a harbour at golden hour. A neat row of identical steel shipping containers, one with its door open showing a tiny glowing kitchen. A crane lowers a box labelled 8080 onto the dock. Beside the dock a small warehouse with a blue door labelled pgdata, and a safety officer with a whistle near a gas meter. Pastel, friendly, minimal text.',
  },
  architectureFlow: [
    {
      id: 'stage-4-layout', kind: 'ascii', title: 'Stage 4 layout: one Docker host, two containers', caption: 'The private dock (network) lets the shop find the database by name; the warehouse (volume) outlives the container.',
      asciiArt: `┌────────────────────── Docker host (the VPS) ───────────────────────┐
│                                                                    │
│   internet ── :8080 ──▶ ┌────────────┐         ┌──────────────┐    │
│   (published port)      │ shop-app   │  JDBC   │ db           │    │
│                         │ shop:1.0   ├────────▶│ postgres:16  │    │
│                         └────────────┘  by     └──────┬───────┘    │
│                                         name "db"     │            │
│   private network: shopnet                            ▼            │
│   (db is reachable as "db", not localhost)     volume pgdata       │
│                                                (survives docker rm)│
└────────────────────────────────────────────────────────────────────┘`,
    },
    {
      id: 'stage-4-mermaid', kind: 'mermaid-flowchart', title: 'Stage 4 as a flowchart',
      mermaidCode: `flowchart LR
    D[Dockerfile<br/>multi-stage] -- "docker build -t shop:1.0 ." --> IMG[Image shop:1.0<br/>about 190 MB]
    IMG -- "docker run -p 8080:8080 --network shopnet" --> APP[Container shop-app]
    IMG2[postgres:16-alpine] -- "docker run -v pgdata:/var/lib/postgresql/data --name db" --> DBC[Container db]
    APP -- "jdbc:postgresql://db:5432<br/>(name lookup)" --> DBC
    VOL[(named volume pgdata)] -. persists .- DBC`,
      asciiArt: `Dockerfile ──docker build──▶ image shop:1.0 ──docker run -p 8080:8080──▶ container shop-app ──JDBC db:5432──▶ container db ◀── volume pgdata`,
    },
    {
      id: 'stage-4-before-after', kind: 'before-after-diff', title: 'What changed since Stage 3', caption: 'The environment is now part of the artifact.',
      beforeAscii: `BEFORE (Stage 3)
┌───────────────────────────────┐
│ JAR + whatever Java is        │
│ installed on that one server  │
│ two apps = dependency fights  │
│ onboarding = a wiki page      │
└───────────────────────────────┘`,
      afterAscii: `AFTER (Stage 4)
┌───────────────────────────────────┐
│ image = JAR + Java + OS pieces    │
│ same container on any machine     │
│ each app isolated in its own box  │
│ Dockerfile is the setup document  │
└───────────────────────────────────┘`,
    },
  ],
  labs: LABS_4,
  extraTables: [
    {
      id: 'stage4-command-map', title: 'The Stage 4 toolbox in plain English', columns: ['Command', 'What it does', 'Trap'],
      rows: [
        ['docker build -t shop:1.0 .', 'Pack the folder into an image using the Dockerfile.', 'Put COPY pom.xml and the dependency download BEFORE COPY src, so the cache survives code edits.'],
        ['docker run -d --name n -p H:C image', 'Start a container in the background and publish a port.', 'Without -d it holds your terminal. A name or host port can be used only once.'],
        ['docker ps / ps -a', 'List running / all containers.', 'A crashed container only shows with -a.'],
        ['docker logs -f name', 'Read (and follow) the container log.', 'The log is lost when the container is removed.'],
        ['docker exec name cmd', 'Run a command inside a running container.', 'Inside, localhost is the container itself.'],
        ['docker inspect name --format ...', 'Read exact facts: exit code, OOMKilled, memory limit, mounts.', 'An empty Mounts list means no volume: data dies with the container.'],
        ['-m 1g / -Xmx', 'Container memory limit vs JVM heap.', 'Heap bigger than the limit means exit 137.'],
        ['docker network create / inspect', 'A private network where containers resolve each other by name.', 'The default bridge does not resolve names.'],
        ['-v name:/path', 'Attach a named volume (the warehouse).', 'Without it, docker rm deletes the data.'],
        ['docker rm -f name', 'Stop and delete a container.', 'Volumes survive; anonymous data does not.'],
      ],
    },
  ],
  chaosLabs: CHAOS_4,
  painPointTable: {
    id: 'stage4-pain', title: 'Pain points that unlock Stage 5', columns: ['#', 'Pain', 'Root Cause', 'Why Stage 4 Still Isn\'t Enough'],
    rows: [
      ['P4.1', 'Starting the full stack means remembering a 15-flag docker run incantation for each container, in the exact order, with the exact names.', 'CLI flags are not declarative, not versioned, not reviewable.', 'No single source of truth for the stack.'],
      ['P4.2', 'The app starts before the database finishes initialising, Hibernate crashes, and someone has to run docker restart by hand.', 'No health-gated startup ordering.', 'No dependency orchestration.'],
      ['P4.3', 'Secrets passed with -e flags show up in shell history and in ps aux.', 'Ad-hoc flag passing.', 'Weak secret hygiene.'],
      ['P4.4', '"Works on my machine" returns the day a teammate forgets one flag.', 'The environment is described orally, not in code.', 'No reproducible multi-container specification.'],
    ],
  },
  cheatSheet: {
    id: 'stage4-cheatsheet', title: 'Stage 4 cheat sheet: containers in plain English', columns: ['Item', 'What it is (plain English)', 'Where you see it', 'Trap'],
    rows: [
      ['Dockerfile', 'The packing manual.', '/home/ubuntu/shop-app/Dockerfile', 'Two FROM lines = multi-stage: only the last stage ships.'],
      ['Image', 'The sealed container.', 'docker images', 'Tags like shop:1.0 are labels, not copies.'],
      ['Container', 'A running (or stopped) instance.', 'docker ps -a', 'Exited (137) = killed for memory; Exited (1) = the app failed.'],
      ['Published port', 'The dock crane: outside port to inside port.', '-p 8080:8080, docker ps PORTS column', 'Only published ports are reachable from outside.'],
      ['Network shopnet', 'The private dock.', 'docker network inspect shopnet', 'Use the container NAME, not localhost.'],
      ['Volume pgdata', 'The warehouse for the database files.', 'docker volume ls, inspect .Mounts', 'No volume, no data after docker rm.'],
      ['-m 1g and -Xmx', 'Container quota and JVM heap.', 'docker inspect .HostConfig.Memory', 'Quota must exceed the heap.'],
      ['docker logs', 'The container\'s logbook.', 'docker logs shop-app', 'First stop for every crash.'],
    ],
  },
  unlockGate: {
    description: 'To open Stage 5: finish both labs, reproduce and fix Chaos 4.3 (the localhost trap), pass the quiz, and show the shop and its database running as containers with the health page answering.',
    requiredLabIds: LABS_4.map((l) => l.id),
    requiredChaosIds: ['chaos-4-3'],
    checks: [
      { id: 'gate-containers', label: 'On the server: show both containers running (docker ps lists shop-app and db)', commandPattern: '^docker\\s+ps\\s*$', rule: { kind: 'output-contains-all', args: ['shop-app', 'db', 'Up'] } },
      { id: 'gate-health', label: 'On the server: ask the health page and get {"status":"UP"}', commandPattern: '^curl\\s+(-\\S+\\s+)*(https?://)?localhost:8080/api/health\\s*$', rule: { kind: 'output-contains-all', args: ['"status":"UP"'] } },
    ],
    quiz: {
      id: 'quiz-4', title: 'Stage 4 check-in', passMark: 0.8,
      questions: [
        { id: 'q1', prompt: 'Why use a multi-stage Dockerfile for the shop?', options: ['It makes the build faster than the cache', 'The build tools stay in stage 1 and are thrown away, so the shipped image is small', 'It lets two apps share one jar', 'It encrypts the image'], answerIndex: 1, explanation: 'Maven and the JDK are only needed to compile. Copying just the jar into a small JRE image leaves the scaffolding behind.' },
        { id: 'q2', prompt: 'A container shows "Exited (137)" and OOMKilled is true. What is the fix?', options: ['Open port 137', 'Make the container memory limit bigger than the JVM heap (or lower -Xmx)', 'Reinstall Docker', 'Add a volume'], answerIndex: 1, explanation: '137 is 128 + SIGKILL. The kernel killed the container because it used more memory than its quota.' },
        { id: 'q3', prompt: 'Your app container logs "Connection to localhost:5432 refused" but the db container is healthy. Why?', options: ['Postgres is on a different port', 'Inside a container, localhost is the container itself; use the db container\'s name on a shared network', 'The volume is missing', 'The image is too old'], answerIndex: 1, explanation: 'Each container has its own network namespace. Containers reach each other by name on a user-defined network.' },
        { id: 'q4', prompt: 'You recreate the database container and the tables are gone. What was missing?', options: ['A published port', 'A named volume mounted on the data directory', 'A restart policy', 'More memory'], answerIndex: 1, explanation: 'Without a volume the data lives in the container\'s own layer and disappears with docker rm.' },
        { id: 'q5', prompt: 'In the Dockerfile, why copy pom.xml and download dependencies BEFORE copying src?', options: ['Maven requires that order', 'The dependency layer stays cached until pom.xml changes, so code edits rebuild quickly', 'It makes the jar smaller', 'Docker refuses otherwise'], answerIndex: 1, explanation: 'Each instruction is a cached layer. Changing src does not invalidate the earlier layers.' },
      ],
    },
  },
}

validateStage(STAGE_4)

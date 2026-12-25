// Chaos injection (spec 0.2 pillar 4). Each `injectionScript` string on a ChaosIncident names one of these functions.
// They break the *world* (processes, files, config); the topology badges and every command's output then change causally.
import { startApp } from './app'
import { writeFile } from './fs'
import { closeShell } from './shell'
import type { OutLine, Shell } from './shellTypes'
import { fullyHardened } from './stage2world'
import { chaos31, chaos32, chaos33 } from './stage3world'
import { chaos41, chaos42, chaos43, drillPortTaken, drillRunsAsRoot } from './stage4world'
import { chaos61, chaos62, chaos63, cloudVars } from './stage6world'
import { chaos71, chaos72, chaos73 } from './stage7world'
import { chaos81, chaos82, chaos83, chaos84 } from './stage8world'
import { chaos51, chaos52, chaos53 } from './stage5world'
import { nginxReload } from './nginx'
import { startUnit, stopUnit } from './systemd'
import { tick, APP_DIR, fastForward, killProc, openSsh, PEM, PG_CONF, pgConfListen, spawnApp, startPostgresProcs, syncWorld, type World } from './world'

/** A healthy, fully deployed shop with nothing running: the starting point every chaos lab assumes. */
export function healthyBaseline(w: World) {
  fastForward(w, 'provisioned')
  const conf = w.fs.remote[PG_CONF]
  if (conf?.content && pgConfListen(w) !== 'localhost') {
    conf.content = conf.content.replace(/^\s*listen_addresses\s*=.*$/gm, "#listen_addresses = 'localhost'\t\t# what IP address(es) to listen on;")
    w.fs.remote[PG_CONF] = { ...conf, mtime: w.clock }
  }
  startPostgresProcs(w)
  for (const p of w.procs.filter((q) => q.kind === 'app')) killProc(w, p.pid, 'stopped')
  w.x.app.lastExit = 'none'
  w.fs.local[PEM].mode = '400'
}

type Injection = (w: World, shells: Shell[]) => string

/** Gives the restart loop a few cycles of history, as if it had been flapping for half a minute. */
const letItFlap = (w: World) => { for (let i = 0; i < 4; i++) { tick(w, 6); syncWorld(w) } }

const REMEMBER = (w: World, cmd: string) => { if (!w.remoteHistory.includes(cmd)) w.remoteHistory.push(cmd) }

const INJECTIONS: Record<string, Injection> = {
  missingDatabase(w) {
    healthyBaseline(w)
    delete w.x.pg.dbs.shopdb
    return '💥 The database server was rebuilt overnight. The shop app is down.'
  },
  wrongPassword(w) {
    healthyBaseline(w)
    w.x.pg.users.shopuser = 'Rotated#2026'
    return '💥 Someone rotated the database password. The shop app is down.'
  },
  exposedPort(w) {
    fullyHardened(w)
    w.x.ufw.enabled = true
    w.x.ufw.rules = [22, 80, 443, 8080]
    return '💥 A security scan just reported that port 8080 is open to the whole internet.'
  },
  portTaken(w) {
    drillPortTaken(w)
    return '💥 You are about to launch the shop container, but something is already on the dock.'
  },
  runsAsRoot(w) {
    drillRunsAsRoot(w)
    return '💥 The security scan of your image failed.'
  },
  /** Chaos 1.1: the app was started by hand without nohup, then the PuTTY window closes (SIGHUP to everything attached). */
  killProcessTree(w, shells) {
    healthyBaseline(w)
    const slot = openSsh(w)
    startApp(w, { host: 'remote', cwd: APP_DIR, bound: slot.id, immune: false, user: 'ubuntu' })
    REMEMBER(w, 'cd /opt/myapp && java -jar app.jar &')
    for (const sh of shells) closeShell(w, sh)
    w.procs.filter((p) => p.bound === slot.id).forEach((p) => killProc(w, p.pid, 'sighup'))
    w.ssh = []
    return '💥 PuTTY window closed unexpectedly. Every program still attached to that session was sent a hangup signal (SIGHUP).'
  },
  /** Chaos 1.2: a forgotten java from an earlier run still owns port 8080. */
  startZombieOnPort(w) {
    healthyBaseline(w)
    spawnApp(w, { bound: null, immune: true, cwd: APP_DIR, pid: 2142 })
    return '💥 A forgotten java process from an earlier run is still sitting on port 8080.'
  },
  /** Chaos 1.3: PostgreSQL is "active" but only reachable through its unix socket. */
  setPgListenAddresses(w) {
    healthyBaseline(w)
    const conf = w.fs.remote[PG_CONF]
    w.fs.remote[PG_CONF] = { ...conf, content: (conf.content ?? '').replace(/^#listen_addresses.*$/m, "listen_addresses = ''\t\t# what IP address(es) to listen on;"), mtime: w.clock }
    startPostgresProcs(w)
    startApp(w, { host: 'remote', cwd: APP_DIR, bound: null, immune: true, user: 'ubuntu' })   // the app tries to start and dies
    return '💥 PostgreSQL was restarted with a different network setting, and the shop app just tried to start.'
  },
  /** Chaos 2.1: the receptionist's phonebook says 8088 while the kitchen listens on 8080. */
  nginxWrongUpstream(w) {
    fullyHardened(w)
    const f = w.fs.remote['/etc/nginx/sites-available/shop']
    w.fs.remote['/etc/nginx/sites-available/shop'] = { ...f, content: (f.content ?? '').replace(':8080', ':8088'), mtime: w.clock }
    nginxReload(w)
    return '💥 Someone edited the nginx site file and reloaded nginx. Visitors now get an error page.'
  },
  /** Chaos 2.2: the guard was switched on with doors 80 and 443 on the list, but not door 22. */
  ufwLockout(w, shells) {
    fullyHardened(w)
    w.x.ufw.rules = [80, 443]
    w.x.ufw.enabled = true
    for (const sh of shells) closeShell(w, sh)
    w.ssh = []
    return '💥 `ufw enable` just ran without a rule for port 22. Your connection dropped, and nothing new can get in.'
  },
  /** Chaos 2.3: the service file points at /etc/springboot.env, which does not exist. */
  missingEnvFile(w) {
    fullyHardened(w)
    delete w.fs.remote['/etc/springboot.env']
    stopUnit(w, 'springboot')
    startUnit(w, 'springboot')
    letItFlap(w)
    return '💥 After a clean-up, /etc/springboot.env is gone. systemd keeps trying to start the app.'
  },
  /** Chaos 3.1: nobody ever scheduled logrotate; app.log grew until the disk is full. */
  diskFull(w) {
    chaos31(w)
    return '💥 The disk filled up while nobody was looking. The next deploy cannot write its files.'
  },
  /** Chaos 3.2: release v1 was deleted, but `current` still points at it. */
  demolishedTrack(w) {
    chaos32(w)
    return '💥 Someone tidied up the releases folder. The service cannot find its jar any more.'
  },
  /** Chaos 3.3: a trainee ran DROP TABLE orders on production. */
  droppedOrders(w) {
    chaos33(w)
    return '💥 A trainee ran DROP TABLE orders on the production database. Last night\'s backup is in the backups folder.'
  },
  /** Chaos 8.1: a typo in a Secret key. */
  secretTypo(w) {
    chaos81(w)
    return '💥 You rolled out a restart and the new pods never become ready. They start, and then they fall over.'
  },
  /** Chaos 8.2: a mistyped image tag. */
  wrongTag(w) {
    chaos82(w)
    return '💥 You pushed a new version of the manifest. The new pods sit there and the rollout never finishes.'
  },
  /** Chaos 8.3: requests larger than the nodes. */
  pendingPods(w) {
    chaos83(w)
    return '💥 After the last apply, one of the three pods never starts. It just says Pending.'
  },
  /** Chaos 8.4: an impatient liveness probe. */
  impatientProbe(w) {
    chaos84(w)
    return '💥 The new version is slow to start. The pods keep restarting before they ever become ready.'
  },
  /** Chaos 7.1: the pipeline exists, the repository secrets do not. */
  missingSecrets(w) {
    chaos71(w)
    return '💥 You pushed the pipeline and it went red at once: the build job cannot even log in to the image registry.'
  },
  /** Chaos 7.2: a moving `latest` tag that nothing on the server ever re-pulls. */
  staleLatest(w) {
    chaos72(w)
    return '💥 The pipeline is green and you pushed a new promo code, but customers still see the old one.'
  },
  /** Chaos 7.3: a bad release was caught by the smoke test and rolled back. */
  brokenRelease(w) {
    chaos73(w)
    return '💥 The latest push went red at the very last step. Production is still alive, but your change is not live.'
  },
  /** Chaos 6.1: the database's security group does not admit the app's group. */
  sgBlocked(w, shells) {
    chaos61(w)
    for (const sh of shells) sh.vars = { ...sh.vars, ...cloudVars(w) }
    return '💥 The new database is up, but the shop cannot connect to it: every request to the database just hangs.'
  },
  /** Chaos 6.2: a connection leak exhausts the pool under load. */
  poolExhausted(w, shells) {
    chaos62(w)
    for (const sh of shells) sh.vars = { ...sh.vars, ...cloudVars(w) }
    return '💥 Under load the API fails with "Connection is not available, request timed out", while the CPU of the app and the database both look calm.'
  },
  /** Chaos 6.3: one zone is down and the health check path does not exist. */
  azFailure(w, shells) {
    chaos63(w)
    for (const sh of shells) sh.vars = { ...sh.vars, ...cloudVars(w) }
    return '💥 About half of the requests to the load balancer return 502. One of the two instances is dead.'
  },
  /** Chaos 4.1: the JVM may use more memory than its container; the kernel's OOM killer ends it. */
  oomKilled(w) {
    chaos41(w)
    return '💥 The shop container keeps dying. Orders pages work for a moment, then everything goes quiet.'
  },
  /** Chaos 4.2: the db container was recreated without a volume. */
  lostCrates(w) {
    chaos42(w)
    return '💥 Someone recreated the database container. The shop is up, but the tables are gone.'
  },
  /** Chaos 4.3: the app's DB_URL says localhost. */
  localhostTrap(w) {
    chaos43(w)
    return '💥 The shop container exits seconds after it starts, while the database container looks perfectly healthy.'
  },
  /** Chaos 5.1: compose starts the app the moment the database container exists, before the database accepts connections. */
  bootRace(w) {
    chaos51(w)
    return '💥 The stack starts, but the shop container keeps restarting. Sometimes it works, sometimes it does not.'
  },
  /** Chaos 5.2: the app is not on the backend network. */
  brokenAlias(w) {
    chaos52(w)
    return '💥 Everything is Up in docker compose ps, but the health page says DOWN.'
  },
  /** Chaos 5.3: `$$` escaped the password placeholder. */
  placeholder(w) {
    chaos53(w)
    return '💥 The database refuses the shop\'s login, although the password is in the .env file.'
  },
  /** Chaos 1.4: the key file is world-readable. */
  loosenKeyPermissions(w) {
    healthyBaseline(w)
    w.fs.local[PEM].mode = '644'
    return '💥 deploy.pem was copied around and is now readable by everyone on this laptop (permissions 644).'
  },
}

export function injectChaos(w: World, shells: Shell[], script: string): { message: string; perShell: Map<number, OutLine[]> } {
  const name = /^(\w+)\(/.exec(script)?.[1] ?? ''
  const fn = INJECTIONS[name]
  if (!fn) throw new Error(`Unknown injection script: ${script}`)
  const hadSsh = new Set(shells.filter((s) => s.ssh).map((s) => s.id))
  const message = fn(w, shells)
  syncWorld(w)
  const perShell = new Map<number, OutLine[]>()
  for (const s of shells) if (hadSsh.has(s.id) && !s.ssh) perShell.set(s.id, [{ t: 'err', s: 'client_loop: send disconnect: Broken pipe' }, { t: 'sys', s: '💡 Your PuTTY window is gone. Reconnect with ssh.' }])
  return { message, perShell }
}

export { writeFile }

// The Stage 3 starting world: Stage 2 fully done, plus the releases layout the spec draws.
//   /opt/myapp/releases/v1/{app.jar,application.properties}   current -> releases/v1   shared/{logs,backups}   /tmp/upload/app.jar (the next build)
// The service now starts from /opt/myapp/current, so a dangling `current` breaks it exactly like Chaos 3.2 says.
import { PROPS_STAGE2, UNIT_FILE, fullyHardened } from './stage2world'
import { mkdirp, writeFile } from './fs'
import { daemonReload, startUnit, stopUnit, unitPath } from './systemd'
import { addOrdersTo, dropOrdersFrom, dumpText } from './pgdump'
import { CRON_DIR } from './cron'
import { APP_DIR, DISK_BYTES, syncWorld, type World } from './world'

export const UNIT_FILE_S3 = UNIT_FILE
  .replace('WorkingDirectory=/opt/myapp', 'WorkingDirectory=/opt/myapp/current')
  .replace('ExecStart=/usr/bin/java -jar /opt/myapp/app.jar', 'ExecStart=/usr/bin/java -jar /opt/myapp/current/app.jar')

const JAR_BYTES = 41_943_040

export function enterStage3(w: World) {
  fullyHardened(w)
  const r = w.fs.remote
  const t = w.clock
  mkdirp(r, `${APP_DIR}/releases/v1`, 'ubuntu', t)
  mkdirp(r, `${APP_DIR}/shared/logs`, 'ubuntu', t)
  mkdirp(r, `${APP_DIR}/shared/backups`, 'ubuntu', t)
  mkdirp(r, '/tmp/upload', 'ubuntu', t)
  // the jar and config that Stage 2 left in /opt/myapp become release v1
  delete r[`${APP_DIR}/app.jar`]
  delete r[`${APP_DIR}/application.properties`]
  writeFile(r, `${APP_DIR}/releases/v1/app.jar`, '', 'ubuntu', t - 86_400, '644', JAR_BYTES)
  writeFile(r, `${APP_DIR}/releases/v1/application.properties`, PROPS_STAGE2, 'ubuntu', t - 86_400)
  r[`${APP_DIR}/current`] = { type: 'file', mode: '777', owner: 'ubuntu', size: 'releases/v1'.length, mtime: t, link: 'releases/v1' }
  writeFile(r, `${APP_DIR}/shared/logs/app.log`, '', 'ubuntu', t, '644', 52_428_800)   // a 50 MB log, big enough to be worth rotating
  // the next build, waiting in the upload folder (a different mtime than v1 so rsync sees it as new)
  writeFile(r, '/tmp/upload/app.jar', '', 'ubuntu', t - 600, '644', JAR_BYTES)
  // the service now runs from the `current` link
  writeFile(r, unitPath('springboot'), UNIT_FILE_S3, 'root', t, '644')
  daemonReload(w)
  stopUnit(w, 'springboot')
  startUnit(w, 'springboot')
  // Lab 3.3 / 3.4 and the cron lesson: a password file so scripts can log in without a prompt, last night's backup, the syslog cron writes to
  writeFile(r, '/home/ubuntu/.pgpass', 'localhost:5432:*:shopuser:ShopPass123!\n', 'ubuntu', t, '600')
  addOrdersTo(w, 'shopdb')
  writeBackup(w, '20261123-020001', t - 86_400 + 60 * 60 * 17)
  writeFile(r, '/var/log/syslog', 'Nov 24 08:55:01 shop-server systemd[1]: Started Daily apt download activities.\n', 'syslog', t, '644')
  mkdirp(r, '/etc/logrotate.d', 'root', t)
  mkdirp(r, CRON_DIR, 'root', t)
  r[CRON_DIR] = { ...r[CRON_DIR], mode: '1730' }
  w.x.cron = { lastMinute: Math.floor(t / 60), rotated: { [`${APP_DIR}/shared/logs/app.log`]: t - 8 * 86_400 } }
  // from here on `df` follows the file sizes: everything that is not a file of ours counts as a fixed base, so the start is 18 % used
  w.x.diskBase = 0
  let sum = 0
  for (const [p, e] of Object.entries(r)) if (e.type === 'file' && !e.link && (p.startsWith('/opt/') || p.startsWith('/tmp/') || p.startsWith('/var/log/') || p.startsWith('/home/'))) sum += e.size
  w.x.diskBase = Math.round(0.18 * DISK_BYTES - sum)
  w.state.stage = 3
  syncWorld(w)
}

/** A compressed pg_dump of shopdb in the backups folder (the "photocopy in the fireproof safe"). */
function writeBackup(w: World, stamp: string, when: number) {
  const text = dumpText(w, 'shopdb')
  w.fs.remote[`${APP_DIR}/shared/backups/shopdb-${stamp}.sql.gz`] = { type: 'file', mode: '644', owner: 'ubuntu', size: Math.ceil(text.length * 0.25) + 20, content: text, mtime: when }
}

const MB = 1024 ** 2, GB = 1024 ** 3
const bigJar = (w: World, v: string, size: number) => {
  mkdirp(w.fs.remote, `${APP_DIR}/releases/${v}`, 'ubuntu', w.clock)
  writeFile(w.fs.remote, `${APP_DIR}/releases/${v}/app.jar`, '', 'ubuntu', w.clock - 86_400, '644', size)
  writeFile(w.fs.remote, `${APP_DIR}/releases/${v}/application.properties`, PROPS_STAGE2, 'ubuntu', w.clock - 86_400)
}

/** An incident starts from a clean Stage 3 shop, not from whatever the learner built in the labs, so every incident looks the same for everybody. */
function freshStage3(w: World) {
  const r = w.fs.remote
  const gone = (p: string) => p.startsWith(`${APP_DIR}/releases`) || p.startsWith(`${APP_DIR}/shared`) || p === `${APP_DIR}/current` || /^\/opt\/myapp\/(deploy|rollback|backup)\.sh$/.test(p)
    || p.startsWith('/tmp/upload') || p === '/etc/logrotate.d/shop' || p.startsWith(`${CRON_DIR}/`) || p === '/home/ubuntu/.pgpass' || p === '/home/ubuntu/.pgpass.off'
  for (const p of Object.keys(r)) if (gone(p)) delete r[p]
  w.x.pg.orderDbs = []; w.x.pg.ordersDropped = false
}

/** Chaos 3.1, "The Recycling Program Never Ran": a 15.9 GB app.log and three 200 MB releases fill the disk (current -> v3). */
export function chaos31(w: World) {
  freshStage3(w)
  enterStage3(w)
  for (const v of ['v1', 'v2', 'v3']) bigJar(w, v, 200 * MB)
  w.fs.remote[`${APP_DIR}/current`] = { ...w.fs.remote[`${APP_DIR}/current`], link: 'releases/v3', size: 11, mtime: w.clock }
  writeFile(w.fs.remote, `${APP_DIR}/shared/logs/app.log`, '', 'ubuntu', w.clock, '644', Math.round(15.9 * GB))
  stopUnit(w, 'springboot'); startUnit(w, 'springboot')
  syncWorld(w)
}

/** Chaos 3.2, "The Sign Points to a Demolished Track": release v1 was deleted while `current` still points at it. */
export function chaos32(w: World) {
  freshStage3(w)
  enterStage3(w)
  bigJar(w, 'v2', 40 * MB)
  for (const k of Object.keys(w.fs.remote)) if (k === `${APP_DIR}/releases/v1` || k.startsWith(`${APP_DIR}/releases/v1/`)) delete w.fs.remote[k]
  stopUnit(w, 'springboot'); startUnit(w, 'springboot')
  syncWorld(w)
}

/** Chaos 3.3, "The Stockroom Inventory Got Corrupted": a trainee dropped the orders table; two nights of backups exist. */
export function chaos33(w: World) {
  freshStage3(w)
  enterStage3(w)
  writeBackup(w, '20261122-020001', w.clock - 2 * 86_400 + 60 * 60 * 17)
  writeFile(w.fs.remote, `${APP_DIR}/shared/backups/MANIFEST.txt`, 'shopdb orders=3 (counted when the dump was taken)\n', 'ubuntu', w.clock - 86_400)
  dropOrdersFrom(w, 'shopdb')
  syncWorld(w)
}

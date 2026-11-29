// The Stage 3 starting world: Stage 2 fully done, plus the releases layout the spec draws.
//   /opt/myapp/releases/v1/{app.jar,application.properties}   current -> releases/v1   shared/{logs,backups}   /tmp/upload/app.jar (the next build)
// The service now starts from /opt/myapp/current, so a dangling `current` breaks it exactly like Chaos 3.2 says.
import { PROPS_STAGE2, UNIT_FILE, fullyHardened } from './stage2world'
import { mkdirp, writeFile } from './fs'
import { daemonReload, startUnit, stopUnit } from './systemd'
import { unitPath } from './systemd'
import { APP_DIR, syncWorld, type World } from './world'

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
  writeFile(r, `${APP_DIR}/shared/logs/app.log`, '2026-11-24 08:55:01 INFO  Started ShopApplication\n', 'ubuntu', t)
  // the next build, waiting in the upload folder (a different mtime than v1 so rsync sees it as new)
  writeFile(r, '/tmp/upload/app.jar', '', 'ubuntu', t - 600, '644', JAR_BYTES)
  // the service now runs from the `current` link
  writeFile(r, unitPath('springboot'), UNIT_FILE_S3, 'root', t, '644')
  daemonReload(w)
  stopUnit(w, 'springboot')
  startUnit(w, 'springboot')
  w.state.stage = 3
  syncWorld(w)
}

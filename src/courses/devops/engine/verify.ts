// Headless walkthrough of Stage 1 (run via scripts/verify-devops.mjs). Types every lab and chaos command from the curriculum data
// into the real Simulator and asserts the Tracker advances, so content and engine can never silently drift apart.
import { devopsAccess } from '../config'
import { PLAYGROUND_STAGE1, STAGE_1 } from '../data/stage1'

devopsAccess.unlockAll = false   // the verifier checks the real progression
import { PLAYGROUND_STAGE2, STAGE_2 } from '../data/stage2'
import { PLAYGROUND_STAGE3, STAGE_3 } from '../data/stage3'
import { PLAYGROUND_STAGE4, STAGE_4 } from '../data/stage4'
import { PLAYGROUND_STAGE5, STAGE_5 } from '../data/stage5'
import { emptyDocker } from './docker'
import { DOCKERFILE_SHOP, DOCKERIGNORE, enterStage4 } from './stage4world'
import { enterStage6 } from './stage6world'
import { ci as ciOf, head, makeCommit, shortSha, workTree } from './ci'
import { enterStage7, PROD_COMPOSE_PINNED } from './stage7world'
import { enterStage8 } from './stage8world'
import { K8S_CONFIG, K8S_DB, K8S_DB_BAD_STORAGE, K8S_HPA, K8S_INGRESS, K8S_SECRET, K8S_SECRET_TYPO, K8S_APP_IMPATIENT, k8sApp } from './stage8world'
import { PLAYGROUND_STAGE7, STAGE_7 } from '../data/stage7'
import { PLAYGROUND_STAGE8, STAGE_8 } from '../data/stage8'
import { DRILLS, withDrills } from '../data/drills'
import { ciEdgeState } from './badges'
import { DEPLOY_YML, DEPLOY_YML_LATEST, DOCKERFILE_CI, HEALTH_BROKEN, HEALTH_OK, PROMO_OK, TEST_FAIL, TEST_OK } from './stage7world'
import { PLAYGROUND_STAGE6, STAGE_6 } from '../data/stage6'
import { cloudEdgeState } from './badges'
import { COMPOSE_BOOT_RACE, COMPOSE_LITERAL_PW, COMPOSE_SHOP, COMPOSE_WRONG_NET, ENV_FILE_5, NGINX_CONF, enterStage5 } from './stage5world'
import { enterStage3 } from './stage3world'
import { JAR_NAME, LOCAL_PROJECT, PEM } from './world'
import { enterStage2, ENV_FILE, SITE_FILE, UNIT_FILE } from './stage2world'
import { deriveBadges, dockerEdgeState } from './badges'
import { Simulator } from './session'
import { keyChoices, sftpConnect, sftpRename, sftpTransfer } from './sftpGui'
import { sqlBridge, stripAnsi } from './shellTypes'
import { Tracker } from './tracker'

const store = new Map<string, string>()
;(globalThis as unknown as { localStorage: Storage }).localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 }

let failures = 0, checks = 0
const ok = (cond: boolean, msg: string, ctx?: () => string) => { checks++; if (!cond) { failures++; console.error(`✗ ${msg}${ctx ? '\n' + ctx() : ''}`) } }

const sim = new Simulator(PLAYGROUND_STAGE1)
const tr = new Tracker(STAGE_1, sim)
const tabText = (id: number, n = 14) => sim.tab(id)!.lines.slice(-n).map((l) => (l.t === 'cmd' ? `${l.prompt}${l.s}` : l.s)).join('\n')
const where = () => { const c = tr.current(); return c ? `   at ${c.ref.id} step ${c.index + 1}/${c.total}: ${c.step.instruction}\n   last output:\n${tabText(sim.current.shell.id)}` : '   (no active step)' }

async function typeIn(id: number, line: string, expectAdvance = true) {
  const before = tr.current(); const idx = before?.index
  await sim.run(id, line)
  if (sim.tab(id)?.hold) sim.interrupt(id)
  if (expectAdvance && before) {
    const after = tr.current()
    const advanced = !after || after.ref.id !== before.ref.id || after.index > idx!
    ok(advanced, `"${line}" should complete ${before.ref.id} step ${idx! + 1}`, where)
  }
}

const T1 = sim.current.shell.id

// ---------- Lab 1.1
await typeIn(T1, 'mvn clean package')
await typeIn(T1, 'ls -lh target/*.jar')
ok(tr.labDone('lab-1-1'), 'lab 1.1 done')
ok(/40M/.test(tabText(T1)) , 'ls -lh shows 40M')

// ---------- Lab 1.2 (GUI + CLI)
const key = keyChoices(sim.world)[0]
sim.mutate('[filezilla] connect without key', (w) => { ok(!sftpConnect(w, { host: '203.0.113.10', user: 'ubuntu', port: 22, key: '' }).ok, 'FileZilla without key must fail') })
ok(tr.current()?.index === 0, 'failed connect must not advance')
sim.mutate('[filezilla] connect', (w) => { ok(sftpConnect(w, { host: 'sftp://203.0.113.10', user: 'ubuntu', port: 22, key }).ok, 'FileZilla with key connects') })
ok(tr.current()?.index === 1, 'connect advances lab 1.2 to step 2', where)
sim.mutate('[filezilla] upload', (w) => { sftpTransfer(w, 'up', '/home/learner/shop-app/target/shop-app-1.0.0.jar', '/opt/myapp') })
sim.mutate('[filezilla] rename', (w) => { sftpRename(w, 'remote', '/opt/myapp/shop-app-1.0.0.jar', 'app.jar') })
ok(tr.current()?.index === 3, 'upload+rename reach the scp step', where)
await typeIn(T1, 'scp target/shop-app-1.0.0.jar ubuntu@203.0.113.10:/opt/myapp/app.jar', false)
ok(/Permission denied \(publickey\)/.test(tabText(T1)), 'scp without -i is refused')
await typeIn(T1, 'scp -i ~/.ssh/deploy.pem target/shop-app-1.0.0.jar ubuntu@203.0.113.10:/opt/myapp/app.jar')
await typeIn(T1, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10 "ls -lh /opt/myapp/app.jar"')
ok(tr.labDone('lab-1-2'), 'lab 1.2 done', where)

// ---------- Lab 1.3
await typeIn(T1, 'ssh ubuntu@203.0.113.10', false)
ok(sim.tab(T1)!.shell.ssh === null, 'ssh without key must not log in')
for (const s of STAGE_1.labs[2].steps) await typeIn(T1, s.command!)
ok(tr.labDone('lab-1-3'), 'lab 1.3 done', where)
ok(sim.world.state.packages.postgresql && sim.world.state.packages.java17, 'java and postgresql installed')

// ---------- Lab 1.4 (psql REPL + password prompt)
for (const s of STAGE_1.labs[3].steps.slice(0, 5)) await typeIn(T1, s.command!)
ok(sim.tab(T1)!.shell.repl === null, 'left psql')
await typeIn(T1, 'psql -h localhost -U shopuser -d shopdb -c "SELECT 1;"', false)
ok(sim.tab(T1)!.secret, 'psql asks for a password')
await typeIn(T1, 'wrong-password', false)
ok(/password authentication failed/.test(tabText(T1)), 'wrong password is rejected')
await typeIn(T1, 'psql -h localhost -U shopuser -d shopdb -c "SELECT 1;"', false)
await typeIn(T1, 'ShopPass123!')
ok(tr.labDone('lab-1-4'), 'lab 1.4 done', where)

// ---------- Lab 1.5 (naive run, then a laptop tab)
await typeIn(T1, 'cd /opt/myapp && java -jar app.jar &')
ok(/Tomcat started on port 8080 \(http\) with context path '\/'/.test(tabText(T1, 30)), 'Tomcat started line')
ok(/\[1\] 2142/.test(tabText(T1, 30)), 'job notice [1] 2142')
await typeIn(T1, 'curl http://localhost:8080/api/health')
await typeIn(T1, 'ss -tlnp | grep 8080')
const T2 = sim.addTab()!
await typeIn(T2, 'curl http://203.0.113.10:8080/api/orders')
ok(tr.labDone('lab-1-5'), 'lab 1.5 done', where)
let b = deriveBadges(sim.world)
ok(b.app === 'RUNNING' && b.db === 'RUNNING', 'badges RUNNING when deployed')

// ---------- Lab 1.6
await typeIn(T1, "pkill -f 'java -jar app.jar'")
b = deriveBadges(sim.world)
ok(b.app === 'CRASHED', 'app badge CRASHED after pkill')
// a foreground app must stay stoppable: after a page reload, and when killed from another terminal
{
  // on a copy of this machine, so process numbers in the checks below do not move
  sim.save(); store.set('copy', store.get('devops:v1:sim')!)
  const live = new Simulator(PLAYGROUND_STAGE1, { key: 'copy' })
  await live.run(T1, 'java -jar app.jar')
  const pid = live.tab(T1)!.hold?.pid
  ok(!!pid, 'java -jar holds its terminal')
  live.save()
  const back = new Simulator(PLAYGROUND_STAGE1, { key: 'copy' })
  ok(back.tab(T1)?.hold?.pid === pid, 'the running command survives a reload')
  back.interrupt(T1)
  ok(!back.tab(T1)!.hold && !back.world.procs.some((p) => p.pid === pid), 'Ctrl+C after a reload stops the app')
  const other = live.openRescue()!
  await live.run(other, "pkill -f 'java -jar app.jar'")
  ok(!live.tab(T1)!.hold, 'killing the app from another terminal frees the first one')
}
await typeIn(T1, 'nohup java -jar app.jar > app.log 2>&1 &')
ok(/\[1\] 2317/.test(tabText(T1, 6)), 'job notice [1] 2317')
await typeIn(T1, 'tail -f app.log', true)
await typeIn(T1, 'ps aux | grep java')
ok(tr.labDone('lab-1-6'), 'lab 1.6 done', where)
ok(sim.world.fs.remote['/opt/myapp/app.log'].content!.includes('nohup: ignoring input'), 'app.log starts with the nohup line')
await typeIn(T1, 'ss -tlnp')            // gate check: both ports
ok(tr.p.gate['gate-ss-both-ports'] === true, 'gate: ss shows 8080 and 5432')

// the survival property of lab 1.6: exit + reconnect keeps the nohup app alive
await typeIn(T1, 'exit', false)
ok(sim.world.state.processes.appPid !== null, 'nohup app survives exit')
await typeIn(T1, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10', false)

// ---------- chaos labs
for (const inc of STAGE_1.chaosLabs) {
  tr.inject(inc.id)
  const t = sim.current.shell.id
  const steps = [...inc.diagnosticTrail, ...inc.exactFix]
  if (inc.id === 'chaos-1-1') { b = deriveBadges(sim.world); ok(b.app === 'CRASHED', 'chaos 1.1 shows CRASHED', () => JSON.stringify(b)); ok(sim.world.remoteHistory.some((h) => h.includes('java -jar app.jar &')), 'history has naive start') }
  if (inc.id === 'chaos-1-2') ok(sim.world.state.listeners['8080'] === 2142, 'zombie owns 8080 as pid 2142')
  if (inc.id === 'chaos-1-3') { b = deriveBadges(sim.world); ok(b.db === 'DB_CONN_REFUSED' && b.app === 'DB_CONN_REFUSED', 'chaos 1.3 shows DB_CONN_REFUSED', () => JSON.stringify(b)) }
  if (inc.id === 'chaos-1-4') ok(sim.world.fs.local['/home/learner/.ssh/deploy.pem'].mode === '644', 'pem is 644')
  // make sure we are on the right machine for each scenario
  const needRemote = inc.id !== 'chaos-1-4' && inc.id !== 'chaos-1-1'
  if (needRemote && !sim.tab(t)!.shell.ssh) await sim.run(t, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
  if (inc.id === 'chaos-1-4' && sim.tab(t)!.shell.ssh) { const lt = sim.addTab()!; sim.selectTab(sim.tabs.length - 1); void lt }
  const tab = sim.current.shell.id
  for (let i = 0; i < steps.length; i++) {
    let line = steps[i].command!
    if (inc.id === 'chaos-1-3' && line.startsWith('sudo nano')) {
      await sim.run(tab, line)
      const e = sim.tab(tab)!.edit
      ok(!!e && e.sudo, 'sudo nano opens the editor')
      const content = sim.world.fs.remote[e!.path].content!.replace("listen_addresses = ''", "listen_addresses = 'localhost'")
      sim.saveEditor(tab, content)
      ok(tr.current()?.index === i + 1, 'editing postgresql.conf advances', where)
      ok(sim.world.state.listeners['5432'] === null, 'editing alone does NOT reopen door 5432 (needs restart)')
      continue
    }
    if (inc.id === 'chaos-1-1' && i === 0) { await typeIn(tab, steps[0].command!); continue }
    if (inc.id === 'chaos-1-1' && line === 'exit') { await typeIn(tab, 'exit', false); await typeIn(tab, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10'); continue }
    await typeIn(tab, line, false)
    const cur = tr.current()
    ok(!cur || cur.ref.id !== inc.id || cur.index > i, `${inc.id} step ${i + 1} (${line}) should advance`, where)
  }
  ok(tr.chaosDone(inc.id), `${inc.id} done`, where)
}
b = deriveBadges(sim.world)
ok(b.laptop === 'RUNNING', 'laptop badge')

// the hangup lesson end-to-end: a naive app does NOT survive exit
{
  const t = sim.addTab()!
  await sim.run(t, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
  await sim.run(t, 'pkill -f "java -jar app.jar"')
  await sim.run(t, 'cd /opt/myapp && java -jar app.jar &')
  ok(sim.world.state.processes.appManagedBy === 'none', 'naive app is not nohup')
  await sim.run(t, 'exit')
  ok(sim.world.state.processes.appPid === null, 'naive app dies on exit (SIGHUP)')
  await sim.run(t, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
  await sim.run(t, 'cd /opt/myapp && java -jar app.jar &')
  await sim.run(t, 'cd /opt/myapp && java -jar app.jar')
  ok(/Port 8080 was already in use/.test(tabText(t, 40)) && /BindException/.test(tabText(t, 40)), 'second start hits BindException')
}

// ---------- shell behaviours
{
  const t = sim.current.shell.id
  const out = async (l: string) => { await sim.run(t, l); return tabText(t, 8) }
  ok(/command not found|not found/.test(await out('foo')), 'unknown command')
  ok(/unlocks in Stage 4/.test(await out('docker ps')), 'docker is locked until stage 4')
  ok(/Permission denied/.test(await out('echo hi > /etc/hostname')), 'redirect into /etc needs permission')
  ok(/Interactive authentication required/.test(await out('systemctl restart postgresql')), 'systemctl without sudo')
  ok(/lock file/.test(await out('apt install -y curl')), 'apt without sudo')
}

// ---------- psql through the shared SQL bridge (fake PGlite output with the marker the real engine would print)
sqlBridge.run = async (sql) => ({ stdout: sql.includes('@@START@@') ? 'CREATE TABLE\nINSERT 0 3\n     m\n-----------\n @@START@@\n(1 row)\n\n id | customer\n----+----------\n  1 | Asha\n(1 row)\n\n' : '', stderr: '' })
{
  const t = sim.current.shell.id
  await sim.run(t, 'sudo -u postgres psql -d shopdb -c "SELECT * FROM orders;"')
  const text = tabText(t, 6)
  ok(text.includes('Asha') && !text.includes('@@START@@') && !text.includes('INSERT 0 3'), 'bridge strips the seed', () => text)
}
// psql must never trap the learner at the continuation prompt
{
  const t = sim.current.shell.id
  const prompt = () => sim.tab(t)!.shell.repl
  const buf = () => { const r = prompt(); return r?.kind === 'psql' ? r.buf : null }
  await sim.run(t, 'sudo -u postgres psql')
  await sim.run(t, 'SELECT 1')
  await sim.run(t, '\\q'); ok(!prompt(), '\\q leaves psql even with an unfinished statement')
  await sim.run(t, 'sudo -u postgres psql')
  await sim.run(t, 'SELECT 1'); sim.interrupt(t); ok(buf() === '', 'Ctrl+C clears the unfinished statement')
  await sim.run(t, 'SELECT 1'); await sim.run(t, '\\r'); ok(buf() === '', '\\r clears the unfinished statement')
  await sim.run(t, 'quit'); ok(!prompt(), 'quit leaves psql when nothing is half typed')
  await sim.run(t, 'sudo -u postgres psql')
  await sim.run(t, '/q'); ok(buf() === '' && /still inside psql/.test(tabText(t, 2)), 'a forward-slash /q gets a way-out hint', () => tabText(t, 3))
  await sim.run(t, '\\q'); ok(!prompt(), 'back at the Linux prompt')
}

// ---------- quiz + stage completion
ok(!tr.isComplete(), 'stage is not complete before the quiz')
const wrong = tr.submitQuiz([0, 0, 0, 0, 0])
ok(!wrong.passed, 'wrong quiz answers fail')
const right = tr.submitQuiz(STAGE_1.unlockGate.quiz.questions.map((q) => q.answerIndex))
ok(right.passed, 'right answers pass')
ok(tr.isComplete() && tr.p.stageComplete, 'stage complete after everything', () => JSON.stringify(tr.gateItems().filter((i) => !i.done)))


// =====================================================================================================================
// STAGE 2
// =====================================================================================================================
const sim2 = new Simulator(PLAYGROUND_STAGE2, { stage: 2, key: 'devops:v1:sim:stage-2', init: enterStage2 })
const tr2 = new Tracker(STAGE_2, sim2)
const text2 = (id: number, n = 14) => stripAnsi(sim2.tab(id)!.lines.slice(-n).map((l) => (l.t === 'cmd' ? `${l.prompt}${l.s}` : l.s)).join('\n'))
const where2 = () => { const c = tr2.current(); return c ? `   at ${c.ref.id} step ${c.index + 1}/${c.total}: ${c.step.instruction}\n   last output:\n${text2(sim2.current.shell.id, 18)}` : '   (no active step)' }
async function go(id: number, line: string, expectAdvance = true) {
  const before = tr2.current(); const idx = before?.index
  await sim2.run(id, line)
  if (sim2.tab(id)?.hold) sim2.interrupt(id)
  if (expectAdvance && before) { const after = tr2.current(); ok(!after || after.ref.id !== before.ref.id || after.index > idx!, `[s2] "${line}" should complete ${before.ref.id} step ${idx! + 1}`, where2) }
}
async function editFile(id: number, cmd: string, content: string, expectAdvance = true) {
  const before = tr2.current(); const idx = before?.index
  await sim2.run(id, cmd)
  const e = sim2.tab(id)!.edit
  ok(!!e, `[s2] ${cmd} opens the editor`)
  const r = sim2.saveEditor(id, content)
  ok(r.ok, `[s2] saving ${e?.path} works`, () => r.msg)
  sim2.closeEditor(id)
  if (expectAdvance && before) { const after = tr2.current(); ok(!after || after.ref.id !== before.ref.id || after.index > idx!, `[s2] editing via "${cmd}" should complete ${before.ref.id} step ${idx! + 1}`, where2) }
}

ok(tr.p.stageComplete, 'stage 1 complete (prerequisite for stage 2)')
ok(sim2.world.state.stage === 2 && !sim2.world.state.processes.appPid, 'stage 2 world starts with nothing running')
const S1 = sim2.current.shell.id

// ---------- Lab 2.1
await go(S1, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
await sim2.run(S1, 'sudo nano /etc/springboot.env'); { const r = sim2.saveEditor(S1, 'DB_URL=x\n'); ok(r.ok, 'editor saves'); sim2.closeEditor(S1) }
ok(tr2.current()?.index === 1, 'a 1-line env file does not satisfy the 3-key step', where2)
await editFile(S1, 'sudo nano /etc/springboot.env', ENV_FILE, false)
ok(tr2.current()?.index === 2, 'env file with 3 keys advances', where2)
await go(S1, 'sudo chmod 600 /etc/springboot.env')
await sim2.run(S1, 'systemctl status springboot'); ok(/could not be found/.test(text2(S1)), 'no unit before the file exists')
await editFile(S1, 'sudo nano /etc/systemd/system/springboot.service', UNIT_FILE)
await go(S1, 'sudo systemctl daemon-reload')
await go(S1, 'sudo systemctl enable --now springboot')
ok(/Created symlink/.test(text2(S1, 8)), 'enable prints Created symlink')
await go(S1, 'systemctl status springboot')
let b2 = deriveBadges(sim2.world)
ok(b2.systemd === 'RUNNING' && b2.app === 'RUNNING', 'systemd and app badges RUNNING', () => JSON.stringify(b2))
ok(sim2.world.state.processes.appManagedBy === 'systemd' && sim2.world.state.systemd.springbootService === 'enabled-running', 'state: managed by systemd')
await sim2.run(S1, 'ps aux | grep java'); ok(/\/usr\/bin\/java -jar \/opt\/myapp\/app\.jar/.test(text2(S1, 6)), 'ps shows the systemd ExecStart')
// reboot
await go(S1, 'sudo reboot')
ok(sim2.tab(S1)!.shell.ssh === null, 'reboot hangs up the SSH session')
ok(/closed by remote host/.test(text2(S1, 6)), 'reboot prints the closed-by-remote-host line')
ok(sim2.world.state.processes.appPid !== null && sim2.world.state.processes.appManagedBy === 'systemd', 'the enabled service came back by itself after reboot')
await go(S1, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10', false)
ok(sim2.tab(S1)!.shell.ssh === null && /Connection refused/.test(text2(S1, 6)), 'ssh is refused while the server is still booting')
await go(S1, 'sleep 20', false)
await go(S1, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
await go(S1, 'curl localhost:8080/api/health')
await go(S1, 'journalctl -u springboot -f')
ok(tr2.labDone('lab-2-1'), 'lab 2.1 done', where2)
ok((sim2.world.x.sd.journal.springboot ?? []).some((l) => /Started Shop Spring Boot App/.test(l)), 'journal has the start line')

// ---------- systemd behaviours: SIGTERM is a clean stop, SIGKILL is a crash that gets restarted
{
  const pid = () => sim2.world.state.processes.appPid
  const p1 = pid()!
  await sim2.run(S1, `sudo kill -9 ${p1}`)
  ok(pid() === null && sim2.world.x.sd.units.springboot.active === 'activating', 'kill -9 crashes the service, systemd schedules a restart', () => JSON.stringify(sim2.world.x.sd.units.springboot))
  await sim2.run(S1, 'sleep 6')
  ok(pid() !== null && pid() !== p1, 'systemd restarted the killed service')
  await sim2.run(S1, `sudo kill ${pid()}`)
  ok(pid() === null && sim2.world.x.sd.units.springboot.active === 'inactive', 'SIGTERM (143) is a clean stop: no restart loop')
  await sim2.run(S1, 'sudo systemctl start springboot')
  ok(pid() !== null, 'start brings it back')
  await sim2.run(S1, 'systemctl restart springboot'); ok(/Interactive authentication required/.test(text2(S1, 4)), 'systemctl restart needs sudo')
  await sim2.run(S1, 'journalctl -u nosuch'); ok(/No entries/.test(text2(S1, 2)), 'journalctl for an unknown unit says no entries')
}

// ---------- Lab 2.2
await go(S1, 'sudo apt install -y nginx')
await go(S1, 'curl http://203.0.113.10')
ok(sim2.world.state.listeners['80'] !== null, 'nginx listens on 80')
await editFile(S1, 'sudo nano /etc/nginx/sites-available/shop', SITE_FILE)
{
  // the lesson behind `rm sites-enabled/default`: a visitor typing the bare IP matches no server_name, so the default site answers
  sim2.world.fs.remote['/etc/nginx/sites-enabled/shop'] = { type: 'file', mode: '777', owner: 'root', size: 0, mtime: sim2.world.clock, link: '/etc/nginx/sites-available/shop' }
  await sim2.run(S1, 'sudo systemctl reload nginx')
  await sim2.run(S1, 'curl http://203.0.113.10/api/health'); ok(/404 Not Found/.test(text2(S1, 8)), 'with the default site enabled it wins for a bare-IP visitor (404, not the app)', () => text2(S1, 8))
  delete sim2.world.fs.remote['/etc/nginx/sites-enabled/shop']
  await sim2.run(S1, 'sudo systemctl reload nginx')
}
await go(S1, 'sudo rm /etc/nginx/sites-enabled/default')
await go(S1, 'sudo ln -s /etc/nginx/sites-available/shop /etc/nginx/sites-enabled/')
await sim2.run(S1, 'ls -l /etc/nginx/sites-enabled'); ok(/shop -> \/etc\/nginx\/sites-available\/shop/.test(text2(S1, 4)), 'ls -l shows the symlink')
await sim2.run(S1, 'nginx -t'); ok(/Permission denied/.test(text2(S1, 6)), 'nginx -t without sudo is refused')
// a broken file is caught with a line number, and reload keeps the old config
{
  const good = sim2.world.fs.remote['/etc/nginx/sites-available/shop'].content!
  sim2.world.fs.remote['/etc/nginx/sites-available/shop'].content = good.replace('proxy_pass http://127.0.0.1:8080;', 'proxy_pass http://127.0.0.1:8080')
  await sim2.run(S1, 'sudo nginx -t'); ok(/\[emerg\].* in \/etc\/nginx\/sites-enabled\/shop:\d+/.test(text2(S1, 6)), 'nginx -t reports the broken line', () => text2(S1, 6))
  await sim2.run(S1, 'sudo systemctl reload nginx'); ok(/Job for nginx\.service failed/.test(text2(S1, 6)), 'reload of a broken config fails')
  ok(sim2.world.state.listeners['80'] !== null, 'the old working config keeps serving after a failed reload')
  sim2.world.fs.remote['/etc/nginx/sites-available/shop'].content = good
}
await go(S1, 'sudo nginx -t')
await go(S1, 'sudo systemctl reload nginx')
const W2 = sim2.addTab()!
await go(W2, 'curl http://203.0.113.10/api/health')
await go(S1, 'sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d shop.example.com')
ok(sim2.world.state.listeners['443'] !== null, 'nginx now listens on 443')
await go(W2, 'curl -I https://shop.example.com')
ok(tr2.labDone('lab-2-2'), 'lab 2.2 done', where2)
await sim2.run(W2, 'curl -I https://203.0.113.10/api/health'); ok(/certificate subject name/.test(text2(W2, 4)), 'a certificate for a domain does not match the bare IP')
await sim2.run(W2, 'curl -I http://localhost'); ok(/refused/.test(text2(W2, 4)), 'localhost on the laptop is the laptop')

// ---------- Lab 2.3
await go(S1, 'sudo ufw allow 22,80,443/tcp')
await go(S1, 'sudo ufw enable')
await go(S1, 'sudo ufw status numbered')
ok(/\[ 1\] 22\/tcp/.test(text2(S1, 12)), 'ufw status numbered shows rule 1')
await go(W2, 'curl http://203.0.113.10:8080/api/health')
ok(tr2.labDone('lab-2-3'), 'lab 2.3 done', where2)
await go(W2, 'curl https://shop.example.com/api/health', false)
ok(tr2.p.gate['gate-front-desk'] === true, 'gate: front desk answers through nginx', () => text2(W2, 6))
ok(tr2.p.gate['gate-door-8080'] === true, 'gate: port 8080 times out from outside')
b2 = deriveBadges(sim2.world)
ok(b2.nginx === 'RUNNING' && b2.systemd === 'RUNNING' && b2.db === 'RUNNING', 'all-green topology after the labs', () => JSON.stringify(b2))
await sim2.run(W2, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10'); ok(sim2.tab(W2)!.shell.ssh !== null, 'ssh (door 22) still works with the firewall on')
await sim2.run(W2, 'exit')

// ---------- chaos 2.1: wrong upstream -> 502
tr2.inject('chaos-2-1')
b2 = deriveBadges(sim2.world)
ok(b2.nginx === '502_BAD_GATEWAY' && b2.app === 'RUNNING', 'chaos 2.1 shows 502 on nginx while the app is fine', () => JSON.stringify(b2))
{
  const inc = STAGE_2.chaosLabs[0]; const steps = [...inc.diagnosticTrail, ...inc.exactFix]
  for (let i = 0; i < steps.length; i++) {
    if (inc.id === 'chaos-2-1' && i === 3) { const f = sim2.world.fs.remote['/etc/nginx/sites-available/shop'].content!; await editFile(S1, 'sudo nano /etc/nginx/sites-available/shop', f.replace(':8088', ':8080')); ok(sim2.world.state.listeners['80'] !== null, 'still serving'); continue }
    await go(S1, steps[i].command!, false)
    const cur = tr2.current(); ok(!cur || cur.ref.id !== inc.id || cur.index > i, `[s2] chaos-2-1 step ${i + 1} (${steps[i].command}) should advance`, where2)
  }
  ok(tr2.chaosDone('chaos-2-1'), 'chaos 2.1 done', where2)
}

// ---------- chaos 2.2: firewall lockout, rescue console
tr2.inject('chaos-2-2')
ok(sim2.tabs.every((t) => !t.shell.ssh), 'lockout drops every ssh session')
{
  const L = sim2.current.shell.id
  await go(L, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
  const b = deriveBadges(sim2.world); ok(b.app === 'RUNNING' && sim2.world.state.processes.appManagedBy === 'systemd', 'the service survived the lockout (systemd, not a login session)')
  const R = sim2.openRescue()!
  ok(sim2.tab(R)!.shell.rescue === true && !!sim2.tab(R)!.shell.ssh, 'rescue console is a remote shell that needs no network')
  await go(R, 'sudo ufw status')
  await go(R, 'sudo ufw allow 22/tcp'); await go(R, 'sudo ufw reload')
  await sim2.run(R, 'exit'); ok(!sim2.tab(R), 'exit closes the rescue console')
  const L2 = sim2.current.shell.id
  await go(L2, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
  ok(tr2.chaosDone('chaos-2-2'), 'chaos 2.2 done', where2)
  await sim2.run(L2, 'exit')
}

// ---------- chaos 2.3: restart loop from a missing EnvironmentFile
tr2.inject('chaos-2-3')
b2 = deriveBadges(sim2.world)
ok(b2.systemd === 'CrashLoopBackOff' && b2.app === 'CrashLoopBackOff', 'chaos 2.3 shows CrashLoopBackOff', () => JSON.stringify(b2))
ok(sim2.world.state.systemd.springbootService === 'restart-loop', 'state: restart-loop')
{
  const t = sim2.current.shell.id
  if (!sim2.tab(t)!.shell.ssh) await sim2.run(t, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
  const inc = STAGE_2.chaosLabs[2]; const steps = [...inc.diagnosticTrail, ...inc.exactFix]
  for (let i = 0; i < steps.length; i++) {
    if (steps[i].command?.startsWith('sudo nano')) { await editFile(t, steps[i].command!, ENV_FILE); continue }
    await go(t, steps[i].command!, false)
    const cur = tr2.current(); ok(!cur || cur.ref.id !== inc.id || cur.index > i, `[s2] chaos-2-3 step ${i + 1} (${steps[i].command}) should advance`, where2)
  }
  ok(tr2.chaosDone('chaos-2-3'), 'chaos 2.3 done', where2)
  b2 = deriveBadges(sim2.world); ok(b2.systemd === 'RUNNING', 'service healthy again')
}
{
  // a flapping unit really loops: journal shows restart counters
  tr2.inject('chaos-2-3')
  await sim2.run(sim2.current.shell.id, 'journalctl -u springboot -n 40 --no-pager')
  ok(/restart counter is at \d+/.test(text2(sim2.current.shell.id, 40)), 'journal shows restart counters')
}

// ---------- chaos 2.2 order lesson, quiz, gate
ok(!tr2.isComplete(), 'stage 2 incomplete before the quiz')
ok(!tr2.submitQuiz([0, 0, 0, 0, 0]).passed, 'stage 2 wrong answers fail')
ok(tr2.submitQuiz(STAGE_2.unlockGate.quiz.questions.map((q) => q.answerIndex)).passed, 'stage 2 right answers pass')
ok(tr2.isComplete() && tr2.p.stageComplete, 'stage 2 complete', () => JSON.stringify(tr2.gateItems().filter((i) => !i.done)))

// =====================================================================================================================
// STAGE 3 ENGINE PRIMITIVES (Phase 3a): symlinks in paths, readlink / ln -sfn / mv -T, and the script runner. No Stage 3 content yet.
// =====================================================================================================================
{
  const s3 = new Simulator(PLAYGROUND_STAGE2, { stage: 2, key: 'devops:v1:sim:stage-3-engine', init: enterStage2 })
  s3.world.state.stage = 3
  const R = s3.openRescue()!
  const put = (path: string, content: string, mode = '755') => { s3.world.fs.remote[path] = { type: 'file', mode, owner: 'ubuntu', size: content.length, content, mtime: s3.world.clock } }
  const out = async (line: string) => {
    await s3.run(R, line)
    const ls = s3.tab(R)!.lines
    const i = [...ls].reverse().findIndex((l) => l.t === 'cmd')
    return stripAnsi(ls.slice(ls.length - i).map((l) => l.s).join('\n'))
  }
  put('/opt/myapp/deploy.sh', [
    '#!/usr/bin/env bash', 'set -euo pipefail', 'APP=/opt/myapp', 'VERSION=${1:?usage: deploy.sh <version>}',
    'mkdir -p "$APP/releases/$VERSION"', 'cp "$APP/app.jar" "$APP/releases/$VERSION/app.jar"', 'ln -sfn "$APP/releases/$VERSION" "$APP/current"',
    'if [[ "$(readlink "$APP/current")" == *"$VERSION"* ]]; then echo "DEPLOY OK: $VERSION"; else echo BAD; fi', 'false', 'echo NOT-REACHED', '',
  ].join('\n'))
  put('/opt/myapp/plain.sh', 'echo hi\n', '644')
  put('/opt/myapp/fn.sh', ['set -e', 'f() { echo "in f $1"; return 3; }', 'f x || echo "f gave $?"', 'for n in a b; do echo "n=$n"; done', 'T=$((2 + 3 * 4))', 'echo "t=$T"', 'grep -q zzz /etc/hostname || exit 7', 'echo NOT-REACHED', ''].join('\n'))
  put('/opt/myapp/unset.sh', 'set -u\necho "v=$NOPE"\necho NOT-REACHED\n')

  let o = await out('cd /opt/myapp && ./deploy.sh')
  ok(/deploy\.sh: line 4: 1: usage: deploy\.sh <version>/.test(o), 'script: ${1:?msg} prints the usage error with a line number', () => o)
  o = await out('./deploy.sh v2'); ok(/DEPLOY OK: v2/.test(o) && !/NOT-REACHED/.test(o), 'script: runs, and set -e stops at the failing command', () => o)
  o = await out('echo "rc=$?"'); ok(/rc=1/.test(o), '$? carries the previous line status', () => o)
  o = await out('./deploy.sh v2 >/dev/null; echo "rc=$?"'); ok(/rc=1/.test(o), '$? sees a status inside the same line', () => o)
  o = await out('./plain.sh'); ok(/Permission denied/.test(o) && /chmod \+x/.test(o), './script without the x bit: Permission denied plus a chmod hint', () => o)
  o = await out('bash plain.sh'); ok(/^hi$/m.test(o), 'bash script.sh does not need the x bit', () => o)
  o = await out('bash fn.sh; echo "rc=$?"'); ok(/in f x/.test(o) && /f gave 3/.test(o) && /n=a/.test(o) && /n=b/.test(o) && /t=14/.test(o) && /rc=7/.test(o) && !/NOT-REACHED/.test(o), 'script: functions, return codes, for, arithmetic, `|| exit`', () => o)
  o = await out('bash unset.sh'); ok(/NOPE: unbound variable/.test(o) && !/NOT-REACHED/.test(o), 'script: set -u stops on an unset variable', () => o)
  o = await out('sudo ./deploy.sh v3 > /tmp/out.log 2>&1; head -1 /tmp/out.log; ls -ld /opt/myapp/releases/v3')
  ok(/DEPLOY OK: v3/.test(o) && /root/.test(o), 'script: sudo ./script runs as root and honours redirects', () => o)
  o = await out('readlink /opt/myapp/current'); ok(o.trim() === '/opt/myapp/releases/v3', 'readlink prints the link text', () => o)
  o = await out('ls /opt/myapp/current/'); ok(/app\.jar/.test(o), 'a link to a folder is followed in the middle of a path and by `ls link/`', () => o)
  o = await out('cat /opt/myapp/current/app.jar | head -c 0; ls -l /opt/myapp/current'); ok(/current -> \/opt\/myapp\/releases\/v3/.test(o), 'ls -l shows the link itself', () => o)
  o = await out('cd releases && ln -s v2 cur && ls -l cur/ && readlink -f cur && cd ..'); ok(/app\.jar/.test(o) && /\/opt\/myapp\/releases\/v2/.test(o), 'relative symlinks resolve from the link folder', () => o)
  o = await out('rm -rf /opt/myapp/releases/v3; ls -l /opt/myapp/current; ls /opt/myapp/current'); ok(/current -> \/opt\/myapp\/releases\/v3/.test(o) && /cannot access/.test(o), 'a dangling link: ls -l shows it, ls link fails', () => o)
  o = await out('mkdir /tmp/a /tmp/b; ln -s /tmp/a /tmp/ptr; mv /tmp/b /tmp/ptr; ls /tmp/a'); ok(/^b$/m.test(o), 'mv onto a link to a folder moves INTO the folder (the classic trap)', () => o)
  o = await out('mkdir /tmp/c; ln -s /tmp/c /tmp/cur; ln -sfn /tmp/a /tmp/tmpl; mv -T /tmp/tmpl /tmp/cur; readlink /tmp/cur'); ok(o.trim() === '/tmp/a', 'mv -T replaces the link itself in one step', () => o)
  o = await out('touch /tmp/f; ln -s /tmp/c /tmp/f'); ok(/File exists/.test(o), 'ln -s without -f refuses to overwrite a file', () => o)
  o = await out('ln -s /tmp/c /tmp/ptr; ls /tmp/a'); ok(/\bb\s+c\b/.test(o), 'ln -s onto a link to a folder (no -n) creates the link inside the folder', () => o)
  o = await out('ln -sfn /tmp/b /tmp/cur; readlink /tmp/cur; ls /tmp/c'); ok(/^\/tmp\/b$/m.test(o), 'ln -sfn replaces the link (and does not create a link inside the old target)', () => o)
  o = await out('[[ -L /tmp/ptr ]] && echo is-link; [ -d /tmp/ptr ] && echo is-dir; test -f /tmp/ptr || echo not-file'); ok(/is-link/.test(o) && /is-dir/.test(o) && /not-file/.test(o), 'test builtin: -L -d -f', () => o)
}

// =====================================================================================================================
// STAGE 3 WORLD (Phase 3b): releases layout, rsync, du, the jar check behind `current`, Chaos 3.1 / 3.2 mechanics. No Stage 3 content yet.
// =====================================================================================================================
{
  const s3 = new Simulator(PLAYGROUND_STAGE2, { stage: 3, key: 'devops:v1:sim:stage-3-world', init: enterStage3 })
  const R = s3.openRescue()!
  const out = async (line: string) => {
    await s3.run(R, line)
    const ls = s3.tab(R)!.lines
    const i = [...ls].reverse().findIndex((l) => l.t === 'cmd')
    return stripAnsi(ls.slice(ls.length - i).map((l) => l.s).join('\n'))
  }
  const DEPLOY = [
    '#!/usr/bin/env bash', 'set -euo pipefail', '', 'APP_DIR=/opt/myapp', 'VERSION=${1:?usage: deploy.sh <version>}',
    'mkdir -p "$APP_DIR/releases/$VERSION" "$APP_DIR/shared/logs"', 'rsync -av "/tmp/upload/app.jar" "$APP_DIR/releases/$VERSION/app.jar"',
    'cp "$APP_DIR/releases/v1/application.properties" "$APP_DIR/releases/$VERSION/application.properties"',
    'ln -sfn "$APP_DIR/releases/$VERSION" "$APP_DIR/current"', 'sudo systemctl restart springboot',
    'sudo systemctl is-active --quiet springboot && echo "DEPLOY OK: $VERSION"',
    "curl -fsS http://localhost/api/health | grep -q '\"UP\"' && echo \"SMOKE TEST PASSED\"", '',
  ].join('\n')
  s3.world.fs.remote['/opt/myapp/deploy.sh'] = { type: 'file', mode: '755', owner: 'ubuntu', size: DEPLOY.length, content: DEPLOY, mtime: s3.world.clock }

  let o = await out('ls -l /opt/myapp; systemctl is-active springboot; curl -s http://localhost/api/health')
  ok(/current -> releases\/v1/.test(o) && /^active$/m.test(o) && /UP/.test(o), 'stage 3 start: current -> releases/v1, service running from it, health UP', () => o)
  o = await out('cd /opt/myapp && ./deploy.sh v2')
  ok(/sending incremental file list/.test(o) && /^app\.jar$/m.test(o) && /DEPLOY OK: v2/.test(o) && /SMOKE TEST PASSED/.test(o), 'lab 3.1: deploy.sh v2 copies, switches, restarts, smoke-tests', () => o)
  o = await out('ls -l /opt/myapp/current; ls /opt/myapp/releases/')
  ok(/current -> \/opt\/myapp\/releases\/v2/.test(o) && /v1\s+v2/.test(o), 'lab 3.1: current -> v2 and both releases present', () => o)
  o = await out('./deploy.sh v2')
  ok(/DEPLOY OK: v2/.test(o) && !/^app\.jar$/m.test(o), 'lab 3.1: second run is idempotent (rsync sends nothing)', () => o)
  o = await out('rsync -avn /tmp/upload/app.jar /opt/myapp/releases/v9/'); ok(/DRY RUN/.test(o) || /mkdir/.test(o), 'rsync -n does not copy', () => o)
  o = await out('du -sh /opt/myapp/releases/*'); ok(/\d+M\s+\/opt\/myapp\/releases\/v1/.test(o) && /\d+M\s+\/opt\/myapp\/releases\/v2/.test(o), 'du -sh sizes the releases', () => o)

  // Chaos 3.2: a demolished track
  o = await out('rm -rf /opt/myapp/releases/v2; ls -l /opt/myapp/current; sudo systemctl restart springboot; systemctl status springboot --no-pager | head -12')
  ok(/current -> \/opt\/myapp\/releases\/v2/.test(o) && /status=1\/FAILURE|exited|activating|failed/.test(o), 'chaos 3.2: dangling current, service fails to start', () => o)
  o = await out('journalctl -u springboot -n 8 --no-pager'); ok(/Unable to access jarfile \/opt\/myapp\/current\/app\.jar/.test(o), 'chaos 3.2: journal says Unable to access jarfile', () => o)
  o = await out('ln -sfn /opt/myapp/releases/v1 /opt/myapp/current && sudo systemctl restart springboot; sleep 8; curl -s http://localhost/api/health'); ok(/UP/.test(o), 'chaos 3.2: re-pointing current and restarting heals it', () => o)

  // Chaos 3.1: disk full blocks the upload
  s3.world.state.disks.rootUsedPct = 100
  o = await out('rsync -av /tmp/upload/app.jar /opt/myapp/releases/v1/new.jar; echo "rc=$?"'); ok(/No space left on device/.test(o) && /rc=11/.test(o), 'chaos 3.1: rsync fails with No space left on device', () => o)
  s3.world.state.disks.rootUsedPct = 18
  // laptop -> server over ssh
  const L = s3.addTab()!
  const lout = async (line: string) => { await s3.run(L, line); const ls = s3.tab(L)!.lines; const i = [...ls].reverse().findIndex((l) => l.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((l) => l.s).join('\n')) }
  o = await lout(`rsync -av -e "ssh -i ${PEM}" ${LOCAL_PROJECT}/target/${JAR_NAME} ubuntu@203.0.113.10:/tmp/upload/laptop.jar`)
  ok(/sending incremental file list/.test(o) && new RegExp(JAR_NAME).test(o) && !!s3.world.fs.remote['/tmp/upload/laptop.jar'], 'rsync from the laptop to the server over ssh', () => o)
  o = await lout(`rsync -av ${LOCAL_PROJECT}/target/${JAR_NAME} ubuntu@203.0.113.10:/tmp/upload/x.jar`)
  ok(/Permission denied \(publickey\)/.test(o), 'rsync over ssh without the key: Permission denied (publickey)', () => o)
}

// =====================================================================================================================
// STAGE 3 (Phase 3c): logrotate, cron + backups, restore drill, and the three chaos injections.
// =====================================================================================================================
{
  // a tiny stand-in for PGlite: the orders table exists only when the seed is sent along with the query
  sqlBridge.run = async (sql) => {
    const seeded = /CREATE TABLE orders/.test(sql), count = /COUNT\(\*\)/i.test(sql)
    if (/FROM orders/i.test(sql) && !seeded) return { stdout: '', stderr: 'ERROR:  relation "orders" does not exist' }
    return { stdout: count ? `${sql.includes('@@START@@') ? 'CREATE TABLE\nINSERT 0 3\n     m\n-----------\n @@START@@\n(1 row)\n\n' : ''} count\n-------\n     3\n(1 row)\n\n` : '', stderr: '' }
  }
  const s = new Simulator(PLAYGROUND_STAGE2, { stage: 3, key: 'devops:v1:sim:stage-3c', init: enterStage3 })
  const U = s.openRescue()!
  const out = async (line: string) => {
    await s.run(U, line)
    if (s.tab(U)!.hold) s.interrupt(U)
    const ls = s.tab(U)!.lines
    const i = [...ls].reverse().findIndex((l) => l.t === 'cmd')
    return stripAnsi(ls.slice(ls.length - i).map((l) => l.s).join('\n'))
  }
  const edit = async (cmd: string, content: string) => { await s.run(U, cmd); const r = s.saveEditor(U, content); s.closeEditor(U); return r }
  const rootedOk = (m: string) => ok(!/not found|Permission denied/.test(m), 'no unexpected errors', () => m)
  void rootedOk

  // Lab 3.2: logrotate
  let r = await edit('sudo nano /etc/logrotate.d/shop', '/opt/myapp/shared/logs/*.log {\n    weekly\n    rotate 4\n    compress\n    missingok\n    notifempty\n    copytruncate\n}\n')
  ok(r.ok, 'lab 3.2: the logrotate config can be written', () => r.msg)
  let o = await out('sudo logrotate -d /etc/logrotate.d/shop')
  ok(/rotating pattern: \/opt\/myapp\/shared\/logs\/\*\.log/.test(o) && /log needs rotating/.test(o), 'lab 3.2: logrotate -d shows the plan', () => o)
  o = await out('ls /opt/myapp/shared/logs/'); ok(!/app\.log\.1\.gz/.test(o), 'lab 3.2: a dry run changes nothing', () => o)
  o = await out('logrotate -f /etc/logrotate.d/shop'); ok(/Permission denied/.test(o), 'lab 3.2: logrotate needs sudo', () => o)
  o = await out('sudo logrotate -f /etc/logrotate.d/shop; ls -l /opt/myapp/shared/logs/'); ok(/app\.log\.1\.gz/.test(o) && /\s0 .* app\.log\n/.test(o + '\n'), 'lab 3.2: -f rotates, compresses and truncates', () => o)
  o = await out('sudo logrotate -f /etc/logrotate.d/shop; ls /opt/myapp/shared/logs/'); ok(/app\.log\.1\.gz/.test(o) && !/app\.log\.2\.gz/.test(o), 'lab 3.2: notifempty skips the empty log', () => o)

  // Lab 3.3: backup.sh and cron
  const BACKUP = ['#!/usr/bin/env bash', 'TS=$(date +%Y%m%d-%H%M%S)', 'pg_dump -U shopuser -h localhost shopdb | gzip > /opt/myapp/shared/backups/shopdb-$TS.sql.gz', "find /opt/myapp/shared/backups -name 'shopdb-*.sql.gz' -mtime +7 -delete", ''].join('\n')
  s.world.fs.remote['/opt/myapp/backup.sh'] = { type: 'file', mode: '644', owner: 'ubuntu', size: BACKUP.length, content: BACKUP, mtime: s.world.clock }
  o = await out('/opt/myapp/backup.sh'); ok(/Permission denied/.test(o) && /chmod \+x/.test(o), 'lab 3.3: backup.sh needs chmod +x first', () => o)
  o = await out('chmod +x /opt/myapp/backup.sh && /opt/myapp/backup.sh; ls /opt/myapp/shared/backups/'); ok(/shopdb-20261124-\d{6}\.sql\.gz/.test(o), 'lab 3.3: backup.sh writes a dated dump', () => o)
  o = await out('crontab -l'); ok(/no crontab for ubuntu/.test(o), 'lab 3.3: no crontab yet')
  r = await edit('crontab -e', '0 2 * * * /opt/myapp/backup.sh >> /opt/myapp/shared/logs/backup.log 2>&1\n'); ok(r.ok && /installing new crontab/.test(r.msg), 'lab 3.3: crontab -e installs the line', () => r.msg)
  r = await edit('crontab -e', '0 2 * * /opt/myapp/backup.sh\n'); ok(!r.ok && /bad/.test(r.msg), 'lab 3.3: a crontab with a bad schedule is refused', () => r.msg)
  r = await edit('crontab -e', '0 2 * * * /opt/myapp/backup.sh >> /opt/myapp/shared/logs/backup.log 2>&1\n'); ok(r.ok, 'lab 3.3: crontab -e again', () => r.msg)
  o = await out('crontab -l'); ok(/^0 2 \* \* \* \/opt\/myapp\/backup\.sh/m.test(o), 'lab 3.3: crontab -l lists the line', () => o)
  o = await out('sleep 86400; ls /opt/myapp/shared/backups/'); ok(/shopdb-20261125-0200\d\d\.sql\.gz/.test(o), 'lab 3.3: after a day cron has made the 02:00 backup', () => o)
  o = await out('grep CRON /var/log/syslog | tail -1'); ok(/CRON\[\d+\]: \(ubuntu\) CMD \(\/opt\/myapp\/backup\.sh/.test(o), 'lab 3.3: the syslog shows the cron run', () => o)
  o = await out('cat /opt/myapp/shared/logs/backup.log | head -2; echo "[end]"'); ok(/\[end\]/.test(o), 'lab 3.3: cron output goes to its own redirect', () => o)
  o = await out('sleep 864000; ls /opt/myapp/shared/backups/ | wc -l; ls /opt/myapp/shared/backups/ | head -3'); ok(!/20261123/.test(o), 'lab 3.3: old backups are pruned after 7 days', () => o)

  // Lab 3.4: restore drill
  await s.run(U, 'sudo -u postgres psql -c "CREATE DATABASE shopdb_restore OWNER shopuser;"')
  await out('sudo -u postgres psql -c "GRANT ALL ON DATABASE shopdb_restore TO shopuser;"')
  const bk = Object.keys(s.world.fs.remote).filter((k) => k.includes('/shared/backups/shopdb-')).sort().pop()!
  o = await out(`gunzip -c ${bk} | psql -U shopuser -h localhost -d shopdb_restore`); ok(/CREATE TABLE/.test(o) && /COPY 3/.test(o), 'lab 3.4: restoring into the scratch database', () => o)
  o = await out('psql -U shopuser -h localhost -d shopdb_restore -c "SELECT COUNT(*) FROM orders;"'); ok(/\b3\b/.test(o), 'lab 3.4: the row count matches', () => o)
  o = await out(`gunzip -c ${bk} | psql -U shopuser -h localhost -d shopdb_restore`); ok(/already exists/.test(o), 'lab 3.4: restoring twice into the same database complains', () => o)
  await s.run(U, 'mv ~/.pgpass ~/.pgpass.off')
  o = await out('pg_dump -U shopuser -h localhost shopdb | head -2'); ok(/no password supplied/.test(o), 'pg_dump without a password: the cron-style failure', () => o)

  // Chaos 3.1 / 3.2 / 3.3 injections
  const inj = (name: string) => { const sx = new Simulator(PLAYGROUND_STAGE2, { stage: 3, key: `devops:v1:sim:stage-3c-${name}`, init: enterStage3 }); sx.inject(`${name}()`); return sx }
  {
    const x = inj('diskFull'); const X = x.openRescue()!
    const run = async (l: string) => { await x.run(X, l); const ls = x.tab(X)!.lines; const i = [...ls].reverse().findIndex((q) => q.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((q) => q.s).join('\n')) }
    let q = await run('df -h /'); ok(/100%/.test(q), 'chaos 3.1: df shows 100%', () => q)
    q = await run('rsync -av /tmp/upload/app.jar /opt/myapp/releases/v9/app.jar'); ok(/No space left on device|mkdir/.test(q), 'chaos 3.1: the deploy cannot write', () => q)
    q = await run('du -sh /opt/myapp/shared/logs/* /opt/myapp/releases/*'); ok(/1[56]G\s+\/opt\/myapp\/shared\/logs\/app\.log/.test(q) && /20[01]M\s+\/opt\/myapp\/releases\/v1/.test(q), 'chaos 3.1: du finds the giant log and the old releases', () => q)
    await run('sudo bash -c "echo \'/opt/myapp/shared/logs/*.log {\\n weekly\\n rotate 4\\n compress\\n missingok\\n notifempty\\n copytruncate\\n}\' > /etc/logrotate.d/shop"')
    await x.run(X, 'sudo nano /etc/logrotate.d/shop'); x.saveEditor(X, '/opt/myapp/shared/logs/*.log {\n    daily\n    maxsize 100M\n    rotate 4\n    compress\n    missingok\n    notifempty\n    copytruncate\n}\n'); x.closeEditor(X)
    await run('sudo logrotate -f /etc/logrotate.d/shop'); q = await run('df -h /'); const pct = Number(/(\d+)%/.exec(q)?.[1]); ok(pct < 70, 'chaos 3.1: logrotate -f brings the disk under 70%', () => q)
    q = await run('rsync -av /tmp/upload/app.jar /opt/myapp/releases/v9/app.jar'); ok(!/No space/.test(q), 'chaos 3.1: the upload works again', () => q)
  }
  {
    const x = inj('demolishedTrack'); const X = x.openRescue()!
    const run = async (l: string) => { await x.run(X, l); const ls = x.tab(X)!.lines; const i = [...ls].reverse().findIndex((q) => q.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((q) => q.s).join('\n')) }
    let q = await run('systemctl status springboot --no-pager | head -8'); ok(/activating|failed|exited/.test(q), 'chaos 3.2: the service is unhealthy', () => q)
    q = await run('ls -l /opt/myapp/current; ls /opt/myapp/releases/'); ok(/current -> releases\/v1/.test(q) && /^v2$/m.test(q), 'chaos 3.2: dangling link, v2 still there', () => q)
    q = await run('ln -sfn /opt/myapp/releases/v2 /opt/myapp/current && sudo systemctl restart springboot; sleep 10; curl -s http://localhost/api/health'); ok(/UP/.test(q), 'chaos 3.2: re-pointing current fixes it', () => q)
  }
  {
    const x = inj('droppedOrders'); const X = x.openRescue()!
    const run = async (l: string) => { await x.run(X, l); const ls = x.tab(X)!.lines; const i = [...ls].reverse().findIndex((q) => q.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((q) => q.s).join('\n')) }
    let q = await run('psql -U shopuser -h localhost -d shopdb -c "SELECT COUNT(*) FROM orders;"'); ok(/relation "orders" does not exist/.test(q), 'chaos 3.3: the table is gone', () => q)
    q = await run('ls -lt /opt/myapp/shared/backups/ | head -3'); ok(/shopdb-20261123/.test(q), 'chaos 3.3: last night\'s backup is there', () => q)
    q = await run('sudo -u postgres psql -c "CREATE DATABASE scratch OWNER shopuser;"; gunzip -c /opt/myapp/shared/backups/shopdb-20261123-020001.sql.gz | psql -U shopuser -h localhost -d scratch'); ok(/COPY 3/.test(q), 'chaos 3.3: restore into a scratch database first', () => q)
    q = await run('gunzip -c /opt/myapp/shared/backups/shopdb-20261123-020001.sql.gz | psql -U shopuser -h localhost -d shopdb'); ok(/CREATE TABLE/.test(q) && /COPY 3/.test(q), 'chaos 3.3: restore into production', () => q)
  }
}

// =====================================================================================================================
// STAGE 3 WALKTHROUGH (Phase 3d): every lab and chaos step from data/stage3.ts, through the real Simulator and Tracker.
// =====================================================================================================================
{
  const sim3 = new Simulator(PLAYGROUND_STAGE3, { stage: 3, key: 'devops:v1:sim:stage-3', init: enterStage3 })
  const tr3 = new Tracker(STAGE_3, sim3)
  const text3 = (id: number, n = 14) => stripAnsi(sim3.tab(id)!.lines.slice(-n).map((l) => (l.t === 'cmd' ? `${l.prompt}${l.s}` : l.s)).join('\n'))
  const where3 = () => { const c = tr3.current(); return c ? `   at ${c.ref.id} step ${c.index + 1}/${c.total}: ${c.step.instruction}\n   last output:\n${text3(sim3.current.shell.id, 18)}` : '   (no active step)' }
  const S = sim3.current.shell.id
  ok(sim3.world.state.stage === 3 && !!sim3.world.fs.remote['/opt/myapp/current']?.link, 'stage 3 world starts with current -> releases/v1')

  // play one data step: type the command (or edit with the snippet), then check the tracker advanced
  async function play(tab: number, st: { command?: string; snippet?: { text: string }; instruction: string }, label: string, at = -1) {
    const before = tr3.current(); const idx = before?.index
    const skipped = at >= 0 && !!before && before.index > at   // a state rule that the world already satisfied moved the tracker on by itself
    if (st.snippet) {
      await sim3.run(tab, st.command!)
      const e = sim3.tab(tab)!.edit; ok(!!e, `[s3] ${label}: ${st.command} opens the editor`, where3)
      const r = sim3.saveEditor(tab, st.snippet.text); ok(r.ok, `[s3] ${label}: saving works`, () => r.msg); sim3.closeEditor(tab)
    } else {
      await sim3.run(tab, st.command!)
      if (sim3.tab(tab)?.hold) sim3.interrupt(tab)
    }
    if (before && !skipped) { const after = tr3.current(); ok(!after || after.ref.id !== before.ref.id || after.index > idx!, `[s3] ${label}: "${st.command}" should complete the step`, where3) }
  }

  for (const lab of STAGE_3.labs) {
    tr3.focus({ kind: 'lab', id: lab.id })
    for (let i = 0; i < lab.steps.length; i++) await play(sim3.current.shell.id, lab.steps[i], `${lab.id} step ${i + 1}`, i)
    ok(tr3.labDone(lab.id), `${lab.id} done`, where3)
  }
  // facts the labs should have created
  ok(sim3.world.state.releases.current === 'v1' && sim3.world.state.releases.versions.includes('v2'), 'state.releases follows the folders', () => JSON.stringify(sim3.world.state.releases))
  let b3 = deriveBadges(sim3.world)
  ok(b3.app === 'RUNNING' && b3.nginx === 'RUNNING' && b3.systemd === 'RUNNING', 'all-green topology after the labs', () => JSON.stringify(b3))
  // gate checks (on the server)
  await sim3.run(sim3.current.shell.id, 'ls -l /opt/myapp/current'); ok(tr3.p.gate['gate-current-link'] === true, 'gate: current link shown', () => text3(sim3.current.shell.id, 4))
  await sim3.run(sim3.current.shell.id, 'curl http://localhost/api/health'); ok(tr3.p.gate['gate-health'] === true, 'gate: health UP through the front desk', () => text3(sim3.current.shell.id, 4))

  // chaos labs: inject, play the trail and the fix
  for (const inc of STAGE_3.chaosLabs) {
    tr3.inject(inc.id)
    const tab = sim3.current.shell.id
    if (!sim3.tab(tab)!.shell.ssh) await sim3.run(tab, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
    b3 = deriveBadges(sim3.world)
    if (inc.id === 'chaos-3-2') ok(b3.app !== 'RUNNING', 'chaos 3.2: the app badge is not green', () => JSON.stringify(b3))
    if (inc.id === 'chaos-3-2') ok(sim3.world.state.releases.brokenSymlink === true, 'chaos 3.2: state.releases flags the broken link', () => JSON.stringify(sim3.world.state.releases))
    const steps = [...inc.diagnosticTrail, ...inc.exactFix]
    for (let i = 0; i < steps.length; i++) await play(sim3.current.shell.id, steps[i], `${inc.id} step ${i + 1}`, i)
    ok(tr3.chaosDone(inc.id), `${inc.id} done`, where3)
  }
  ok(sim3.world.state.disks.rootUsedPct < 70, 'after chaos 3.1 the disk is under 70%')

  // quiz and completion
  ok(!tr3.isComplete(), 'stage 3 incomplete before the quiz')
  ok(!tr3.submitQuiz([0, 0, 0, 0, 0]).passed, 'stage 3 wrong answers fail')
  ok(tr3.submitQuiz(STAGE_3.unlockGate.quiz.questions.map((q) => q.answerIndex)).passed, 'stage 3 right answers pass')
  ok(tr3.isComplete() && tr3.p.stageComplete, 'stage 3 complete', () => JSON.stringify(tr3.gateItems().filter((i) => !i.done)))
}

// =====================================================================================================================
// STAGE 4 ENGINE (Phase 4a): docker build / run / volumes / networks / exec, and the three chaos mechanics. No Stage 4 content yet.
// =====================================================================================================================
{
  const DOCKERFILE = ['# ---- Stage 1: the build kitchen', 'FROM maven:3.9-eclipse-temurin-17 AS builder', 'WORKDIR /build', 'COPY pom.xml .', 'RUN mvn dependency:go-offline', 'COPY src ./src', 'RUN mvn clean package -DskipTests', '',
    '# ---- Stage 2: the shipping container', 'FROM eclipse-temurin:17-jre-alpine', 'WORKDIR /app', 'RUN addgroup -S app && adduser -S app -G app', 'COPY --from=builder /build/target/*.jar app.jar', 'USER app', 'EXPOSE 8080',
    'ENTRYPOINT ["java","-XX:+UseG1GC","-Xms256m","-Xmx768m","-jar","app.jar"]', ''].join('\n')
  const s4 = new Simulator(PLAYGROUND_STAGE3, { stage: 3, key: 'devops:v1:sim:stage-4-engine', init: enterStage3 })
  const w4 = s4.world
  const LAPTOP4 = s4.current.shell.id
  const put4 = (path: string, content: string) => { w4.fs.remote[path] = { type: 'file', mode: '644', owner: 'ubuntu', size: content.length, content, mtime: w4.clock } }
  const dir4 = (path: string) => { w4.fs.remote[path] = { type: 'dir', mode: '755', owner: 'ubuntu', size: 4096, mtime: w4.clock } }
  dir4('/home/ubuntu/shop-app'); dir4('/home/ubuntu/shop-app/src'); put4('/home/ubuntu/shop-app/pom.xml', '<project>shop</project>\n'); put4('/home/ubuntu/shop-app/src/App.java', 'class App {}\n')
  put4('/home/ubuntu/shop-app/Dockerfile', DOCKERFILE); put4('/home/ubuntu/shop-app/.dockerignore', 'target/\n*.log\n.git/\n.idea/\n')
  await stopUnitForTest(s4)
  async function stopUnitForTest(s: Simulator) { const R0 = s.openRescue()!; await s.run(R0, 'sudo systemctl stop springboot'); await s.run(R0, 'sudo systemctl disable springboot') }
  w4.x.docker = { ...emptyDocker(), installed: true }; w4.state.stage = 4
  const R4 = s4.current.shell.id
  const T4 = s4.openRescue()!
  const o4 = async (line: string) => { await s4.run(T4, line); if (s4.tab(T4)!.hold) s4.interrupt(T4); const ls = s4.tab(T4)!.lines; const i = [...ls].reverse().findIndex((l) => l.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((l) => l.s).join('\n')) }
  void R4

  let o = ''
  await s4.run(LAPTOP4, 'docker ps'); o = stripAnsi(s4.tab(LAPTOP4)!.lines.slice(-3).map((l) => l.s).join('\n')); ok(/Cannot connect to the Docker daemon/.test(o), 'docker on the laptop: no daemon', () => o)
  o = await o4('cd /home/ubuntu/shop-app && docker build -t shop:1.0 .'); ok(/naming to docker\.io\/library\/shop:1\.0/.test(o) && /\[builder 3\/6\] COPY pom\.xml \./.test(o), 'build: multi-stage output names the image', () => o)
  o = await o4('docker images'); ok(/shop\s+1\.0\s+\w{12}.*1\d\dMB/.test(o) && /maven\s+3\.9-eclipse-temurin-17.*69\dMB/.test(o), 'images: shop is small, the builder is big', () => o)
  o = await o4('docker build -t shop:1.0 .'); ok(/CACHED \[builder 3\/6\] COPY pom\.xml/.test(o) && /CACHED \[builder 4\/6\] RUN mvn dependency:go-offline/.test(o), 'build: unchanged layers come from the cache', () => o)
  put4('/home/ubuntu/shop-app/src/App.java', 'class App { int v = 2; }\n')
  o = await o4('docker build -t shop:1.1 .'); ok(/CACHED \[builder 4\/6\]/.test(o) && !/CACHED \[builder 5\/6\]/.test(o) && !/CACHED \[builder 6\/6\]/.test(o), 'build: changing src reruns only the layers after COPY src', () => o)
  o = await o4('docker history shop:1.0'); ok(/IMAGE\s+CREATED\s+CREATED BY/.test(o) && /ENTRYPOINT/.test(o), 'history lists the layers', () => o)
  // broken Dockerfiles
  put4('/home/ubuntu/shop-app/Dockerfile.bad', 'COPY pom.xml .\n'); o = await o4('docker build -t bad -f Dockerfile.bad .'); ok(/no build stage in current context/.test(o), 'build: a Dockerfile without FROM is refused', () => o)
  put4('/home/ubuntu/shop-app/Dockerfile.bad2', 'FROM maven:3.9-eclipse-temurin-17\nCOPY nope.xml .\n'); o = await o4('docker build -t bad -f Dockerfile.bad2 .'); ok(/"\/nope\.xml": not found/.test(o), 'build: COPY of a missing file fails', () => o)
  put4('/home/ubuntu/shop-app/Dockerfile.bad3', 'FROM not-a-real-image:9\n'); o = await o4('docker build -t bad -f Dockerfile.bad3 .'); ok(/not found/.test(o), 'build: unknown base image fails', () => o)

  // Lab 4.2: network, db with a named volume, app by name
  o = await o4('docker network create shopnet'); ok(/^[0-9a-f]{64}$/m.test(o), 'network create returns an id', () => o)
  const DB = 'docker run -d --name db --network shopnet -v pgdata:/var/lib/postgresql/data -e POSTGRES_DB=shopdb -e POSTGRES_USER=shopuser -e POSTGRES_PASSWORD=ShopPass123! postgres:16-alpine'
  o = await o4(DB); ok(/Unable to find image 'postgres:16-alpine' locally/.test(o) && /[0-9a-f]{64}/.test(o), 'run: the first run pulls the image and prints the container id', () => o)
  o = await o4('docker logs db'); ok(/database system is ready to accept connections/.test(o), 'logs: db is ready', () => o)
  const APP = 'docker run -d --name shop-app --network shopnet -p 8080:8080 -e DB_URL=jdbc:postgresql://db:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0'
  o = await o4(APP); ok(/[0-9a-f]{64}/.test(o), 'run: the app container starts', () => o)
  o = await o4('docker logs shop-app'); ok(/Tomcat started on port 8080/.test(o), 'logs: Tomcat started on port 8080', () => o)
  o = await o4('curl localhost:8080/api/health'); ok(/"status":"UP"/.test(o), 'curl: the published port reaches the app', () => o)
  o = await o4('docker ps'); ok(/0\.0\.0\.0:8080->8080\/tcp/.test(o) && /shop-app/.test(o) && /\bdb\b/.test(o) && /5432\/tcp/.test(o), 'ps: both containers with their ports', () => o)
  o = await o4('sudo ss -tlnp | grep 8080'); ok(/docker-proxy/.test(o), 'ss shows docker-proxy on 8080', () => o)
  o = await o4('docker exec shop-app java -version'); ok(/17\.0\.\d+/.test(o), 'exec: java -version inside the container', () => o)
  o = await o4('docker exec db psql -U shopuser -d shopdb -c "CREATE TABLE probe(id int); INSERT INTO probe VALUES (1);"'); ok(/CREATE TABLE/.test(o) && /INSERT 0 1/.test(o), 'exec: psql inside the db container', () => o)
  o = await o4('docker rm -f db'); ok(/^db$/m.test(o), 'rm -f removes the container')
  o = await o4(DB.replace('docker run', 'docker run')); o = await o4('docker logs db'); ok(/Skipping initialization/.test(o), 'the volume keeps the database between containers', () => o)
  o = await o4('docker exec db psql -U shopuser -d shopdb -c "SELECT * FROM probe;"'); ok(/\b1\b/.test(o) && /\(1 row\)/.test(o), 'persistence proof: the row survived docker rm', () => o)
  o = await o4('docker volume ls'); ok(/local\s+pgdata/.test(o), 'volume ls shows pgdata', () => o)
  o = await o4('docker run -d --name db2 -p 8080:8080 shop:1.0'); ok(/port is already allocated/.test(o), 'run: a taken host port is refused', () => o)
  o = await o4('docker run -d --name db shop:1.0'); ok(/is already in use by container/.test(o), 'run: a taken name is refused', () => o)

  // Chaos 4.1: OOMKilled
  o = await o4('docker rm -f shop-app'); o = await o4('docker run -d --name shop-app --network shopnet -p 8080:8080 -m 512m -e DB_URL=jdbc:postgresql://db:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0')
  o = await o4('docker stats --no-stream'); ok(/MiB \/ 512MiB/.test(o), 'stats: memory against the 512 MiB limit', () => o)
  await o4('sleep 20'); o = await o4('docker ps -a'); ok(/Exited \(137\)/.test(o), 'chaos 4.1: the container is killed with exit 137', () => o)
  o = await o4("docker inspect shop-app --format '{{.State.OOMKilled}}'"); ok(o.trim() === 'true', 'chaos 4.1: OOMKilled is true', () => o)
  o = await o4("docker inspect shop-app --format '{{.HostConfig.Memory}}'"); ok(o.trim() === '536870912', 'chaos 4.1: the limit is 536870912', () => o)
  o = await o4('docker rm shop-app && docker run -d --name shop-app --network shopnet -p 8080:8080 -m 1g -e DB_URL=jdbc:postgresql://db:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0'); await o4('sleep 30'); o = await o4('docker ps'); ok(/shop-app/.test(o) && /Up/.test(o), 'chaos 4.1: with 1g the container stays up', () => o)

  // Chaos 4.2: no volume
  await o4('docker rm -f db'); await o4('docker run -d --name db --network shopnet -e POSTGRES_DB=shopdb -e POSTGRES_USER=shopuser -e POSTGRES_PASSWORD=ShopPass123! postgres:16-alpine')
  await o4('docker exec db psql -U shopuser -d shopdb -c "CREATE TABLE probe(id int); INSERT INTO probe VALUES (1);"')
  o = await o4("docker inspect db --format '{{json .Mounts}}'"); ok(o.trim() === '[]', 'chaos 4.2: no mounts', () => o)
  await o4('docker rm -f db'); await o4('docker run -d --name db --network shopnet -e POSTGRES_DB=shopdb -e POSTGRES_USER=shopuser -e POSTGRES_PASSWORD=ShopPass123! postgres:16-alpine')
  o = await o4('docker exec db psql -U shopuser -d shopdb -c "SELECT * FROM probe;"'); ok(/relation "probe" does not exist/.test(o), 'chaos 4.2: the data is gone', () => o)
  await o4('docker rm -f db'); await o4(DB.replace('--name db', '--name db')); o = await o4("docker inspect db --format '{{json .Mounts}}'"); ok(/pgdata/.test(o), 'chaos 4.2: the fixed container shows the volume', () => o)

  // Chaos 4.3: the localhost trap, and the default bridge has no names
  await o4('docker rm -f shop-app'); await o4('docker run -d --name shop-app --network shopnet -p 8080:8080 -e DB_URL=jdbc:postgresql://localhost:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0')
  o = await o4('docker ps -a'); ok(/Exited \(1\)/.test(o) && /db/.test(o), 'chaos 4.3: the app exits 1 while the db is healthy', () => o)
  o = await o4('docker logs shop-app'); ok(/Connection to localhost:5432 refused/.test(o), 'chaos 4.3: log says connection to localhost:5432 refused', () => o)
  await o4('docker rm -f shop-app'); await o4('docker run -d --name shop-app --network shopnet -p 8080:8080 -e DB_URL=jdbc:postgresql://db:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0')
  o = await o4('docker exec shop-app sh -c "nc -zv localhost 5432"'); ok(/Connection refused/.test(o), 'chaos 4.3: nc to localhost is refused', () => o)
  o = await o4('docker exec shop-app sh -c "nc -zv db 5432"'); ok(/db \(172\.18\.0\.\d+:5432\) open/.test(o), 'chaos 4.3: nc to the container name works', () => o)
  o = await o4("docker network inspect shopnet --format '{{json .Containers}}'"); ok(/shop-app/.test(o) && /"Name":"db"/.test(o), 'chaos 4.3: network inspect lists both members', () => o)
  o = await o4('curl localhost:8080/api/health'); ok(/UP/.test(o), 'chaos 4.3: the fixed app answers', () => o)
  // default bridge: no name resolution
  await o4('docker rm -f shop-app'); await o4('docker run -d --name shop-app -p 8080:8080 -e DB_URL=jdbc:postgresql://db:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0')
  o = await o4('docker logs shop-app'); ok(/UnknownHostException: db/.test(o), 'the default bridge does not resolve container names', () => o)
  o = await o4('docker rmi shop:1.0'); ok(/conflict: unable to remove repository reference/.test(o), 'rmi: an image in use is refused', () => o)
  o = await o4('docker network rm shopnet'); ok(/has active endpoints/.test(o), 'network rm: active endpoints are refused', () => o)
}

// =====================================================================================================================
// STAGE 4 WORLD (Phase 4b): the starting shop, derived facts, and the three Docker incidents with their fixes. No Stage 4 content yet.
// =====================================================================================================================
{
  const mk = (key: string, inject?: string) => { const s = new Simulator(PLAYGROUND_STAGE3, { stage: 4, key: `devops:v1:sim:stage-4w-${key}`, init: enterStage4 }); if (inject) s.inject(inject); const T = s.openRescue()!; const run = async (l: string) => { await s.run(T, l); if (s.tab(T)!.hold) s.interrupt(T); const ls = s.tab(T)!.lines; const i = [...ls].reverse().findIndex((q) => q.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((q) => q.s).join('\n')) }; return { s, run } }
  const NET = 'docker run -d --name'
  {
    const { s, run } = mk('start')
    let o = await run('ls /home/ubuntu/shop-app; systemctl is-active springboot; docker ps; docker images')
    ok(/pom\.xml/.test(o) && /src/.test(o) && /inactive/.test(o) && /CONTAINER ID/.test(o), 'stage 4 start: project present, service stopped, no containers', () => o)
    o = await run('curl -s localhost:8080/api/health; echo "rc=$?"'); ok(!/UP/.test(o), 'stage 4 start: port 8080 is free', () => o)
    let d = s.world.state as unknown as { stage: number }; ok(d.stage === 4, 'stage 4 start: world stage is 4')
    const x = s.world.x.d
    ok(x.dockerfile === 'missing' && x.imageShop === false && x.appContainer === 'missing', 'derived facts at the start', () => JSON.stringify({ a: x.dockerfile, b: x.imageShop, c: x.appContainer }))
    s.world.fs.remote['/home/ubuntu/shop-app/Dockerfile'] = { type: 'file', mode: '644', owner: 'ubuntu', size: DOCKERFILE_SHOP.length, content: DOCKERFILE_SHOP, mtime: s.world.clock }
    s.world.fs.remote['/home/ubuntu/shop-app/.dockerignore'] = { type: 'file', mode: '644', owner: 'ubuntu', size: 10, content: DOCKERIGNORE, mtime: s.world.clock }
    await run('cd /home/ubuntu/shop-app && docker build -t shop:1.0 .')
    const y = s.world.x.d
    ok(y.dockerfile === 'ok' && y.dockerignore === 'ok' && y.imageShop === true && y.imageSmall === true, 'derived facts after Lab 4.1', () => JSON.stringify({ a: y.dockerfile, b: y.dockerignore, c: y.imageShop, d: y.imageSmall }))
  }
  {
    const { s, run } = mk('oom', 'oomKilled()')
    let o = await run('docker ps -a'); ok(/Exited \(137\)/.test(o) && /shop-app/.test(o), 'chaos 4.1: starts with the app already killed (137)', () => o)
    ok(s.world.x.d.appOom === true && s.world.x.d.appMemLimit === 536870912, 'chaos 4.1: derived facts oom + limit')
    o = await run("docker inspect shop-app --format '{{.State.OOMKilled}}'"); ok(o.trim() === 'true', 'chaos 4.1: OOMKilled true', () => o)
    o = await run('docker rm shop-app && docker run -d --name shop-app --network shopnet -p 8080:8080 -m 1g -e DB_URL=jdbc:postgresql://db:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0 && sleep 30; docker ps')
    ok(/Up/.test(o) && /shop-app/.test(o), 'chaos 4.1: the fix keeps it up', () => o)
    o = await run('curl localhost:8080/api/health'); ok(/UP/.test(o), 'chaos 4.1: and it answers', () => o)
  }
  {
    const { s, run } = mk('lost', 'lostCrates()')
    let o = await run('docker exec db psql -U shopuser -d shopdb -c "SELECT * FROM probe;"'); ok(/relation "probe" does not exist/.test(o), 'chaos 4.2: the table is gone', () => o)
    o = await run("docker inspect db --format '{{json .Mounts}}'"); ok(o.trim() === '[]', 'chaos 4.2: no mounts', () => o)
    ok(s.world.x.d.dbHasVolume === false, 'chaos 4.2: derived dbHasVolume false')
    o = await run(`docker rm -f db && ${NET} db --network shopnet -v pgdata:/var/lib/postgresql/data -e POSTGRES_DB=shopdb -e POSTGRES_USER=shopuser -e POSTGRES_PASSWORD=ShopPass123! postgres:16-alpine`)
    await run('docker exec db psql -U shopuser -d shopdb -c "CREATE TABLE probe(id int); INSERT INTO probe VALUES (1);"')
    o = await run(`docker rm -f db && ${NET} db --network shopnet -v pgdata:/var/lib/postgresql/data -e POSTGRES_DB=shopdb -e POSTGRES_USER=shopuser -e POSTGRES_PASSWORD=ShopPass123! postgres:16-alpine && docker exec db psql -U shopuser -d shopdb -c "SELECT * FROM probe;"`)
    ok(/\(1 row\)/.test(o), 'chaos 4.2: with the volume the data survives a recreate', () => o)
    ok(s.world.x.d.dbHasVolume === true, 'chaos 4.2: derived dbHasVolume true')
  }
  {
    const { s, run } = mk('trap', 'localhostTrap()')
    let o = await run('docker ps -a'); ok(/Exited \(1\)/.test(o) && /\bdb\b/.test(o) && /Up/.test(o), 'chaos 4.3: app exited 1, db up', () => o)
    ok(s.world.x.d.appDbHost === 'localhost' && s.world.x.d.appContainer === 'exited', 'chaos 4.3: derived app db host is localhost')
    o = await run('docker logs shop-app'); ok(/Connection to localhost:5432 refused/.test(o), 'chaos 4.3: the log names localhost', () => o)
    o = await run('docker rm -f shop-app && docker run -d --name shop-app --network shopnet -p 8080:8080 -e DB_URL=jdbc:postgresql://db:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0 && curl localhost:8080/api/health')
    ok(/UP/.test(o) && s.world.x.d.appDbHost === 'db', 'chaos 4.3: pointing DB_URL at the container name fixes it', () => o)
  }
}

// =====================================================================================================================
// STAGE 4 WALKTHROUGH (Phase 4c): every lab and chaos step from data/stage4.ts, through the real Simulator and Tracker.
// =====================================================================================================================
{
  const sim4 = new Simulator(PLAYGROUND_STAGE4, { stage: 4, key: 'devops:v1:sim:stage-4', init: enterStage4 })
  const tr4 = new Tracker(STAGE_4, sim4)
  const text4 = (id: number, n = 14) => stripAnsi(sim4.tab(id)!.lines.slice(-n).map((l) => (l.t === 'cmd' ? `${l.prompt}${l.s}` : l.s)).join('\n'))
  const where4 = () => { const c = tr4.current(); return c ? `   at ${c.ref.id} step ${c.index + 1}/${c.total}: ${c.step.instruction}\n   last output:\n${text4(sim4.current.shell.id, 18)}` : '   (no active step)' }
  ok(sim4.world.state.stage === 4 && !!sim4.world.x.docker?.installed, 'stage 4 world starts with docker installed')

  async function play4(tab: number, st: { command?: string; snippet?: { text: string }; instruction: string }, label: string, at = -1) {
    const before = tr4.current(); const idx = before?.index
    const skipped = at >= 0 && !!before && before.index > at
    if (st.snippet) {
      await sim4.run(tab, st.command!)
      ok(!!sim4.tab(tab)!.edit, `[s4] ${label}: ${st.command} opens the editor`, where4)
      const r = sim4.saveEditor(tab, st.snippet.text); ok(r.ok, `[s4] ${label}: saving works`, () => r.msg); sim4.closeEditor(tab)
    } else {
      await sim4.run(tab, st.command!)
      if (sim4.tab(tab)?.hold) sim4.interrupt(tab)
    }
    if (before && !skipped) { const after = tr4.current(); ok(!after || after.ref.id !== before.ref.id || after.index > idx!, `[s4] ${label}: "${st.command}" should complete the step`, where4) }
  }

  for (const lab of STAGE_4.labs) {
    tr4.focus({ kind: 'lab', id: lab.id })
    for (let i = 0; i < lab.steps.length; i++) await play4(sim4.current.shell.id, lab.steps[i], `${lab.id} step ${i + 1}`, i)
    ok(tr4.labDone(lab.id), `${lab.id} done`, where4)
  }
  let bd = deriveBadges(sim4.world)
  ok(bd.app === 'RUNNING' && bd.db === 'RUNNING' && bd.customer === 'RUNNING', 'all-green topology after the labs', () => JSON.stringify(bd))

  for (const inc of STAGE_4.chaosLabs) {
    tr4.inject(inc.id)
    const tab = sim4.current.shell.id
    if (!sim4.tab(tab)!.shell.ssh) await sim4.run(tab, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
    bd = deriveBadges(sim4.world)
    if (inc.id === 'chaos-4-1') ok(bd.app === 'CRASHED', 'chaos 4.1: the app badge is CRASHED', () => JSON.stringify(bd))
    if (inc.id === 'chaos-4-3') ok(bd.app === 'DB_CONN_REFUSED' && bd.db === 'RUNNING', 'chaos 4.3: app DB_CONN_REFUSED while the db is RUNNING', () => JSON.stringify(bd))
    const steps = [...inc.diagnosticTrail, ...inc.exactFix]
    for (let i = 0; i < steps.length; i++) await play4(sim4.current.shell.id, steps[i], `${inc.id} step ${i + 1}`, i)
    ok(tr4.chaosDone(inc.id), `${inc.id} done`, where4)
  }
  // gate checks (after the last incident the shop and the db run as containers again)
  await sim4.run(sim4.current.shell.id, 'docker ps'); ok(tr4.p.gate['gate-containers'] === true, 'gate: both containers running', () => text4(sim4.current.shell.id, 5))
  await sim4.run(sim4.current.shell.id, 'curl localhost:8080/api/health'); ok(tr4.p.gate['gate-health'] === true, 'gate: health UP', () => text4(sim4.current.shell.id, 4))
  ok(!tr4.isComplete(), 'stage 4 incomplete before the quiz')
  ok(!tr4.submitQuiz([0, 0, 0, 0, 0]).passed, 'stage 4 wrong answers fail')
  ok(tr4.submitQuiz(STAGE_4.unlockGate.quiz.questions.map((q) => q.answerIndex)).passed, 'stage 4 right answers pass')
  ok(tr4.isComplete() && tr4.p.stageComplete, 'stage 4 complete', () => JSON.stringify(tr4.gateItems().filter((i) => !i.done)))
}

// =====================================================================================================================
// STAGE 5 ENGINE (Phase 5a): docker compose config / up / ps / logs / exec / down, health-gated start-up, and the three failure mechanics.
// =====================================================================================================================
{
  const s5 = new Simulator(PLAYGROUND_STAGE4, { stage: 5, key: 'devops:v1:sim:stage-5-engine', init: enterStage4 })
  const w5 = s5.world
  const put5 = (path: string, content: string, mode = '644') => { w5.fs.remote[path] = { type: 'file', mode, owner: 'ubuntu', size: content.length, content, mtime: w5.clock } }
  const D = '/home/ubuntu/shop-app'
  w5.fs.remote[`${D}/nginx`] = { type: 'dir', mode: '755', owner: 'ubuntu', size: 4096, mtime: w5.clock }
  w5.fs.remote[`${D}/nginx/conf.d`] = { type: 'dir', mode: '755', owner: 'ubuntu', size: 4096, mtime: w5.clock }
  put5(`${D}/nginx/conf.d/default.conf`, NGINX_CONF); put5(`${D}/Dockerfile`, DOCKERFILE_SHOP); put5(`${D}/.dockerignore`, DOCKERIGNORE); put5(`${D}/docker-compose.yml`, COMPOSE_SHOP)
  w5.state.stage = 5
  const T5 = s5.openRescue()!
  const o5 = async (line: string) => { await s5.run(T5, line); if (s5.tab(T5)!.hold) s5.interrupt(T5); const ls = s5.tab(T5)!.lines; const i = [...ls].reverse().findIndex((l) => l.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((l) => l.s).join('\n')) }
  await o5('sudo systemctl stop nginx'); await o5('sudo systemctl disable nginx'); await o5(`cd ${D}`)

  // 5.1.2 config: unresolved variables warn and become blank; with .env they resolve
  let o = await o5('docker compose config')
  ok(/The "DB_PASSWORD" variable is not set\. Defaulting to a blank string\./.test(o), 'config without .env warns about the unset variable', () => o)
  o = await o5('echo "DB_PASSWORD=ShopPass123!" > .env && chmod 600 .env && docker compose config')
  ok(/DB_PASSWORD: ShopPass123!/.test(o) && /POSTGRES_PASSWORD: ShopPass123!/.test(o) && /condition: service_healthy/.test(o) && /name: shop/.test(o), 'config renders the resolved score', () => o)
  ok(/published: "80"/.test(o) && /name: shop_backend/.test(o) && /name: shop_pgdata/.test(o), 'config shows long-form ports and project-prefixed network and volume names', () => o)
  o = await o5('docker compose config --services'); ok(/^app$/m.test(o) && /^db$/m.test(o) && /^nginx$/m.test(o) && /^redis$/m.test(o), 'config --services lists the four services', () => o)

  // 5.1.3 up -d --build: the db is Healthy BEFORE the app is Started
  o = await o5('docker compose up -d --build')
  const iH = o.indexOf('Container shop-db-1  Healthy'), iS = o.indexOf('Container shop-app-1  Started')
  ok(iH > 0 && iS > iH, 'up: Container shop-db-1 Healthy appears before shop-app-1 Started', () => o)
  ok(/Network shop_backend  Created/.test(o) && /Volume "shop_pgdata"  Created/.test(o) && /Container shop-redis-1  Started/.test(o) && /Container shop-nginx-1  Started/.test(o), 'up: networks, volume and all four containers', () => o)
  ok(/\[\+\] Building/.test(o), 'up --build builds the app image', () => o)
  o = await o5('docker compose ps'); ok(/shop-db-1.*\(healthy\)/.test(o) && /shop-app-1.*Up/.test(o) && /shop-nginx-1.*0\.0\.0\.0:80->80\/tcp/.test(o) && /shop-redis-1/.test(o), 'ps: four services, db healthy', () => o)
  o = await o5('curl localhost/api/health'); ok(/"status":"UP"/.test(o), 'curl through the nginx container reaches the app', () => o)
  o = await o5('docker compose logs app'); ok(/shop-app-1\s+\| .*Tomcat started on port 8080/.test(o), 'logs app: prefixed lines', () => o)
  o = await o5('docker compose logs -f app'); ok(/Tomcat started/.test(o), 'logs -f app prints and follows')
  o = await o5('docker compose exec db psql -U shopuser -d shopdb -c "SELECT 1;"'); ok(/\b1\b/.test(o), 'exec db psql SELECT 1', () => o)
  await o5('docker compose exec db psql -U shopuser -d shopdb -c "CREATE TABLE probe(id int); INSERT INTO probe VALUES (1);"')
  o = await o5('docker compose down && docker compose up -d'); ok(/Container shop-nginx-1  Removed/.test(o) && /Network shop_frontend  Removed/.test(o) && /Container shop-db-1  Healthy/.test(o), 'down then up -d', () => o)
  o = await o5('docker compose exec db psql -U shopuser -d shopdb -c "SELECT * FROM probe;"'); ok(/\(1 row\)/.test(o), 'the named volume keeps the data across down / up', () => o)
  o = await o5('curl localhost/api/health'); ok(/UP/.test(o), 'everything returns after down / up', () => o)
  o = await o5('docker volume ls'); ok(/shop_pgdata/.test(o), 'the volume is named after the project', () => o)

  // errors
  put5(`${D}/bad.yml`, 'services:\n  app:\n    image: x\n   bad: indentation\n'); o = await o5('docker compose -f bad.yml config'); ok(/yaml: line \d+:/.test(o), 'a YAML error names the line', () => o)
  put5(`${D}/bad2.yml`, 'services:\n  app:\n    environment:\n      A: b\n'); o = await o5('docker compose -f bad2.yml config'); ok(/neither an image nor a build context/.test(o), 'a service without image or build is refused', () => o)
  put5(`${D}/bad3.yml`, 'services:\n  app:\n    image: x\n    depends_on: [nope]\n'); o = await o5('docker compose -f bad3.yml config'); ok(/depends on undefined service "nope"/.test(o), 'depends_on an unknown service is refused', () => o)
  put5(`${D}/bad4.yml`, 'services:\n  app:\n    image: x\n    environment:\n      A: ${MUST:?set MUST}\n'); o = await o5('docker compose -f bad4.yml config'); ok(/required variable MUST is missing a value: set MUST/.test(o), 'a ${VAR:?msg} placeholder is required', () => o)
  o = await o5('docker compose -f missing.yml ps'); ok(/no such file or directory/.test(o), 'a missing compose file is reported', () => o)
  await o5('docker compose down')
  o = await o5('cd /tmp && docker compose ps'); ok(/no configuration file provided: not found/.test(o), 'no compose file in this folder', () => o); await o5(`cd ${D}`)

  // Chaos 5.1: boot race, no healthcheck
  const reset = async (compose: string) => { await o5('docker compose down -v'); put5(`${D}/docker-compose.yml`, compose); await o5('echo "DB_PASSWORD=ShopPass123!" > .env') }
  await reset(COMPOSE_BOOT_RACE)
  o = await o5('docker compose up -d'); ok(/Container shop-app-1  Started/.test(o) && !/Healthy/.test(o), 'chaos 5.1: without a healthcheck the app starts straight after the db', () => o)
  o = await o5('docker compose ps'); ok(/shop-app-1.*Restarting/.test(o), 'chaos 5.1: the app is Restarting', () => o)
  o = await o5('docker compose logs app | head -30'); ok(/Connection to db:5432 refused/.test(o), 'chaos 5.1: logs say Connection to db:5432 refused', () => o)
  await o5('sleep 20'); o = await o5('docker compose ps'); ok(/shop-app-1.*Up/.test(o), 'chaos 5.1: the restart policy gets there eventually, by luck', () => o)
  await reset(COMPOSE_SHOP)
  for (let k = 1; k <= 3; k++) { o = await o5('docker compose up -d'); const a = o.indexOf('Container shop-db-1  Healthy'), b = o.indexOf('Container shop-app-1  Started'); ok(a > 0 && b > a, `chaos 5.1 fixed: fresh volume, ordering deterministic (run ${k}/3)`, () => o); await o5('docker compose down -v') }

  // Chaos 5.2: the app cannot see the backstage network
  await reset(COMPOSE_WRONG_NET); await o5('docker compose up -d')
  o = await o5('docker compose ps'); ok(/shop-db-1.*\(healthy\)/.test(o) && /shop-app-1.*Up/.test(o), 'chaos 5.2: everything looks fine in ps', () => o)
  o = await o5('curl localhost/api/health'); ok(/DOWN/.test(o), 'chaos 5.2: but the health page says DOWN', () => o)
  o = await o5('docker compose logs app'); ok(/UnknownHostException: db/.test(o), 'chaos 5.2: UnknownHostException: db', () => o)
  o = await o5('docker compose exec app getent hosts db; echo "rc=$?"'); ok(/rc=2/.test(o), 'chaos 5.2: getent hosts db is empty', () => o)
  o = await o5("docker network inspect shop_backend --format '{{json .Containers}}'"); ok(/shop-db-1/.test(o) && !/shop-app-1/.test(o), 'chaos 5.2: only the db is on shop_backend', () => o)
  put5(`${D}/docker-compose.yml`, COMPOSE_SHOP); await o5('docker compose up -d --force-recreate app')
  o = await o5('docker compose exec app getent hosts db'); ok(/172\.18\.0\.\d+\s+db/.test(o), 'chaos 5.2 fixed: db resolves', () => o)
  o = await o5('curl localhost/api/health'); ok(/UP/.test(o), 'chaos 5.2 fixed: health UP', () => o)

  // Chaos 5.3: $${DB_PASSWORD}
  await reset(COMPOSE_LITERAL_PW); await o5('docker compose up -d')
  o = await o5('docker compose config | grep -i password'); ok(/DB_PASSWORD: \$\{DB_PASSWORD\}/.test(o) && /POSTGRES_PASSWORD: ShopPass123!/.test(o), 'chaos 5.3: config shows one resolved, one literal password', () => o)
  o = await o5('docker compose logs db'); ok(/FATAL:\s+password authentication failed for user "shopuser"/.test(o), 'chaos 5.3: the db log shows the failed login', () => o)
  o = await o5('docker compose exec app env | grep DB_PASSWORD'); void o
  put5(`${D}/docker-compose.yml`, COMPOSE_SHOP); await o5('docker compose up -d --force-recreate db app'); await o5('sleep 10')
  o = await o5('curl localhost/api/health'); ok(/UP/.test(o), 'chaos 5.3 fixed: login succeeds, health UP', () => o)
  // missing .env: blank password, the db refuses to initialise
  await reset(COMPOSE_SHOP); await o5('rm .env'); o = await o5('docker compose up -d')
  ok(/variable is not set/.test(o), 'a missing .env warns on up', () => o)
  o = await o5('docker compose logs db'); ok(/superuser password is not specified/.test(o), 'a blank POSTGRES_PASSWORD stops the db from initialising', () => o)
  o = await o5('docker compose up -d'); void o
  // port taken by a host service
  await reset(COMPOSE_SHOP); await o5('sudo systemctl start nginx'); o = await o5('docker compose up -d'); ok(/port is already allocated/.test(o), 'a host nginx on :80 blocks the nginx container', () => o)
}

// =====================================================================================================================
// STAGE 5 WORLD (Phase 5b): the starting shop, derived facts, and the three compose incidents with their fixes. No Stage 5 content yet.
// =====================================================================================================================
{
  const mk5 = async (key: string, inject?: string) => { const s = new Simulator(PLAYGROUND_STAGE4, { stage: 5, key: `devops:v1:sim:stage-5w-${key}`, init: enterStage5 }); if (inject) s.inject(inject); const T = s.openRescue()!; const run = async (l: string) => { await s.run(T, l); if (s.tab(T)!.hold) s.interrupt(T); const ls = s.tab(T)!.lines; const i = [...ls].reverse().findIndex((q) => q.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((q) => q.s).join('\n')) }; await s.run(T, 'cd /home/ubuntu/shop-app'); return { s, run } }
  const D5 = '/home/ubuntu/shop-app'
  {
    const { s, run } = await mk5('start')
    let o = await run(`ls ${D5}; ls ${D5}/nginx/conf.d; docker ps; systemctl is-active nginx`)
    ok(/Dockerfile/.test(o) && /default\.conf/.test(o) && /CONTAINER ID/.test(o) && /inactive/.test(o), 'stage 5 start: Dockerfile and nginx config present, no containers, host nginx stopped', () => o)
    o = await run(`cd ${D5} && docker compose ps`); ok(/no configuration file provided: not found/.test(o), 'stage 5 start: no compose file yet', () => o)
    o = await run('curl localhost/api/health'); ok(!/UP/.test(o), 'stage 5 start: port 80 is free', () => o)
    ok(s.world.state.stage === 5 && s.world.x.d.composeFile === 'missing' && s.world.x.d.envFile === 'missing' && s.world.x.d.svc_app === 'missing', 'stage 5 start: derived facts', () => JSON.stringify([s.world.x.d.composeFile, s.world.x.d.envFile, s.world.x.d.svc_app]))
    s.world.fs.remote[`${D5}/docker-compose.yml`] = { type: 'file', mode: '644', owner: 'ubuntu', size: 10, content: COMPOSE_SHOP, mtime: s.world.clock }
    s.world.fs.remote[`${D5}/.env`] = { type: 'file', mode: '644', owner: 'ubuntu', size: 10, content: ENV_FILE_5, mtime: s.world.clock }
    await run('true'); let x = s.world.x.d
    ok(x.composeFile === 'ok' && x.composeHealthGate === true && x.composeBackend === true && x.composeLiteralPw === false && x.envFile === 'ok' && x.envPrivate === false, 'derived facts for a good compose file and an open .env', () => JSON.stringify(x))
    await run('chmod 600 .env'); await run(`cd ${D5} && docker compose up -d`); x = s.world.x.d
    ok(x.envPrivate === true && x.svcAllUp === true && x.svcDbHealth === 'healthy' && x.svcAppOnBackend === true, 'derived facts after docker compose up -d', () => JSON.stringify(x))
    ok(deriveBadges(s.world).app === 'RUNNING' && deriveBadges(s.world).db === 'RUNNING' && deriveBadges(s.world).customer === 'RUNNING', 'badges follow the compose containers', () => JSON.stringify(deriveBadges(s.world)))
    o = await run('curl localhost/api/health'); ok(/UP/.test(o), 'the stack answers through the nginx container', () => o)
  }
  {
    const { s, run } = await mk5('race', 'bootRace()')
    let o = await run('docker compose ps'); ok(/shop-app-1.*Restarting/.test(o) && /shop-db-1/.test(o), 'chaos 5.1: app Restarting beside the db', () => o)
    ok(s.world.x.d.composeHealthGate === false && deriveBadges(s.world).app === 'CrashLoopBackOff', 'chaos 5.1: derived health gate false, badge CrashLoopBackOff', () => JSON.stringify([s.world.x.d.composeHealthGate, deriveBadges(s.world).app]))
    o = await run('docker compose logs app | head -20'); ok(/Connection to db:5432 refused/.test(o), 'chaos 5.1: logs show the refused connection', () => o)
    s.world.fs.remote[`${D5}/docker-compose.yml`].content = COMPOSE_SHOP
    await run('true'); ok(s.world.x.d.composeHealthGate === true, 'chaos 5.1: the fixed file has a health gate')
    o = await run(`cd ${D5} && docker compose down -v && docker compose up -d`); ok(/Container shop-db-1  Healthy/.test(o) && /Container shop-app-1  Started/.test(o), 'chaos 5.1: down -v and up -d with the gate', () => o)
    o = await run('docker compose ps; curl localhost/api/health'); ok(/\(healthy\)/.test(o) && /UP/.test(o), 'chaos 5.1: healthy and answering', () => o)
  }
  {
    const { s, run } = await mk5('net', 'brokenAlias()')
    let o = await run('docker compose ps'); ok(/shop-app-1.*Up/.test(o) && /shop-db-1.*Up/.test(o), 'chaos 5.2: everything shows Up', () => o)
    o = await run('curl localhost/api/health'); ok(/DOWN/.test(o), 'chaos 5.2: but health says DOWN', () => o)
    ok(s.world.x.d.composeBackend === false && s.world.x.d.svcAppOnBackend === false, 'chaos 5.2: derived facts say the app is not on backend', () => JSON.stringify([s.world.x.d.composeBackend, s.world.x.d.svcAppOnBackend]))
    s.world.fs.remote[`${D5}/docker-compose.yml`].content = COMPOSE_SHOP; await run('true')
    ok(s.world.x.d.composeBackend === true && s.world.x.d.svcAppOnBackend === false, 'chaos 5.2: fixing the file alone does not fix the running container')
    await run(`cd ${D5} && docker compose up -d --force-recreate app`); ok(s.world.x.d.svcAppOnBackend === true, 'chaos 5.2: recreating the app puts it on backend')
    o = await run('curl localhost/api/health'); ok(/UP/.test(o), 'chaos 5.2: health UP', () => o)
  }
  {
    const { s, run } = await mk5('pw', 'placeholder()')
    let o = await run('docker compose logs db | grep FATAL'); ok(/password authentication failed for user "shopuser"/.test(o), 'chaos 5.3: the db log shows the failed login', () => o)
    ok(s.world.x.d.composeLiteralPw === true, 'chaos 5.3: derived literal password flag')
    o = await run('docker compose config | grep -i password'); ok(/DB_PASSWORD: \$\{DB_PASSWORD\}/.test(o) && /POSTGRES_PASSWORD: ShopPass123!/.test(o), 'chaos 5.3: config shows the literal placeholder', () => o)
    s.world.fs.remote[`${D5}/docker-compose.yml`].content = COMPOSE_SHOP; await run('true'); ok(s.world.x.d.composeLiteralPw === false, 'chaos 5.3: the fixed file has no $$')
    await run(`cd ${D5} && docker compose up -d --force-recreate app`); await run('sleep 10')
    o = await run('curl localhost/api/health'); ok(/UP/.test(o), 'chaos 5.3: recreating only the app is enough', () => o)
  }
}

// =====================================================================================================================
// STAGE 5 WALKTHROUGH (Phase 5c): every lab and chaos step from data/stage5.ts, through the real Simulator and Tracker.
// =====================================================================================================================
{
  const sim5 = new Simulator(PLAYGROUND_STAGE5, { stage: 5, key: 'devops:v1:sim:stage-5', init: enterStage5 })
  const tr5 = new Tracker(STAGE_5, sim5)
  const text5 = (id: number, n = 14) => stripAnsi(sim5.tab(id)!.lines.slice(-n).map((l) => (l.t === 'cmd' ? `${l.prompt}${l.s}` : l.s)).join('\n'))
  const where5 = () => { const c = tr5.current(); return c ? `   at ${c.ref.id} step ${c.index + 1}/${c.total}: ${c.step.instruction}\n   last output:\n${text5(sim5.current.shell.id, 18)}` : '   (no active step)' }
  ok(sim5.world.state.stage === 5 && !!sim5.world.x.docker?.installed, 'stage 5 world starts with docker installed')

  async function play5(tab: number, st: { command?: string; snippet?: { text: string }; instruction: string }, label: string, at = -1) {
    const before = tr5.current(); const idx = before?.index
    const skipped = at >= 0 && !!before && before.index > at
    if (st.snippet) {
      await sim5.run(tab, st.command!)
      ok(!!sim5.tab(tab)!.edit, `[s5] ${label}: ${st.command} opens the editor`, where5)
      const r = sim5.saveEditor(tab, st.snippet.text); ok(r.ok, `[s5] ${label}: saving works`, () => r.msg); sim5.closeEditor(tab)
    } else {
      await sim5.run(tab, st.command!)
      if (sim5.tab(tab)?.hold) sim5.interrupt(tab)
    }
    if (before && !skipped) { const after = tr5.current(); ok(!after || after.ref.id !== before.ref.id || after.index > idx!, `[s5] ${label}: "${st.command}" should complete the step`, where5) }
  }

  for (const lab of STAGE_5.labs) {
    tr5.focus({ kind: 'lab', id: lab.id })
    for (let i = 0; i < lab.steps.length; i++) await play5(sim5.current.shell.id, lab.steps[i], `${lab.id} step ${i + 1}`, i)
    ok(tr5.labDone(lab.id), `${lab.id} done`, where5)
  }
  let bd5 = deriveBadges(sim5.world)
  ok(bd5.app === 'RUNNING' && bd5.db === 'RUNNING' && bd5.nginx === 'RUNNING' && bd5.redis === 'RUNNING' && bd5.customer === 'RUNNING', 'all-green topology after the lab', () => JSON.stringify(bd5))
  ok(dockerEdgeState(sim5.world, 'customer', 'nginx') === 'live' && dockerEdgeState(sim5.world, 'nginx', 'app') === 'live' && dockerEdgeState(sim5.world, 'app', 'db') === 'live' && dockerEdgeState(sim5.world, 'app', 'redis') === 'live', 'every line on the map is live after the lab')

  for (const inc of STAGE_5.chaosLabs) {
    tr5.inject(inc.id)
    const tab = sim5.current.shell.id
    if (!sim5.tab(tab)!.shell.ssh) await sim5.run(tab, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
    bd5 = deriveBadges(sim5.world)
    if (inc.id === 'chaos-5-1') ok(bd5.app === 'CrashLoopBackOff' && dockerEdgeState(sim5.world, 'app', 'db') === 'broken', 'chaos 5.1: app CrashLoopBackOff and the app-db line is broken', () => JSON.stringify(bd5))
    if (inc.id === 'chaos-5-2') ok(bd5.app === 'RUNNING' && dockerEdgeState(sim5.world, 'app', 'db') === 'broken', 'chaos 5.2: the app looks RUNNING but the app-db line is broken', () => JSON.stringify(bd5))
    const steps = [...inc.diagnosticTrail, ...inc.exactFix]
    for (let i = 0; i < steps.length; i++) await play5(sim5.current.shell.id, steps[i], `${inc.id} step ${i + 1}`, i)
    ok(tr5.chaosDone(inc.id), `${inc.id} done`, where5)
  }
  await sim5.run(sim5.current.shell.id, 'docker compose ps'); ok(tr5.p.gate['gate-stack'] === true, 'gate: stack healthy', () => text5(sim5.current.shell.id, 8))
  await sim5.run(sim5.current.shell.id, 'curl localhost/api/health'); ok(tr5.p.gate['gate-health'] === true, 'gate: health UP', () => text5(sim5.current.shell.id, 4))
  ok(!tr5.isComplete(), 'stage 5 incomplete before the quiz')
  ok(!tr5.submitQuiz([0, 0, 0, 0, 1]).passed, 'stage 5 wrong answers fail')
  ok(tr5.submitQuiz(STAGE_5.unlockGate.quiz.questions.map((q) => q.answerIndex)).passed, 'stage 5 right answers pass')
  ok(tr5.isComplete() && tr5.p.stageComplete, 'stage 5 complete', () => JSON.stringify(tr5.gateItems().filter((i) => !i.done)))
}

// =====================================================================================================================
// STAGE 6 ENGINE (Phase 6a): the cloud model and the aws CLI: network build, security-group chain, instances, ALB, RDS, reachability. No Stage 6 content yet.
// =====================================================================================================================
{
  const s6 = new Simulator(PLAYGROUND_STAGE5, { stage: 6, key: 'devops:v1:sim:stage-6-engine', init: enterStage5 })
  s6.world.state.stage = 6
  const L6 = s6.current.shell.id
  const o6 = async (line: string) => { await s6.run(L6, line); const ls = s6.tab(L6)!.lines; const i = [...ls].reverse().findIndex((l) => l.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((l) => l.s).join('\n')) }
  const val = (n: string) => s6.tab(L6)!.shell.vars?.[n] ?? ''
  const rule = (q: string, sg: string) => `aws ec2 ${q} --group-id $${sg}`
  void rule

  // shell variables hold what the cloud hands back
  let o = await o6('X=hello'); ok(val('X') === 'hello', 'shell: NAME=value sets a variable', () => o)
  o = await o6('echo $X'); ok(/^hello$/m.test(o), 'shell: $NAME expands', () => o)
  o = await o6('Y=$(echo from-subshell)'); ok(val('Y') === 'from-subshell', 'shell: NAME=$(command) captures output', () => `${val('Y')} ${o}`)

  // 6.1.1 the walled city
  o = await o6('aws ec2 create-vpc --cidr-block 10.0.0.0/8'); ok(/InvalidVpcRange/.test(o), 'create-vpc: /8 is not a valid VPC range', () => o)
  await o6("VPC=$(aws ec2 create-vpc --cidr-block 10.20.0.0/16 --tag-specifications 'ResourceType=vpc,Tags=[{Key=Name,Value=shop-vpc}]' --query Vpc.VpcId --output text)")
  ok(/^vpc-[0-9a-f]{17}$/.test(val('VPC')), 'create-vpc returns an id through --query / --output text', () => val('VPC'))
  o = await o6('aws ec2 modify-vpc-attribute --vpc-id $VPC --enable-dns-hostnames'); ok(o.trim() === '', 'modify-vpc-attribute: silent success', () => o)
  o = await o6("aws ec2 describe-vpcs --filters Name=tag:Name,Values=shop-vpc --query 'Vpcs[0].CidrBlock' --output text"); ok(o.trim() === '10.20.0.0/16', 'describe-vpcs: filter by Name tag and query the CIDR', () => o)
  o = await o6('aws ec2 describe-vpcs --vpc-ids vpc-nope'); ok(/InvalidVpcID\.NotFound/.test(o), 'describe-vpcs: an unknown id is refused', () => o)

  // 6.1.2 public subnets, gateway and route
  const sub = async (name: string, cidr: string, az: string) => { await o6(`${name}=$(aws ec2 create-subnet --vpc-id $VPC --cidr-block ${cidr} --availability-zone ${az} --query Subnet.SubnetId --output text)`) }
  await sub('PUB1', '10.20.1.0/24', 'ap-south-1a'); await sub('PUB2', '10.20.2.0/24', 'ap-south-1b')
  o = await o6('aws ec2 create-subnet --vpc-id $VPC --cidr-block 10.20.1.128/25 --availability-zone ap-south-1a'); ok(/InvalidSubnet\.Conflict/.test(o), 'create-subnet: an overlapping CIDR is refused', () => o)
  o = await o6('aws ec2 create-subnet --vpc-id $VPC --cidr-block 10.99.1.0/24'); ok(/InvalidSubnet\.Range/.test(o), 'create-subnet: a CIDR outside the VPC is refused', () => o)
  o = await o6('aws ec2 create-subnet --vpc-id $VPC --cidr-block 10.20.3.0/24 --availability-zone us-east-1a'); ok(/InvalidParameterValue/.test(o), 'create-subnet: an unknown zone is refused', () => o)
  await o6('aws ec2 modify-subnet-attribute --subnet-id $PUB1 --map-public-ip-on-launch'); await o6('aws ec2 modify-subnet-attribute --subnet-id $PUB2 --map-public-ip-on-launch')
  o = await o6("aws ec2 describe-subnets --subnet-ids $PUB1 --query 'Subnets[0].MapPublicIpOnLaunch' --output text"); ok(o.trim() === 'True' || o.trim() === 'true', 'describe-subnets: MapPublicIpOnLaunch is true', () => o)
  await o6('IGW=$(aws ec2 create-internet-gateway --query InternetGateway.InternetGatewayId --output text)')
  o = await o6('aws ec2 create-route-table --vpc-id vpc-nope'); ok(/InvalidVpcID\.NotFound/.test(o), 'create-route-table: unknown VPC', () => o)
  await o6('RTPUB=$(aws ec2 create-route-table --vpc-id $VPC --query RouteTable.RouteTableId --output text)')
  o = await o6('aws ec2 create-route --route-table-id $RTPUB --destination-cidr-block 0.0.0.0/0 --gateway-id $IGW'); ok(/different networks/.test(o), 'create-route: a gateway that is not attached cannot be a target', () => o)
  await o6('aws ec2 attach-internet-gateway --internet-gateway-id $IGW --vpc-id $VPC')
  o = await o6('aws ec2 create-route --route-table-id $RTPUB --destination-cidr-block 0.0.0.0/0 --gateway-id $IGW'); ok(/"Return": true/.test(o), 'create-route: 0.0.0.0/0 to the internet gateway', () => o)
  await o6('aws ec2 associate-route-table --route-table-id $RTPUB --subnet-id $PUB1'); await o6('aws ec2 associate-route-table --route-table-id $RTPUB --subnet-id $PUB2')

  // 6.1.3 private subnets and NAT
  await sub('APP1', '10.20.11.0/24', 'ap-south-1a'); await sub('APP2', '10.20.12.0/24', 'ap-south-1b'); await sub('DB1', '10.20.21.0/24', 'ap-south-1a'); await sub('DB2', '10.20.22.0/24', 'ap-south-1b')
  await o6('EIP=$(aws ec2 allocate-address --query AllocationId --output text)')
  await o6('NAT=$(aws ec2 create-nat-gateway --subnet-id $PUB1 --allocation-id $EIP --query NatGateway.NatGatewayId --output text)')
  o = await o6("aws ec2 describe-subnets --filters Name=vpc-id,Values=$VPC --query 'Subnets[].CidrBlock' --output text"); ok(/10\.20\.1\.0\/24/.test(o) && /10\.20\.22\.0\/24/.test(o), 'describe-subnets: six subnets in the VPC', () => o)
  await o6('RTPRIV=$(aws ec2 create-route-table --vpc-id $VPC --query RouteTable.RouteTableId --output text)')
  o = await o6('aws ec2 create-route --route-table-id $RTPRIV --destination-cidr-block 0.0.0.0/0 --nat-gateway-id $NAT'); ok(/"Return": true/.test(o), 'create-route: 0.0.0.0/0 to the NAT gateway', () => o)
  await o6('aws ec2 associate-route-table --route-table-id $RTPRIV --subnet-id $APP1'); await o6('aws ec2 associate-route-table --route-table-id $RTPRIV --subnet-id $APP2')
  o = await o6("aws ec2 describe-route-tables --route-table-ids $RTPRIV --query 'RouteTables[0].Routes[].NatGatewayId' --output text"); ok(/nat-/.test(o), 'describe-route-tables: the private table points at the NAT', () => o)

  // 6.1.4 the chained guest lists
  await o6('SGALB=$(aws ec2 create-security-group --group-name sg-alb --description alb --vpc-id $VPC --query GroupId --output text)')
  o = await o6('aws ec2 create-security-group --group-name sg-alb --description again --vpc-id $VPC'); ok(/InvalidGroup\.Duplicate/.test(o), 'create-security-group: a duplicate name is refused', () => o)
  await o6('SGAPP=$(aws ec2 create-security-group --group-name sg-app --description app --vpc-id $VPC --query GroupId --output text)')
  await o6('SGRDS=$(aws ec2 create-security-group --group-name sg-rds --description rds --vpc-id $VPC --query GroupId --output text)')
  await o6('aws ec2 authorize-security-group-ingress --group-id $SGALB --protocol tcp --port 443 --cidr 0.0.0.0/0')
  await o6('aws ec2 authorize-security-group-ingress --group-id $SGALB --protocol tcp --port 80 --cidr 0.0.0.0/0')
  o = await o6('aws ec2 authorize-security-group-ingress --group-id $SGALB --protocol tcp --port 443 --cidr 0.0.0.0/0'); ok(/InvalidPermission\.Duplicate/.test(o), 'authorize: a duplicate rule is refused', () => o)
  await o6('aws ec2 authorize-security-group-ingress --group-id $SGAPP --protocol tcp --port 8080 --source-group $SGALB')
  o = await o6("aws ec2 describe-security-groups --group-ids $SGAPP --query 'SecurityGroups[0].IpPermissions[0].UserIdGroupPairs[0].GroupId' --output text"); ok(o.trim() === val('SGALB'), 'sg-app admits only sg-alb on 8080', () => o)
  o = await o6('aws ec2 authorize-security-group-ingress --group-id $SGRDS --protocol tcp --port 5432 --source-group sg-nope'); ok(/InvalidGroup\.NotFound/.test(o), 'authorize: an unknown source group is refused', () => o)
  o = await o6("aws ec2 describe-security-groups --group-ids $SGRDS --query 'SecurityGroups[0].IpPermissions' --output text"); ok(o.trim() === '' || o.trim() === 'None', 'sg-rds starts with an empty guest list', () => o)

  // 6.1.5 instances in private subnets
  const UD = "docker run -d -p 8080:8080 -e DB_URL=jdbc:postgresql://shop-db.placeholder:5432/shopdb shop-app"
  await o6(`APPI=$(aws ec2 run-instances --image-id ami-0f5ee92e2d63afc18 --instance-type t3.small --subnet-id $APP1 --security-group-ids $SGAPP --user-data '${UD}' --query 'Instances[0].InstanceId' --output text)`)
  await o6(`APPI2=$(aws ec2 run-instances --image-id ami-0f5ee92e2d63afc18 --instance-type t3.small --subnet-id $APP2 --security-group-ids $SGAPP --user-data '${UD}' --query 'Instances[0].InstanceId' --output text)`)
  o = await o6('aws ec2 run-instances --image-id ami-x --subnet-id $APP1 --security-group-ids sg-nope'); ok(/InvalidGroup\.NotFound/.test(o), 'run-instances: an unknown security group is refused', () => o)
  await o6('aws ec2 wait instance-running --instance-ids $APPI $APPI2')
  o = await o6("aws ec2 describe-instances --instance-ids $APPI --query 'Reservations[0].Instances[0].PublicIpAddress' --output text"); ok(o.trim() === 'None', 'a private-subnet instance has no public IP', () => o)
  o = await o6("aws ec2 describe-instances --instance-ids $APPI --query 'Reservations[0].Instances[0].State.Name' --output text"); ok(o.trim() === 'running', 'the instance is running after wait', () => o)

  // 6.1.6 RDS
  o = await o6('aws rds create-db-subnet-group --db-subnet-group-name shop-db-subnets --db-subnet-group-description x --subnet-ids $DB1'); ok(/DBSubnetGroupDoesNotCoverEnoughAZs/.test(o), 'rds: a subnet group in one zone is refused', () => o)
  await o6('aws rds create-db-subnet-group --db-subnet-group-name shop-db-subnets --db-subnet-group-description shop --subnet-ids $DB1 $DB2')
  await o6('aws rds create-db-instance --db-instance-identifier shop-db --db-instance-class db.t3.medium --engine postgres --master-username shopuser --master-user-password ShopPass123! --allocated-storage 20 --multi-az --storage-encrypted --vpc-security-group-ids $SGRDS --db-subnet-group-name shop-db-subnets')
  o = await o6("aws rds describe-db-instances --db-instance-identifier shop-db --query 'DBInstances[0].DBInstanceStatus' --output text"); ok(o.trim() === 'creating', 'rds: creating at first', () => o)
  await o6('aws rds wait db-instance-available --db-instance-identifier shop-db')
  await o6("RDSEP=$(aws rds describe-db-instances --db-instance-identifier shop-db --query 'DBInstances[0].Endpoint.Address' --output text)")
  ok(/^shop-db\.[0-9a-f]{12}\.ap-south-1\.rds\.amazonaws\.com$/.test(val('RDSEP')), 'rds: the endpoint looks like shop-db.xxxx.ap-south-1.rds.amazonaws.com', () => val('RDSEP'))

  // Chaos 6.1: nobody told the warehouse bouncer about the showroom
  o = await o6('aws ssm start-session --target $APPI --document-name AWS-StartInteractiveCommand --parameters command="dig +short $RDSEP"'); ok(/\b10\.20\.2[12]\.\d+\b/.test(o), 'ssm: dig resolves the endpoint to a private address (DNS is fine)', () => o)
  o = await o6('aws ssm start-session --target $APPI --document-name AWS-StartInteractiveCommand --parameters command="nc -zv $RDSEP 5432"'); ok(/timed out/.test(o) && !/refused/.test(o), 'chaos 6.1: a missing SG rule is a TIMEOUT, not a refusal', () => o)
  await o6('aws ec2 authorize-security-group-ingress --group-id $SGRDS --protocol tcp --port 5432 --source-group $SGAPP')
  o = await o6('aws ssm start-session --target $APPI --document-name AWS-StartInteractiveCommand --parameters command="nc -zv $RDSEP 5432"'); ok(/succeeded!/.test(o), 'chaos 6.1: after the rule, nc succeeds', () => o)
  o = await o6('aws ssm start-session --target $APPI --document-name AWS-StartInteractiveCommand --parameters command="nc -zv $RDSEP 3306"'); ok(/timed out/.test(o), 'a different port stays closed (timeout)', () => o)
  o = await o6('aws ssm start-session --target i-nope --document-name AWS-StartInteractiveCommand --parameters command="hostname"'); ok(/InvalidInstanceId/.test(o), 'ssm: an unknown instance', () => o)
  o = await o6('aws ssm start-session --target $APPI --document-name AWS-StartInteractiveCommand --parameters command="curl -s http://example.com"'); ok(/UP|status/.test(o), 'a private instance with a NAT route can reach the internet', () => o)
  // a private subnet without a NAT route cannot
  await o6('RTBARE=$(aws ec2 create-route-table --vpc-id $VPC --query RouteTable.RouteTableId --output text)'); await o6('aws ec2 associate-route-table --route-table-id $RTBARE --subnet-id $APP1')
  o = await o6('aws ssm start-session --target $APPI --document-name AWS-StartInteractiveCommand --parameters command="curl -s http://example.com"'); ok(/TargetNotConnected/.test(o), 'without the NAT route the instance cannot even reach the session service', () => o)
  await o6('aws ec2 associate-route-table --route-table-id $RTPRIV --subnet-id $APP1')

  // the load balancer and its health check (Chaos 6.3 mechanics)
  o = await o6('aws elbv2 create-load-balancer --name shop-alb --subnets $PUB1 --security-groups $SGALB'); ok(/at least two subnets in two different Availability Zones/i.test(o), 'elbv2: one subnet is not enough', () => o)
  await o6("ALB=$(aws elbv2 create-load-balancer --name shop-alb --subnets $PUB1 $PUB2 --security-groups $SGALB --query 'LoadBalancers[0].LoadBalancerArn' --output text)")
  await o6("TG=$(aws elbv2 create-target-group --name shop-tg --protocol HTTP --port 8080 --vpc-id $VPC --health-check-path /actuator/health --query 'TargetGroups[0].TargetGroupArn' --output text)")
  await o6('aws elbv2 register-targets --target-group-arn $TG --targets Id=$APPI Id=$APPI2')
  await o6('aws elbv2 create-listener --load-balancer-arn $ALB --protocol HTTP --port 80 --default-actions Type=forward,TargetGroupArn=$TG')
  o = await o6("aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text"); ok(/initial/.test(o), 'elbv2: freshly registered targets are initial', () => o)
  await o6('sleep 200')
  o = await o6("aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text"); ok(/unhealthy\s+unhealthy/.test(o), 'chaos 6.3: with no actuator the health check path 404s and every target is unhealthy', () => o)
  o = await o6("aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[0].TargetHealth.Reason' --output text"); ok(/ResponseCodeMismatch/.test(o), 'chaos 6.3: the reason is Target.ResponseCodeMismatch', () => o)
  await o6('aws elbv2 modify-target-group --target-group-arn $TG --health-check-path /api/health --healthy-threshold-count 2 --health-check-interval-seconds 15')
  o = await o6("aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text"); ok(/healthy\s+healthy/.test(o), 'modify-target-group: a path the app answers turns them healthy', () => o)
  await o6('aws ec2 terminate-instances --instance-ids $APPI2')
  o = await o6("aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text"); ok(/healthy\s+unhealthy/.test(o), 'a terminated instance shows unhealthy while the survivor stays healthy', () => o)
  o = await o6('aws elbv2 create-listener --load-balancer-arn $ALB --protocol HTTP --port 80 --default-actions Type=forward,TargetGroupArn=$TG'); ok(/DuplicateListener/.test(o), 'elbv2: a second listener on the same port is refused', () => o)

  // S3 and the odds and ends
  o = await o6('aws s3 mb s3://shop-uploads-123456789012'); ok(/make_bucket/.test(o), 's3 mb', () => o)
  o = await o6('aws s3 ls'); ok(/shop-uploads-123456789012/.test(o), 's3 ls lists the bucket', () => o)
  o = await o6('aws sts get-caller-identity --query Account --output text'); ok(o.trim() === '123456789012', 'sts get-caller-identity', () => o)
  o = await o6('aws ec2 describe-nothing'); ok(/Invalid choice/.test(o), 'an unknown operation is explained', () => o)
  o = await o6('aws --version'); ok(/aws-cli\/2/.test(o), 'aws --version')
}

// =====================================================================================================================
// STAGE 6 WORLD (Phase 6b): the starting account, cloud badges and edges, derived facts, and the three incidents with their fixes.
// =====================================================================================================================
{
  const mk6 = (key: string, inject?: string) => {
    const s = new Simulator(PLAYGROUND_STAGE5, { stage: 6, key: `devops:v1:sim:stage-6w-${key}`, init: enterStage6 })
    if (inject) s.inject(inject)
    const L = s.current.shell.id
    const run = async (line: string) => { await s.run(L, line); const ls = s.tab(L)!.lines; const i = [...ls].reverse().findIndex((q) => q.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((q) => q.s).join('\n')) }
    return { s, run }
  }
  const ssm = (id: string, cmd: string) => `aws ssm start-session --target $${id} --document-name AWS-StartInteractiveCommand --parameters command="${cmd}"`
  const ids = async (run: (l: string) => Promise<string>) => {
    await run("APPI=$(aws ec2 describe-instances --filters Name=tag:Name,Values=shop-app-1 --query 'Reservations[0].Instances[0].InstanceId' --output text)")
    await run("APPI2=$(aws ec2 describe-instances --filters Name=tag:Name,Values=shop-app-2 --query 'Reservations[0].Instances[0].InstanceId' --output text)")
    await run("SGAPP=$(aws ec2 describe-security-groups --filters Name=group-name,Values=sg-app --query 'SecurityGroups[0].GroupId' --output text)")
    await run("SGRDS=$(aws ec2 describe-security-groups --filters Name=group-name,Values=sg-rds --query 'SecurityGroups[0].GroupId' --output text)")
    await run("RDSEP=$(aws rds describe-db-instances --db-instance-identifier shop-db --query 'DBInstances[0].Endpoint.Address' --output text)")
    await run("TG=$(aws elbv2 describe-target-groups --query 'TargetGroups[0].TargetGroupArn' --output text)")
    await run("ALBDNS=$(aws elbv2 describe-load-balancers --query 'LoadBalancers[0].DNSName' --output text)")
  }
  {
    const { s, run } = mk6('start')
    let o = await run('aws ec2 describe-vpcs --query Vpcs --output text'); ok(o.trim() === '' || o.trim() === 'None', 'stage 6 start: an empty account', () => o)
    ok(s.world.state.stage === 6 && !s.world.x.docker && !!s.world.x.cloud && s.world.x.cloud.vpcs.length === 0, 'stage 6 start: cloud world, no containers')
    const b = deriveBadges(s.world); ok(b.app === 'PENDING' && b.db === 'PENDING' && b.laptop === 'RUNNING', 'stage 6 start: badges are pending', () => JSON.stringify(b))
    ok(s.world.x.d.cloudVpc === false && s.world.x.d.targetsTotal === 0, 'stage 6 start: derived facts are empty')
  }
  {
    const { s, run } = mk6('sg', 'sgBlocked()'); await ids(run)
    const b0 = deriveBadges(s.world); ok(b0.app === 'DB_CONN_REFUSED' && b0.db === 'RUNNING', 'chaos 6.1: app badge DB_CONN_REFUSED, db RUNNING', () => JSON.stringify(b0))
    ok(cloudEdgeState(s.world, 'app', 'db') === 'broken', 'chaos 6.1: the app to database line is broken')
    ok(s.world.x.d.sgChainOk === false && s.world.x.d.appDbReachable === false, 'chaos 6.1: derived facts show the chain open at one end')
    let o = await run(ssm('APPI', 'dig +short $RDSEP')); ok(/\b10\.20\.21\.4\b/.test(o), 'chaos 6.1: DNS is fine', () => o)
    o = await run(ssm('APPI', 'nc -zv $RDSEP 5432')); ok(/timed out/.test(o), 'chaos 6.1: timeout, not refused', () => o)
    o = await run(ssm('APPI', 'journalctl -u shop -n 20')); ok(/Exception during pool initialization/.test(o) && /connect timed out/.test(o), 'chaos 6.1: the shop log shows the pool failing to start', () => o)
    o = await run("aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[0].TargetHealth.State' --output text"); ok(/unhealthy/.test(o), 'chaos 6.1: the target is unhealthy', () => o)
    o = await run('aws ec2 authorize-security-group-ingress --group-id $SGRDS --protocol tcp --port 5432 --source-group $SGAPP'); ok(/"Return": true/.test(o), 'chaos 6.1: the fix rule is accepted', () => o)
    o = await run(ssm('APPI', 'nc -zv $RDSEP 5432')); ok(/succeeded!/.test(o), 'chaos 6.1 fixed: nc succeeds', () => o)
    o = await run(ssm('APPI', 'journalctl -u shop -n 20')); ok(/HikariPool-1 - Start completed/.test(o), 'chaos 6.1 fixed: HikariPool-1 - Start completed', () => o)
    const b1 = deriveBadges(s.world); ok(b1.app === 'RUNNING' && b1.nginx === 'RUNNING' && cloudEdgeState(s.world, 'app', 'db') === 'live', 'chaos 6.1 fixed: all green', () => JSON.stringify(b1))
    ok(s.world.x.d.sgChainOk === true && s.world.x.d.targetsHealthy === 2, 'chaos 6.1 fixed: derived facts (chain ok, 2/2 healthy)')
    o = await run("aws ec2 describe-instances --instance-ids $APPI --query 'Reservations[0].Instances[0].PublicIpAddress' --output text"); ok(o.trim() === 'None', 'the app instances stay private', () => o)
  }
  {
    const { s, run } = mk6('pool', 'poolExhausted()'); await ids(run)
    ok(deriveBadges(s.world).app === 'CRASHED', 'chaos 6.2: the app badge is red while the CPU story looks calm')
    let o = await run(ssm('APPI', 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.active')); ok(/"value":10\b/.test(o), 'chaos 6.2: active is pinned at the pool size', () => o)
    o = await run(ssm('APPI', 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.pending')); ok(/"value":24\b/.test(o), 'chaos 6.2: pending is growing', () => o)
    o = await run(ssm('APPI', 'journalctl -u shop -n 20')); ok(/Connection leak detection triggered/.test(o) && /OrderRepository\.findOpenOrders/.test(o), 'chaos 6.2: the leak detector names OrderRepository.findOpenOrders', () => o)
    o = await run(ssm('APPI', 'loadtest')); ok(/status 200: 10\b/.test(o) && /status 500: 90/.test(o) && /Connection is not available, request timed out after 30000ms/.test(o), 'chaos 6.2: the load test shows the 30 s timeouts', () => o)
    ok(s.world.x.d.leakFixed === false, 'chaos 6.2: derived leakFixed is false')
    o = await run(ssm('APPI', 'sudo shop-update v1.1')); ok(/Restarting shop/.test(o), 'chaos 6.2: shop-update restarts the instance', () => o)
    await run(ssm('APPI2', 'sudo shop-update v1.1'))
    o = await run(ssm('APPI', 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.active')); ok(/"value":1\b/.test(o), 'chaos 6.2 fixed: active returns to about idle', () => o)
    o = await run(ssm('APPI', 'loadtest')); ok(/status 200: 100/.test(o) && !/status 500/.test(o), 'chaos 6.2 fixed: the load test passes', () => o)
    o = await run(ssm('APPI', 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.active')); ok(/"value":1\b/.test(o), 'chaos 6.2 fixed: active falls back between bursts', () => o)
    ok(s.world.x.d.leakFixed === true && deriveBadges(s.world).app === 'RUNNING', 'chaos 6.2 fixed: derived leakFixed and a green app')
    // Lab 6.2: size the pool against the database's connection limit
    o = await run(ssm('APPI', 'cat /opt/shop/application.properties')); ok(/maximum-pool-size=10/.test(o) && /leak-detection-threshold=60000/.test(o), 'lab 6.2: the properties show the Hikari settings', () => o)
    await run(ssm('APPI', "sed -i 's/maximum-pool-size=10/maximum-pool-size=20/' /opt/shop/application.properties && sudo systemctl restart shop"))
    o = await run(ssm('APPI', 'grep maximum-pool-size /opt/shop/application.properties')); ok(/=20/.test(o), 'lab 6.2: the pool size can be tuned', () => o)
    o = await run(ssm('APPI', 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.max')); ok(/"value":20\b/.test(o), 'lab 6.2: the new maximum is live after the restart', () => o)
    ok(s.world.x.d.poolSize === 20, 'lab 6.2: derived poolSize')
    o = await run("aws rds describe-db-instances --db-instance-identifier shop-db --query 'DBInstances[0].MultiAZ' --output text"); ok(/true|True/.test(o), 'the managed database is Multi-AZ', () => o)
    ok(s.world.x.d.rdsHardened === true, 'derived rdsHardened (Multi-AZ and encrypted)')
  }
  {
    const { s, run } = mk6('az', 'azFailure()'); await ids(run)
    let o = await run("aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text"); ok(/unhealthy\s+unhealthy/.test(o), 'chaos 6.3: no target is healthy', () => o)
    o = await run("aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.Reason' --output text"); ok(/ResponseCodeMismatch/.test(o) && /Timeout/.test(o), 'chaos 6.3: one 404, one timeout', () => o)
    const codes: string[] = []
    for (let k = 0; k < 6; k++) codes.push((await run(ssm('APPI', 'curl -s -o /dev/null -w "%{http_code}" http://$ALBDNS/'))).trim().split('\n').filter((l) => /^\d{3}$/.test(l.trim())).join(''))
    ok(codes.includes('502') && codes.includes('200'), 'chaos 6.3: about half the requests get 502', () => codes.join(','))
    o = await run("aws ec2 describe-instances --instance-ids $APPI2 --query 'Reservations[0].Instances[0].State.Name' --output text"); ok(/stopped/.test(o), 'chaos 6.3: the second instance is down', () => o)
    ok(deriveBadges(s.world).nginx === '502_BAD_GATEWAY' && s.world.x.d.targetsHealthy === 0, 'chaos 6.3: the load balancer badge is 502 BAD GATEWAY')
    o = await run(ssm('APPI', 'curl -s localhost:8080/actuator/health')); ok(/"status":404/.test(o), 'chaos 6.3: the app has no /actuator/health', () => o)
    o = await run(ssm('APPI', 'sudo shop-update v1.2')); ok(/Restarting shop/.test(o), 'chaos 6.3: v1.2 adds Spring Actuator', () => o)
    o = await run(ssm('APPI', 'curl -s localhost:8080/actuator/health')); ok(/"status":"UP"/.test(o), 'chaos 6.3 fixed: /actuator/health answers', () => o)
    await run('aws elbv2 modify-target-group --target-group-arn $TG --health-check-path /actuator/health --healthy-threshold-count 2 --health-check-interval-seconds 15')
    await run('aws elbv2 deregister-targets --target-group-arn $TG --targets Id=$APPI2')
    o = await run("aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text"); ok(o.trim() === 'healthy', 'chaos 6.3 fixed: the target group is 1/1 healthy', () => o)
    const after: string[] = []
    for (let k = 0; k < 6; k++) after.push((await run(ssm('APPI', 'curl -s -o /dev/null -w "%{http_code}" http://$ALBDNS/'))).trim().split('\n').filter((l) => /^\d{3}$/.test(l.trim())).join(''))
    ok(after.every((c) => c === '200'), 'chaos 6.3 fixed: 100 % of requests are routed to the survivor', () => after.join(','))
    ok(s.world.x.d.albHealthTuned === true && s.world.x.d.targetsHealthy === 1 && s.world.x.d.actuatorOn === true, 'chaos 6.3 fixed: derived albHealthTuned, 1 healthy target, actuator on the running instance', () => JSON.stringify({ a: s.world.x.d.albHealthTuned, b: s.world.x.d.targetsHealthy, c: s.world.x.d.actuatorOn }))
  }
  {
    const { s, run } = mk6('s3', 'sgBlocked()')
    let o = await run('aws s3 presign s3://shop-uploads-123456789012/invoice.pdf --expires-in 900'); ok(/X-Amz-Expires=900/.test(o) && /X-Amz-Signature=/.test(o), 'lab 6.3: a presigned URL with a 15 minute expiry', () => o)
    await run('echo "pdf" > invoice.pdf'); void s
  }
}

// =====================================================================================================================
// STAGE 6 WALKTHROUGH (Phase 6c): every lab and chaos step from data/stage6.ts, through the real Simulator and Tracker.
// =====================================================================================================================
{
  const sim6 = new Simulator(PLAYGROUND_STAGE6, { stage: 6, key: 'devops:v1:sim:stage-6', init: enterStage6 })
  const tr6 = new Tracker(STAGE_6, sim6)
  const text6 = (id: number, n = 14) => stripAnsi(sim6.tab(id)!.lines.slice(-n).map((l) => (l.t === 'cmd' ? `${l.prompt}${l.s}` : l.s)).join('\n'))
  const where6 = () => { const c = tr6.current(); return c ? `   at ${c.ref.id} step ${c.index + 1}/${c.total}: ${c.step.instruction}\n   last output:\n${text6(sim6.current.shell.id, 18)}` : '   (no active step)' }
  ok(sim6.world.state.stage === 6 && !!sim6.world.x.cloud, 'stage 6 world starts with an empty cloud account')

  async function play6(tab: number, st: { command?: string; snippet?: { text: string }; instruction: string }, label: string, at = -1) {
    const before = tr6.current(); const idx = before?.index
    const skipped = at >= 0 && !!before && before.index > at
    if (st.snippet) {
      await sim6.run(tab, st.command!)
      ok(!!sim6.tab(tab)!.edit, `[s6] ${label}: ${st.command} opens the editor`, where6)
      const r = sim6.saveEditor(tab, st.snippet.text); ok(r.ok, `[s6] ${label}: saving works`, () => r.msg); sim6.closeEditor(tab)
    } else {
      for (const line of st.command!.split('\n')) await sim6.run(tab, line)   // a step may need several lines
      if (sim6.tab(tab)?.hold) sim6.interrupt(tab)
    }
    if (before && !skipped) { const after = tr6.current(); ok(!after || after.ref.id !== before.ref.id || after.index > idx!, `[s6] ${label}: "${st.command!.split('\n')[0]}" should complete the step`, where6) }
  }

  for (const lab of STAGE_6.labs) {
    tr6.focus({ kind: 'lab', id: lab.id })
    for (let i = 0; i < lab.steps.length; i++) await play6(sim6.current.shell.id, lab.steps[i], `${lab.id} step ${i + 1}`, i)
    ok(tr6.labDone(lab.id), `${lab.id} done`, where6)
  }
  let bd6 = deriveBadges(sim6.world)
  ok(bd6.app === 'RUNNING' && bd6.db === 'RUNNING' && bd6.nginx === 'RUNNING' && bd6.customer === 'RUNNING', 'all-green topology after the labs', () => JSON.stringify(bd6))
  ok(cloudEdgeState(sim6.world, 'customer', 'nginx') === 'live' && cloudEdgeState(sim6.world, 'nginx', 'app') === 'live' && cloudEdgeState(sim6.world, 'app', 'db') === 'live', 'all lines live after the labs')

  for (const inc of STAGE_6.chaosLabs) {
    tr6.inject(inc.id)
    const tab = sim6.current.shell.id
    bd6 = deriveBadges(sim6.world)
    if (inc.id === 'chaos-6-1') ok(bd6.app === 'DB_CONN_REFUSED' && cloudEdgeState(sim6.world, 'app', 'db') === 'broken', 'chaos 6.1: app DB_CONN_REFUSED and the app-db line is broken', () => JSON.stringify(bd6))
    if (inc.id === 'chaos-6-2') ok(bd6.app === 'CRASHED', 'chaos 6.2: the app badge is CRASHED', () => JSON.stringify(bd6))
    if (inc.id === 'chaos-6-3') ok(bd6.nginx === '502_BAD_GATEWAY', 'chaos 6.3: the load balancer badge is 502', () => JSON.stringify(bd6))
    ok(!!sim6.tab(tab)!.shell.vars?.APPI, `${inc.id}: the incident preloads the learner's variables`)
    const steps = [...inc.diagnosticTrail, ...inc.exactFix]
    for (let i = 0; i < steps.length; i++) await play6(sim6.current.shell.id, steps[i], `${inc.id} step ${i + 1}`, i)
    ok(tr6.chaosDone(inc.id), `${inc.id} done`, where6)
  }
  await sim6.run(sim6.current.shell.id, "aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text"); ok(tr6.p.gate['gate-healthy'] === true, 'gate: targets healthy', () => text6(sim6.current.shell.id, 6))
  await sim6.run(sim6.current.shell.id, "aws ec2 describe-instances --instance-ids $APPI --query 'Reservations[0].Instances[0].PublicIpAddress' --output text"); ok(tr6.p.gate['gate-private'] === true, 'gate: no public IP', () => text6(sim6.current.shell.id, 6))
  ok(!tr6.isComplete(), 'stage 6 incomplete before the quiz')
  ok(!tr6.submitQuiz([0, 0, 0, 0, 0]).passed, 'stage 6 wrong answers fail')
  ok(tr6.submitQuiz(STAGE_6.unlockGate.quiz.questions.map((q) => q.answerIndex)).passed, 'stage 6 right answers pass')
  ok(tr6.isComplete() && tr6.p.stageComplete, 'stage 6 complete', () => JSON.stringify(tr6.gateItems().filter((i) => !i.done)))
}

// =====================================================================================================================
// STAGE 7 ENGINE (Phase 7a): git + the pipeline runner + gh + the registry. No Stage 7 content yet.
// =====================================================================================================================
{
  const s7 = new Simulator(PLAYGROUND_STAGE5, { stage: 7, key: 'devops:v1:sim:stage-7-engine', init: enterStage5 })
  const w7 = s7.world
  w7.state.stage = 7
  const LP = '/home/learner/shop-app', SP = '/home/ubuntu/shop-app'
  const putL = (rel: string, content: string) => { w7.fs.local[`${LP}/${rel}`] = { type: 'file', mode: '644', owner: 'learner', size: content.length, content, mtime: w7.clock } }
  const putS = (path: string, content: string) => { w7.fs.remote[path] = { type: 'file', mode: '644', owner: 'ubuntu', size: content.length, content, mtime: w7.clock } }
  const dirL = (rel: string) => { w7.fs.local[`${LP}/${rel}`] = { type: 'dir', mode: '755', owner: 'learner', size: 4096, mtime: w7.clock } }
  for (const d of ['src/main/java/com/shop/web', 'src/test/java/com/shop', '.github', '.github/workflows']) dirL(d)
  putL('src/main/java/com/shop/web/HealthController.java', HEALTH_OK); putL('src/main/java/com/shop/web/PromoController.java', PROMO_OK)
  putL('src/test/java/com/shop/OrderServiceTest.java', TEST_OK); putL('Dockerfile', DOCKERFILE_CI)
  // the server: the Stage 5 compose stack, with the app now coming from the registry
  const prodCompose = COMPOSE_SHOP.replace('    build: .\n', '    image: registry.example.com/shop:${IMAGE_TAG:-1.0.0-baseline}\n')
  putS(`${SP}/docker-compose.yml`, prodCompose); putS(`${SP}/.env`, 'DB_PASSWORD=ShopPass123!\n'); putS(`${SP}/nginx/conf.d/default.conf`, NGINX_CONF)
  w7.fs.remote[`${SP}/nginx`] = { type: 'dir', mode: '755', owner: 'ubuntu', size: 4096, mtime: w7.clock }; w7.fs.remote[`${SP}/nginx/conf.d`] = { type: 'dir', mode: '755', owner: 'ubuntu', size: 4096, mtime: w7.clock }
  putS(`${SP}/nginx/conf.d/default.conf`, NGINX_CONF)
  const st = ciOf(w7)
  st.registry['1.0.0-baseline'] = { tag: '1.0.0-baseline', sha: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', bugs: [], at: w7.clock - 86400 }
  const c0 = makeCommit(w7, 'Initial commit', workTree(w7)); st.commits.push(c0); st.pushed = 0
  const LAP = s7.current.shell.id
  const SRV = s7.openRescue()!
  const o7 = async (line: string) => { await s7.run(LAP, line); const ls = s7.tab(LAP)!.lines; const i = [...ls].reverse().findIndex((l) => l.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((l) => l.s).join('\n')) }
  const srv = async (line: string) => { await s7.run(SRV, line); const ls = s7.tab(SRV)!.lines; const i = [...ls].reverse().findIndex((l) => l.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((l) => l.s).join('\n')) }
  await srv('sudo systemctl stop nginx'); await srv('sudo systemctl disable nginx'); await srv(`cd ${SP}`); await srv('docker compose up -d')
  const info = async () => { const o = await o7('curl -s http://shop.example.com/actuator/info'); return /"sha":"([0-9a-f]{7})"/.exec(o)?.[1] ?? o }
  ok(await info() === 'a1b2c3d', 'prod starts on the baseline image (sha a1b2c3d)')

  let o = await o7('git status'); ok(/nothing to commit, working tree clean/.test(o), 'git status: clean', () => o)
  putL('.github/workflows/deploy.yml', DEPLOY_YML)
  o = await o7('git status'); ok(/Untracked files/.test(o) && /\.github\/workflows\/deploy\.yml/.test(o), 'git status: the workflow file is untracked', () => o)
  o = await o7('git add . && git commit -m "ci: add pipeline"'); ok(/\[main [0-9a-f]{7}\] ci: add pipeline/.test(o), 'git commit prints the short sha', () => o)
  o = await o7('git push'); ok(/main -> main/.test(o) && /workflow "deploy" run #1 failed/.test(o), 'git push: the pipeline runs and fails (no secrets yet)', () => o)
  o = await o7('gh run list'); ok(/X\s+ci: add pipeline/.test(o), 'gh run list shows the failed run', () => o)
  o = await o7('gh run view 1'); ok(/✓ test/.test(o) && /✓ scan/.test(o) && /X build/.test(o) && /- deploy \(skipped/.test(o) && /ANNOTATIONS/.test(o), 'gh run view: test and scan pass, build fails, deploy is skipped', () => o)
  o = await o7('gh run view 1 --log-failed'); ok(/Username and password required/.test(o), 'gh run view --log-failed: the registry login needs credentials', () => o)
  await o7('gh secret set REGISTRY_USER --body ci-bot'); await o7('gh secret set REGISTRY_TOKEN --body tok-s3cr3t-value'); await o7('gh secret set PROD_HOST --body 203.0.113.10')
  o = await o7('gh run rerun 1'); ok(/Requested rerun of run 1: new run #2 failed/.test(o), 'rerun with the registry secrets: now the deploy fails', () => o)
  o = await o7('gh run view 2 --log-failed'); ok(/can't connect without a private key/.test(o), 'the deploy needs the ssh key', () => o)
  await o7('gh secret set PROD_SSH_KEY --body "-----BEGIN KEY-----"'); o = await o7('gh secret list'); ok(/REGISTRY_USER/.test(o) && /PROD_SSH_KEY/.test(o), 'gh secret list shows the names', () => o)
  o = await o7('gh run rerun 2'); ok(/new run #3 completed/.test(o), 'rerun with all secrets: green', () => o)
  o = await o7('gh run view 3'); ok(/✓ test/.test(o) && /✓ deploy/.test(o) && !/X /.test(o.split('JOBS')[1] ?? ''), 'every job is green', () => o)
  o = await o7('gh run view 3 --log'); ok(!/tok-s3cr3t-value/.test(o) && !/BEGIN KEY/.test(o), 'secret values never appear in the logs', () => o)
  const shaNow = shortSha(head(st)!.sha)
  ok(await info() === shaNow, 'prod runs the commit that was pushed (actuator/info shows the sha)', () => `${shaNow}`)
  o = await srv('docker ps --format "{{.Image}}" 2>&1 | head -1'); void o
  o = await srv('docker inspect shop-app-1 --format "{{.Config.Image}}"'); ok(new RegExp(`registry\\.example\\.com/shop:1\\.0\\.0-${shaNow}`).test(o), 'the container uses the pinned sha tag', () => o)

  // a failing test blocks everything after it
  putL('src/test/java/com/shop/OrderServiceTest.java', TEST_FAIL)
  await o7('git add . && git commit -m "Add failing test"'); o = await o7('git push'); ok(/run #4 failed/.test(o), 'a failing test fails the run', () => o)
  o = await o7('gh run view 4'); ok(/X test/.test(o) && /- scan \(skipped/.test(o) && /- build \(skipped/.test(o) && /- deploy \(skipped/.test(o), 'scan, build and deploy are skipped', () => o)
  o = await o7('gh run view 4 --log-failed'); ok(/Tests run: 14, Failures: 1/.test(o) && /BUILD FAILURE/.test(o), 'the log shows the failing test', () => o)
  ok(await info() === shaNow, 'production is untouched by the red build')
  putL('src/test/java/com/shop/OrderServiceTest.java', TEST_OK)
  await o7('git add . && git commit -m "Fix the test"'); o = await o7('git push'); ok(/run #5 completed/.test(o), 'the fixed push is green', () => o)
  { const now = await info(); ok(now === shortSha(head(st)!.sha) && now !== shaNow, 'production moved to the new commit', () => `now=${now} head=${shortSha(head(st)!.sha)} before=${shaNow}`) }
  const goodSha = shortSha(head(st)!.sha)

  // a broken health endpoint: the smoke test rolls back
  putL('src/main/java/com/shop/web/HealthController.java', HEALTH_BROKEN)
  await o7('git add . && git commit -m "Refactor health endpoint"'); o = await o7('git push'); ok(/run #6 failed/.test(o), 'a broken health endpoint fails the run', () => o)
  o = await o7('gh run view 6 --log-failed'); ok(/SMOKE TEST FAILED — rolling back/.test(o) && /returned error: 503/.test(o), 'the log shows the 503 and the rollback', () => o)
  ok(await info() === goodSha, 'production was rolled back to the previous good sha', () => goodSha)
  o = await o7('curl -s http://shop.example.com/api/health'); ok(/UP/.test(o), 'and the shop is healthy', () => o)
  putL('src/main/java/com/shop/web/HealthController.java', HEALTH_OK)
  await o7('git add . && git commit -m "Restore health endpoint"'); o = await o7('git push'); ok(/run #7 completed/.test(o), 'fixing the endpoint deploys again', () => o)

  // git details
  o = await o7('git log --oneline'); ok(/Restore health endpoint/.test(o) && /Initial commit/.test(o), 'git log --oneline', () => o)
  o = await o7('git push'); ok(/Everything up-to-date/.test(o), 'push with nothing new', () => o)
  o = await o7('git commit -m "nothing"'); ok(/nothing to commit/.test(o), 'commit with nothing staged', () => o)
  o = await o7('gh secret delete NOPE'); ok(/could not find secret/.test(o), 'deleting an unknown secret', () => o)

  // Chaos 7.2 mechanics: a moving tag that nobody re-pulls
  putL('.github/workflows/deploy.yml', DEPLOY_YML_LATEST)
  await o7('git add . && git commit -m "Tag latest"'); o = await o7('git push'); ok(/run #8 completed/.test(o), 'the latest-tag pipeline is green', () => o)
  const firstLatest = await info()
  putL('src/main/java/com/shop/web/PromoController.java', PROMO_OK.replace('WELCOME10', 'WELCOME20'))
  await o7('git add . && git commit -m "New promo code"'); o = await o7('git push'); ok(/run #9 completed/.test(o), 'a second push with the moving tag is green too', () => o)
  ok(await info() === firstLatest && firstLatest !== shortSha(head(st)!.sha), 'chaos 7.2: green pipeline, but production still runs the OLD code (the server never re-pulls latest)', () => `${firstLatest} vs ${shortSha(head(st)!.sha)}`)
  { await srv('export IMAGE_TAG=latest'); const r = await srv('docker compose up -d app'); const now = await info(); ok(now === firstLatest, 'chaos 7.2: docker compose up -d alone does not help', () => `now=${now} first=${firstLatest}\n${r}`) }
  await srv('docker pull registry.example.com/shop:latest'); await srv('docker compose up -d app')
  ok(await info() === shortSha(head(st)!.sha), 'chaos 7.2: pulling the tag then up -d recreates the container on the new code')

  // an unknown tag in the registry
  o = await srv('export IMAGE_TAG=9.9.9-nope && docker compose up -d app'); void o
  o = await srv('docker pull registry.example.com/shop:9.9.9-nope'); ok(/pull access denied|manifest unknown|not found/.test(o), 'pulling a tag that was never pushed fails', () => o)
}

// =====================================================================================================================
// STAGE 7 WORLD (Phase 7b): the starting shop, derived facts, CI badges and the three incidents with their fixes.
// =====================================================================================================================
{
  const mk7 = (key: string, inject?: string) => {
    const s = new Simulator(PLAYGROUND_STAGE5, { stage: 7, key: `devops:v1:sim:stage-7w-${key}`, init: enterStage7 })
    if (inject) s.inject(inject)
    const L = s.current.shell.id
    const run = async (line: string) => { await s.run(L, line); const ls = s.tab(L)!.lines; const i = [...ls].reverse().findIndex((q) => q.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((q) => q.s).join('\n')) }
    return { s, run }
  }
  const edit7 = (s: Simulator, path: string, content: string) => { s.world.fs.local[`/home/learner/shop-app/${path}`] = { type: 'file', mode: '644', owner: 'learner', size: content.length, content, mtime: s.world.clock } }
  {
    const { s, run } = mk7('start')
    const d = () => s.world.x.d
    ok(s.world.state.stage === 7 && !!s.world.x.ci && ciOf(s.world).commits.length === 1, 'stage 7 start: a repo with one commit and a ci state')
    ok(d().workflowOk === false && d().secretCount === 0 && d().runCount === 0 && d().lastRun === 'none' && d().testFails === false && d().healthBroken === false, 'stage 7 start: no pipeline, no secrets, no runs, healthy code', () => JSON.stringify(d()))
    ok(d().prodTag === '1.0.0-baseline' && d().prodMatchesHead === false && d().composePinned === true, 'stage 7 start: production runs the baseline image', () => d().prodTag ?? '')
    let o = await run('curl -s http://shop.example.com/actuator/info'); ok(/"sha":"a1b2c3d"/.test(o), 'stage 7 start: actuator/info shows the baseline sha', () => o)
    const b = deriveBadges(s.world); ok(b.app === 'RUNNING' && b.systemd === 'PENDING' && b.nginx === 'RUNNING' && b.laptop === 'RUNNING', 'stage 7 start: the pipeline badge is pending, production is green', () => JSON.stringify(b))
    ok(ciEdgeState(s.world, 'customer', 'app') === 'live' && ciEdgeState(s.world, 'laptop', 'systemd') === 'idle', 'stage 7 start: map edges')
    edit7(s, '.github/workflows/deploy.yml', DEPLOY_YML); await run('gh secret set REGISTRY_USER --body u')
    ok(d().workflowOk === true && d().workflowPinned === true && d().secretCount === 1 && d().secretsOk === false, 'derived facts follow the workflow file and the secrets', () => JSON.stringify({ a: d().workflowOk, b: d().workflowPinned, c: d().secretCount }))
    edit7(s, 'src/test/java/com/shop/OrderServiceTest.java', TEST_FAIL); edit7(s, 'src/main/java/com/shop/web/HealthController.java', HEALTH_BROKEN); await run('git status')
    ok(d().testFails === true && d().healthBroken === true, 'derived facts see a failing test and a broken endpoint')
  }
  {
    const { s, run } = mk7('secrets', 'missingSecrets()')
    let o = await run('gh run list'); ok(/X\s+ci: add pipeline/.test(o), 'chaos 7.1: the first run is red', () => o)
    o = await run('gh run view 1 --log-failed'); ok(/Username and password required/.test(o), 'chaos 7.1: the log says the registry login has no credentials', () => o)
    o = await run('gh secret list'); ok(!/REGISTRY/.test(o) && s.world.x.d.secretCount === 0, 'chaos 7.1: no secrets exist', () => o)
    ok(deriveBadges(s.world).systemd === 'CRASHED' && ciEdgeState(s.world, 'systemd', 'nginx') === 'broken', 'chaos 7.1: the pipeline badge is red and the line to the registry is broken')
    for (const [n, v] of [['REGISTRY_USER', 'ci-bot'], ['REGISTRY_TOKEN', 'tok-s3cr3t-value'], ['PROD_HOST', '203.0.113.10'], ['PROD_SSH_KEY', '-----BEGIN KEY-----']]) await run(`gh secret set ${n} --body ${v}`)
    ok(s.world.x.d.secretsOk === true, 'chaos 7.1: all four secrets set')
    o = await run('gh run rerun 1'); ok(/run #2 completed/.test(o), 'chaos 7.1: the rerun is green', () => o)
    ok(s.world.x.d.prodMatchesHead === true && s.world.x.d.prodTagIsSha === true && deriveBadges(s.world).systemd === 'RUNNING', 'chaos 7.1 fixed: production runs the pushed commit under a sha tag')
  }
  {
    const { s, run } = mk7('latest', 'staleLatest()')
    let o = await run('gh run list'); ok(!/X\s/.test(o), 'chaos 7.2: every run is green', () => o)
    o = await run('git log --oneline'); ok(/New promo code/.test(o), 'chaos 7.2: the promo commit is pushed', () => o)
    ok(s.world.x.d.prodLatest === true && s.world.x.d.prodMatchesHead === false && s.world.x.d.pullPolicyAlways === false, 'chaos 7.2: production runs :latest and is not on the newest commit')
    o = await run('curl -s http://shop.example.com/actuator/info'); ok(/a1b2c3d/.test(o), 'chaos 7.2: production still shows the OLD sha', () => o)
    s.world.fs.remote['/home/ubuntu/shop-app/docker-compose.yml'] = { type: 'file', mode: '644', owner: 'ubuntu', size: 10, content: PROD_COMPOSE_PINNED, mtime: s.world.clock }
    edit7(s, '.github/workflows/deploy.yml', DEPLOY_YML)
    await run('git add . && git commit -m "Pin image tags to the commit"'); o = await run('git push'); ok(/completed/.test(o), 'chaos 7.2 fixed: the pipeline with sha tags is green', () => o)
    ok(s.world.x.d.prodMatchesHead === true && s.world.x.d.prodTagIsSha === true && s.world.x.d.composePinned === true && s.world.x.d.pullPolicyAlways === true, 'chaos 7.2 fixed: production runs the pushed commit', () => JSON.stringify({ a: s.world.x.d.prodTag, b: s.world.x.d.prodMatchesHead }))
  }
  {
    const { s, run } = mk7('broken', 'brokenRelease()')
    let o = await run('gh run list'); ok(/X\s+Add promo banner/.test(o), 'chaos 7.3: the last run is red', () => o)
    o = await run('gh run view 2 --log-failed'); ok(/SMOKE TEST FAILED — rolling back/.test(o) && /NullPointerException/.test(o) && /PromoController\.java:27/.test(o), 'chaos 7.3: the log names the NPE in PromoController.java:27', () => o)
    ok(s.world.x.d.npeBug === true && s.world.x.d.prodMatchesHead === false, 'chaos 7.3: the code has the bug and production is not on it')
    o = await run('curl -s http://shop.example.com/api/health'); ok(/UP/.test(o), 'chaos 7.3: production is healthy thanks to the rollback', () => o)
    const prev = (await run('curl -s http://shop.example.com/actuator/info')).trim(); ok(/"sha"/.test(prev), 'chaos 7.3: production serves the previous good commit', () => prev)
    edit7(s, 'src/main/java/com/shop/web/PromoController.java', PROMO_OK)
    await run('git add . && git commit -m "Fix promo NPE"'); o = await run('git push'); ok(/completed/.test(o), 'chaos 7.3 fixed: the corrected push is green', () => o)
    ok(s.world.x.d.npeBug === false && s.world.x.d.prodMatchesHead === true && deriveBadges(s.world).systemd === 'RUNNING', 'chaos 7.3 fixed: production runs the fix')
  }
}

// =====================================================================================================================
// STAGE 7 WALKTHROUGH (Phase 7c): every lab and chaos step from data/stage7.ts, through the real Simulator and Tracker.
// =====================================================================================================================
{
  const sim7 = new Simulator(PLAYGROUND_STAGE7, { stage: 7, key: 'devops:v1:sim:stage-7', init: enterStage7 })
  const tr7 = new Tracker(STAGE_7, sim7)
  const text7 = (id: number, n = 14) => stripAnsi(sim7.tab(id)!.lines.slice(-n).map((l) => (l.t === 'cmd' ? `${l.prompt}${l.s}` : l.s)).join('\n'))
  const where7 = () => { const c = tr7.current(); return c ? `   at ${c.ref.id} step ${c.index + 1}/${c.total}: ${c.step.instruction}\n   last output:\n${text7(sim7.current.shell.id, 18)}` : '   (no active step)' }
  ok(sim7.world.state.stage === 7 && !!sim7.world.x.ci, 'stage 7 world starts with a repo and no pipeline')

  async function play7(tab: number, st: { command?: string; snippet?: { text: string }; instruction: string }, label: string, at = -1) {
    const before = tr7.current(); const idx = before?.index
    const skipped = at >= 0 && !!before && before.index > at
    if (st.snippet) {
      await sim7.run(tab, st.command!)
      ok(!!sim7.tab(tab)!.edit, `[s7] ${label}: ${st.command} opens the editor`, where7)
      const r = sim7.saveEditor(tab, st.snippet.text); ok(r.ok, `[s7] ${label}: saving works`, () => r.msg); sim7.closeEditor(tab)
    } else {
      for (const line of st.command!.split('\n')) await sim7.run(tab, line)
      if (sim7.tab(tab)?.hold) sim7.interrupt(tab)
    }
    if (before && !skipped) { const after = tr7.current(); ok(!after || after.ref.id !== before.ref.id || after.index > idx!, `[s7] ${label}: "${st.command!.split('\n')[0]}" should complete the step`, where7) }
  }

  for (const lab of STAGE_7.labs) {
    tr7.focus({ kind: 'lab', id: lab.id })
    for (let i = 0; i < lab.steps.length; i++) await play7(sim7.current.shell.id, lab.steps[i], `${lab.id} step ${i + 1}`, i)
    ok(tr7.labDone(lab.id), `${lab.id} done`, where7)
  }
  let b7 = deriveBadges(sim7.world)
  ok(b7.systemd === 'RUNNING' && b7.app === 'RUNNING' && b7.nginx === 'RUNNING', 'all-green delivery line after the lab', () => JSON.stringify(b7))
  ok(ciEdgeState(sim7.world, 'laptop', 'systemd') === 'live' && ciEdgeState(sim7.world, 'systemd', 'nginx') === 'live' && ciEdgeState(sim7.world, 'nginx', 'app') === 'live', 'all lines live after the lab')

  for (const inc of STAGE_7.chaosLabs) {
    tr7.inject(inc.id)
    b7 = deriveBadges(sim7.world)
    if (inc.id === 'chaos-7-1') ok(b7.systemd === 'CRASHED', 'chaos 7.1: the pipeline badge is red', () => JSON.stringify(b7))
    const steps = [...inc.diagnosticTrail, ...inc.exactFix]
    for (let i = 0; i < steps.length; i++) await play7(sim7.current.shell.id, steps[i], `${inc.id} step ${i + 1}`, i)
    ok(tr7.chaosDone(inc.id), `${inc.id} done`, where7)
  }
  await sim7.run(sim7.current.shell.id, 'gh run list'); ok(tr7.p.gate['gate-green'] === true, 'gate: a green run in the history', () => text7(sim7.current.shell.id, 8))
  await sim7.run(sim7.current.shell.id, 'curl -s http://shop.example.com/actuator/info'); ok(tr7.p.gate['gate-sha'] === true, 'gate: production shows its sha', () => text7(sim7.current.shell.id, 4))
  ok(!tr7.isComplete(), 'stage 7 incomplete before the quiz')
  ok(!tr7.submitQuiz([0, 0, 0, 0, 0]).passed, 'stage 7 wrong answers fail')
  ok(tr7.submitQuiz(STAGE_7.unlockGate.quiz.questions.map((q) => q.answerIndex)).passed, 'stage 7 right answers pass')
  ok(tr7.isComplete() && tr7.p.stageComplete, 'stage 7 complete', () => JSON.stringify(tr7.gateItems().filter((i) => !i.done)))
}

// =====================================================================================================================
// STAGE 8 ENGINE (Phase 8a): kubectl apply / get / describe / logs / rollout / scale / HPA over the cluster model. No Stage 8 content yet.
// =====================================================================================================================
{
  const s8 = new Simulator(PLAYGROUND_STAGE7, { stage: 8, key: 'devops:v1:sim:stage-8-engine', init: (w) => { w.state.stage = 8; const reg = ciOf(w).registry; for (const [tag, bugs] of [['1.0.0-baseline', []], ['1.0.1-b4c5d6e', []], ['1.0.0-slowboot', ['slowboot']]] as [string, string[]][]) reg[tag] = { tag, sha: `${tag.replace(/[^0-9a-f]/g, '0')}0000000000000000000000000000000000`.slice(0, 40), bugs, at: w.clock - 86400 }; reg['1.0.0-baseline'].sha = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678' } })
  const w8 = s8.world
  const L8 = s8.current.shell.id
  const o8 = async (line: string) => { await s8.run(L8, line); const ls = s8.tab(L8)!.lines; const i = [...ls].reverse().findIndex((l) => l.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((l) => l.s).join('\n')) }
  const file8 = (name: string, text: string) => { w8.fs.local[`/home/learner/shop-app/k8s/${name}`] = { type: 'file', mode: '644', owner: 'learner', size: text.length, content: text, mtime: w8.clock } }
  w8.fs.local['/home/learner/shop-app/k8s'] = { type: 'dir', mode: '755', owner: 'learner', size: 4096, mtime: w8.clock }
  file8('config.yaml', K8S_CONFIG); file8('secret.yaml', K8S_SECRET); file8('db.yaml', K8S_DB); file8('app.yaml', k8sApp()); file8('hpa.yaml', K8S_HPA); file8('ingress.yaml', K8S_INGRESS)

  let o = await o8('kubectl get pods'); ok(/No resources found/.test(o), 'an empty cluster has no pods', () => o)
  o = await o8('kubectl apply -f k8s/config.yaml'); ok(/configmap\/shop-config created/.test(o), 'apply: a ConfigMap is created', () => o)
  o = await o8('kubectl apply -f k8s/config.yaml'); ok(/configmap\/shop-config unchanged/.test(o), 'apply: the same file again is unchanged', () => o)
  o = await o8('kubectl apply -f k8s/secret.yaml'); ok(/secret\/shop-secret created/.test(o), 'apply: a Secret is created', () => o)
  o = await o8('kubectl get secret shop-secret -o yaml'); ok(/DB_PASSWORD: U2hvcFBhc3MxMjMh/.test(o), 'a Secret is stored as base64', () => o)
  o = await o8('kubectl apply -f k8s/db.yaml'); ok(/service\/db created/.test(o) && /statefulset\.apps\/db created/.test(o), 'apply: a file with two documents applies both', () => o)
  o = await o8('kubectl get pods'); ok(/db-0\s+0\/1\s+(Pending|ContainerCreating|Running)/.test(o), 'the database pod starts not ready', () => o)
  o = await o8('kubectl get pvc'); ok(/pgdata-db-0\s+Bound/.test(o), 'the StatefulSet created its own volume claim', () => o)
  await o8('sleep 15'); o = await o8('kubectl get pods'); ok(/db-0\s+1\/1\s+Running/.test(o), 'the database pod is Ready after a few seconds', () => o)
  o = await o8('kubectl apply -f k8s/app.yaml'); ok(/service\/shop-app created/.test(o) && /deployment\.apps\/shop-app created/.test(o), 'apply: the app Service and Deployment', () => o)
  o = await o8('kubectl get pods -w'); ok(/shop-app-\S+\s+0\/1\s+ContainerCreating/.test(o) && /shop-app-\S+\s+1\/1\s+Running/.test(o), 'get pods -w: pods move from ContainerCreating to 1/1 Running', () => o)
  o = await o8('kubectl get deploy'); ok(/shop-app\s+3\/3\s+3\s+3/.test(o), 'the Deployment is 3/3', () => o)
  o = await o8('kubectl describe svc shop-app'); ok(/Selector:\s+app=shop-app/.test(o) && (o.match(/:8080/g) ?? []).length === 3, 'the Service has three endpoints', () => o)
  await o8('kubectl port-forward svc/shop-app 8080:80'); o = await o8('curl -s localhost:8080/api/health'); ok(/"status":"UP"/.test(o), 'port-forward: the service answers through the pods', () => o)
  await o8('kubectl apply -f k8s/ingress.yaml'); o = await o8('curl -s http://shop.localtest.me/api/orders'); ok(/Asha|orders|customer/i.test(o), 'ingress: the host name routes to the service', () => o)
  o = await o8('curl -s http://shop.localtest.me/actuator/info'); ok(/a1b2c3d/.test(o), 'the pods run the baseline image (actuator/info sha)', () => o)
  // rollout
  o = await o8('kubectl set image deployment/shop-app app=registry.example.com/shop:1.0.1-b4c5d6e'); ok(/image updated/.test(o), 'set image starts a rollout', () => o)
  o = await o8('kubectl rollout status deployment/shop-app'); ok(/Waiting for deployment "shop-app" rollout to finish/.test(o) && /successfully rolled out/.test(o), 'rollout status narrates the rollout and finishes', () => o)
  o = await o8('kubectl get rs'); ok(/shop-app-\w+\s+3\s+3\s+3/.test(o) && /shop-app-\w+\s+0\s+0\s+0/.test(o), 'two ReplicaSets: the new one has 3, the old one 0', () => o)
  o = await o8('curl -s http://shop.localtest.me/actuator/info'); ok(!/a1b2c3d/.test(o) && /b4c5d6e|"sha"/.test(o), 'every pod now runs the new image', () => o)
  o = await o8('kubectl rollout history deployment/shop-app'); ok(/REVISION/.test(o) && /\n2\s/.test(o), 'rollout history lists two revisions', () => o)
  o = await o8('kubectl rollout undo deployment/shop-app'); ok(/rolled back/.test(o), 'rollout undo', () => o)
  await o8('kubectl rollout status deployment/shop-app'); o = await o8('curl -s http://shop.localtest.me/actuator/info'); ok(/a1b2c3d/.test(o), 'the rollback brought the old image back', () => o)
  // self-healing
  o = await o8('kubectl get pods'); const victim = /(shop-app-\S+)\s+1\/1/.exec(o)?.[1] ?? ''
  await o8(`kubectl delete pod ${victim}`); o = await o8('kubectl get pods'); ok(victim !== '' && !new RegExp(`${victim}\\s+1/1\\s+Running`).test(o) && /shop-app-\S+\s+0\/1/.test(o), 'deleting a pod: a replacement appears at once', () => o)
  await o8('sleep 40'); o = await o8('kubectl get deploy'); ok(/shop-app\s+3\/3/.test(o), 'the Deployment heals back to 3/3', () => o)
  // autoscaling
  await o8('kubectl apply -f k8s/hpa.yaml'); await o8('chaos-load start'); await o8('sleep 60')
  o = await o8('kubectl get hpa'); ok(/shop-app\s+Deployment\/shop-app\s+\d+%\/70%\s+3\s+10\s+(\d+)/.test(o) && Number(/\s(\d+)\s+\d+[sm]\s*$/m.exec(o)?.[1] ?? 0) > 3, 'the autoscaler adds pods under load', () => o)
  await o8('sleep 60'); o = await o8('kubectl get deploy'); ok(/shop-app\s+[4-9]\/[4-9]|shop-app\s+10\/10/.test(o), 'the extra pods become ready', () => o)
  await o8('chaos-load stop'); await o8('sleep 400'); o = await o8('kubectl get deploy'); ok(/shop-app\s+3\/3/.test(o) || /shop-app\s+[3-4]\/[3-4]/.test(o), 'after the load stops the autoscaler scales back down slowly', () => o)
  // Chaos 8.1: a typo in a Secret key
  file8('secret.yaml', K8S_SECRET_TYPO); await o8('kubectl apply -f k8s/secret.yaml'); await o8('kubectl rollout restart deployment/shop-app'); await o8('sleep 60')
  o = await o8('kubectl get pods'); ok(/shop-app-\S+\s+0\/1\s+(CrashLoopBackOff|Error)/.test(o), 'chaos 8.1: new pods crash (CrashLoopBackOff)', () => o)
  o = await o8('kubectl get deploy'); ok(/shop-app\s+3\/3/.test(o) === true || /shop-app\s+[0-3]\/3/.test(o), 'chaos 8.1: the old pods keep serving during the failed rollout', () => o)
  const bad = /(shop-app-\S+)\s+0\/1\s+CrashLoopBackOff/.exec(await o8('kubectl get pods'))?.[1] ?? ''
  o = await o8(`kubectl logs ${bad} --previous`); ok(/Required key 'DB_PASSWORD' not found/.test(o), 'chaos 8.1: --previous shows the missing key', () => o)
  o = await o8('kubectl get secret shop-secret -o yaml'); ok(/DB_PASSW0RD/.test(o), 'chaos 8.1: the Secret has the typo', () => o)
  file8('secret.yaml', K8S_SECRET); await o8('kubectl apply -f k8s/secret.yaml'); await o8('kubectl rollout restart deployment/shop-app'); o = await o8('kubectl rollout status deployment/shop-app'); ok(/successfully rolled out/.test(o), 'chaos 8.1 fixed: the rollout completes', () => o)
  // Chaos 8.2: wrong tag
  file8('app.yaml', k8sApp({ image: 'registry.example.com/shop:1.0.9-wrongtag' })); await o8('kubectl apply -f k8s/app.yaml'); await o8('sleep 30')
  o = await o8('kubectl get pods'); ok(/shop-app-\S+\s+0\/1\s+(ErrImagePull|ImagePullBackOff)/.test(o), 'chaos 8.2: a wrong tag gives ImagePullBackOff', () => o)
  o = await o8(`kubectl describe pod ${/(shop-app-\S+)\s+0\/1\s+(ErrImagePull|ImagePullBackOff)/.exec(o)?.[1] ?? 'x'}`); ok(/Failed to pull image/.test(o) && /not found/.test(o), 'chaos 8.2: describe shows the pull error', () => o)
  file8('app.yaml', k8sApp()); await o8('kubectl apply -f k8s/app.yaml'); o = await o8('kubectl rollout status deployment/shop-app'); ok(/successfully rolled out/.test(o), 'chaos 8.2 fixed: the right tag rolls out', () => o)
  // Chaos 8.3: too big a request
  file8('app.yaml', k8sApp({ cpu: '900m', replicas: 3 })); await o8('kubectl apply -f k8s/app.yaml'); await o8('sleep 90')
  o = await o8('kubectl get pods'); ok(/shop-app-\S+\s+0\/1\s+Pending/.test(o), 'chaos 8.3: a pod is Pending', () => o)
  o = await o8(`kubectl describe pod ${/(shop-app-\S+)\s+0\/1\s+Pending/.exec(o)?.[1] ?? 'x'}`); ok(/FailedScheduling/.test(o) && /Insufficient cpu/.test(o), 'chaos 8.3: describe says Insufficient cpu', () => o)
  file8('app.yaml', k8sApp({ cpu: '100m' })); await o8('kubectl apply -f k8s/app.yaml'); o = await o8('kubectl rollout status deployment/shop-app'); ok(/successfully rolled out/.test(o), 'chaos 8.3 fixed: smaller requests fit', () => o)
  // Chaos 8.4: an impatient liveness probe
  await o8('kubectl delete -f k8s/app.yaml'); file8('app.yaml', K8S_APP_IMPATIENT); await o8('kubectl apply -f k8s/app.yaml'); await o8('sleep 200')
  o = await o8('kubectl get pods'); ok(/shop-app-\S+\s+0\/1\s+\S+\s+[1-9]\d*/.test(o), 'chaos 8.4: pods restart over and over', () => o)
  o = await o8(`kubectl describe pod ${/(shop-app-\S+)\s/.exec(o)?.[1] ?? 'x'}`); ok(/Liveness probe failed/.test(o) && /Killing/.test(o), 'chaos 8.4: events show the liveness killing', () => o)
  file8('app.yaml', k8sApp({ image: 'registry.example.com/shop:1.0.0-slowboot' })); await o8('kubectl apply -f k8s/app.yaml'); o = await o8('kubectl rollout status deployment/shop-app'); ok(/successfully rolled out/.test(o), 'chaos 8.4 fixed: a startup probe gives the slow app time', () => o)
  // PVC with a missing storage class
  await o8('kubectl delete -f k8s/db.yaml'); await o8('kubectl delete pvc pgdata-db-0'); file8('db.yaml', K8S_DB_BAD_STORAGE); await o8('kubectl apply -f k8s/db.yaml'); await o8('sleep 20')
  o = await o8('kubectl get pvc'); ok(/pgdata-db-0\s+Pending\s+.*fast-ssd/.test(o), 'a claim for a missing storage class stays Pending', () => o)
  o = await o8('kubectl get pods'); ok(/db-0\s+0\/1\s+Pending/.test(o), 'and the pod waits for it', () => o)
  o = await o8('kubectl describe pvc pgdata-db-0'); ok(/storageclass\.storage\.k8s\.io "fast-ssd" not found/.test(o), 'describe pvc names the missing class', () => o)
  o = await o8('kubectl frobnicate'); ok(/unknown command/.test(o), 'an unknown kubectl command is reported', () => o)
}

// =====================================================================================================================
// STAGE 8 WORLD (Phase 8b): the empty cluster, derived facts, Kubernetes badges and the four incidents with their fixes.
// =====================================================================================================================
{
  const mk8 = (key: string, inject?: string) => {
    const s = new Simulator(PLAYGROUND_STAGE7, { stage: 8, key: `devops:v1:sim:stage-8w-${key}`, init: enterStage8 })
    if (inject) s.inject(inject)
    const L = s.current.shell.id
    const run = async (line: string) => { await s.run(L, line); const ls = s.tab(L)!.lines; const i = [...ls].reverse().findIndex((q) => q.t === 'cmd'); return stripAnsi(ls.slice(ls.length - i).map((q) => q.s).join('\n')) }
    const file = (name: string, text: string) => { s.world.fs.local[`/home/learner/shop-app/k8s/${name}`] = { type: 'file', mode: '644', owner: 'learner', size: text.length, content: text, mtime: s.world.clock } }
    return { s, run, file, d: () => s.world.x.d }
  }
  {
    const { s, run, d } = mk8('start')
    ok(s.world.state.stage === 8 && !!s.world.x.k8s && s.world.x.k8s.workloads.length === 0 && !s.world.x.docker, 'stage 8 start: an empty cluster, no containers')
    ok(d().k8sCm === false && d().k8sAppDesired === 0 && d().k8sHasIngress === false, 'stage 8 start: derived facts are empty')
    const b = deriveBadges(s.world); ok(b.app === 'PENDING' && b.db === 'PENDING' && b.nginx === 'PENDING' && b.laptop === 'RUNNING', 'stage 8 start: pending badges', () => JSON.stringify(b))
    let o = await run('kubectl get nodes'); ok(/learning-control-plane\s+Ready/.test(o) && /learning-worker\s+Ready/.test(o), 'stage 8 start: two ready nodes', () => o)
    o = await run('kubectl get pods'); ok(/No resources found/.test(o), 'stage 8 start: no pods', () => o)
  }
  {
    const { s, run, file, d } = mk8('secret', 'secretTypo()')
    let o = await run('kubectl get pods'); ok(/shop-app-\S+\s+0\/1\s+(CrashLoopBackOff|Error)/.test(o), 'chaos 8.1: a new pod is crashing', () => o)
    ok(d().k8sSecretHasDbPassword === false && d().k8sAppCrash! >= 1 && d().k8sAppReady! >= 1, 'chaos 8.1: derived facts (key missing, crashing pod, old pods still ready)', () => JSON.stringify({ a: d().k8sSecretKeys, b: d().k8sAppCrash, c: d().k8sAppReady }))
    const b0 = deriveBadges(s.world); ok(b0.app === 'CrashLoopBackOff', 'chaos 8.1: the app badge is CrashLoopBackOff', () => JSON.stringify(b0))
    const bad = /(shop-app-\S+)\s+0\/1\s+CrashLoopBackOff/.exec(o)?.[1] ?? ''
    o = await run(`kubectl logs ${bad} --previous`); ok(/Required key 'DB_PASSWORD' not found/.test(o), 'chaos 8.1: --previous names the missing key', () => o)
    o = await run('kubectl get secret shop-secret -o yaml'); ok(/DB_PASSW0RD/.test(o), 'chaos 8.1: the Secret shows the typo', () => o)
    file('secret.yaml', K8S_SECRET); await run('kubectl apply -f k8s/secret.yaml'); await run('kubectl rollout restart deployment/shop-app')
    o = await run('kubectl rollout status deployment/shop-app'); ok(/successfully rolled out/.test(o), 'chaos 8.1 fixed: the rollout completes', () => o)
    ok(d().k8sSecretHasDbPassword === true && d().k8sAppCrash === 0 && d().k8sRolloutDone === true && deriveBadges(s.world).app === 'RUNNING', 'chaos 8.1 fixed: derived facts and a green badge')
  }
  {
    const { s, run, file, d } = mk8('tag', 'wrongTag()')
    let o = await run('kubectl get pods'); ok(/shop-app-\S+\s+0\/1\s+(ErrImagePull|ImagePullBackOff)/.test(o), 'chaos 8.2: ImagePullBackOff', () => o)
    ok(d().k8sAppPullFail! >= 1 && d().k8sAppImage === '1.0.9-wrongtag' && deriveBadges(s.world).app === 'CRASHED', 'chaos 8.2: derived facts and a red badge')
    o = await run('kubectl get deploy'); ok(/shop-app\s+3\/3/.test(o), 'chaos 8.2: the old pods keep serving', () => o)
    const bad = /(shop-app-\S+)\s+0\/1\s+(ErrImagePull|ImagePullBackOff)/.exec(o + (await run('kubectl get pods')))?.[1] ?? ''
    o = await run(`kubectl describe pod ${bad}`); ok(/Failed to pull image "registry\.example\.com\/shop:1\.0\.9-wrongtag"/.test(o), 'chaos 8.2: describe names the image', () => o)
    file('app.yaml', k8sApp()); await run('kubectl apply -f k8s/app.yaml'); o = await run('kubectl rollout status deployment/shop-app'); ok(/successfully rolled out/.test(o), 'chaos 8.2 fixed: the right tag completes', () => o)
    ok(d().k8sAppImage === '1.0.0-baseline' && d().k8sAppPullFail === 0, 'chaos 8.2 fixed: derived facts')
  }
  {
    const { s, run, file, d } = mk8('cpu', 'pendingPods()')
    let o = await run('kubectl get pods'); ok(/shop-app-\S+\s+0\/1\s+Pending/.test(o), 'chaos 8.3: a pod is Pending', () => o)
    ok(d().k8sAppPending! >= 1 && d().k8sAppCpu === 900, 'chaos 8.3: derived facts (pending pod, 900m request)', () => JSON.stringify({ a: d().k8sAppPending, b: d().k8sAppCpu }))
    o = await run(`kubectl describe pod ${/(shop-app-\S+)\s+0\/1\s+Pending/.exec(o)?.[1] ?? 'x'}`); ok(/Insufficient cpu/.test(o), 'chaos 8.3: describe says Insufficient cpu', () => o)
    o = await run('kubectl get nodes'); ok(/Ready/.test(o), 'chaos 8.3: the nodes are fine', () => o)
    file('app.yaml', k8sApp({ cpu: '100m' })); await run('kubectl apply -f k8s/app.yaml'); o = await run('kubectl rollout status deployment/shop-app'); ok(/successfully rolled out/.test(o), 'chaos 8.3 fixed: smaller requests fit', () => o)
    ok(d().k8sAppPending === 0 && d().k8sAppReady === 3 && deriveBadges(s.world).app === 'RUNNING', 'chaos 8.3 fixed: three ready pods and a green badge')
  }
  {
    const { s, run, file, d } = mk8('probe', 'impatientProbe()')
    let o = await run('kubectl get pods'); ok(/shop-app-\S+\s+0\/1\s+\S+\s+[1-9]\d*/.test(o), 'chaos 8.4: pods restart', () => o)
    ok(d().k8sAppRestarts! >= 1 && d().k8sStartupProbe === false, 'chaos 8.4: derived facts (restarts, no startup probe)')
    o = await run(`kubectl describe pod ${/(shop-app-\S+)\s/.exec(o)?.[1] ?? 'x'}`); ok(/Liveness probe failed/.test(o) && /Killing/.test(o), 'chaos 8.4: the events show the liveness probe killing the pod', () => o)
    file('app.yaml', k8sApp({ image: 'registry.example.com/shop:1.0.0-slowboot' })); await run('kubectl apply -f k8s/app.yaml'); o = await run('kubectl rollout status deployment/shop-app'); ok(/successfully rolled out/.test(o), 'chaos 8.4 fixed: with a startup probe the slow app gets its time', () => o)
    ok(d().k8sStartupProbe === true && d().k8sRolloutDone === true, 'chaos 8.4 fixed: derived facts')
  }
}

// =====================================================================================================================
// STAGE 8 WALKTHROUGH (Phase 8c): every lab and chaos step from data/stage8.ts, through the real Simulator and Tracker.
// =====================================================================================================================
{
  const sim8 = new Simulator(PLAYGROUND_STAGE8, { stage: 8, key: 'devops:v1:sim:stage-8', init: enterStage8 })
  const tr8 = new Tracker(STAGE_8, sim8)
  const text8 = (id: number, n = 14) => stripAnsi(sim8.tab(id)!.lines.slice(-n).map((l) => (l.t === 'cmd' ? `${l.prompt}${l.s}` : l.s)).join('\n'))
  const where8 = () => { const c = tr8.current(); return c ? `   at ${c.ref.id} step ${c.index + 1}/${c.total}: ${c.step.instruction}\n   last output:\n${text8(sim8.current.shell.id, 18)}` : '   (no active step)' }
  ok(sim8.world.state.stage === 8 && !!sim8.world.x.k8s, 'stage 8 world starts with a cluster')

  // A learner copies a pod name from the list. Read it from the model, so that no extra command is typed.
  const podName = () => {
    const pods = sim8.world.x.k8s!.pods.filter((p) => p.name.startsWith('shop-app-') && p.phase !== 'Terminating')
    const bad = pods.find((p) => !p.node) ?? pods.find((p) => p.backoffUntil !== undefined) ?? pods.find((p) => p.reason === 'ErrImagePull' || p.reason === 'ImagePullBackOff') ?? pods.find((p) => p.restarts > 0)
    return (bad ?? pods[0])?.name ?? 'missing'
  }

  async function play8(tab: number, st: { command?: string; snippet?: { text: string }; instruction: string }, label: string, at: number) {
    const before = tr8.current()
    ok(!!before && before.index === at, `[s8] ${label}: the step is still open when the learner reaches it (not auto-completed)`, where8)
    if (st.snippet) {
      await sim8.run(tab, st.command!)
      ok(!!sim8.tab(tab)!.edit, `[s8] ${label}: ${st.command} opens the editor`, where8)
      const r = sim8.saveEditor(tab, st.snippet.text); ok(r.ok, `[s8] ${label}: saving works`, () => r.msg); sim8.closeEditor(tab)
    } else {
      await sim8.run(tab, st.command!.replace(/shop-app-<name[^>]*>/, podName()))
      if (sim8.tab(tab)?.hold) sim8.interrupt(tab)
    }
    const after = tr8.current()
    ok(!after || after.ref.id !== before?.ref.id || after.index > at, `[s8] ${label}: "${st.command}" should complete the step`, where8)
  }

  for (const lab of STAGE_8.labs) {
    tr8.focus({ kind: 'lab', id: lab.id })
    for (let i = 0; i < lab.steps.length; i++) await play8(sim8.current.shell.id, lab.steps[i], `${lab.id} step ${i + 1}`, i)
    ok(tr8.labDone(lab.id), `${lab.id} done`, where8)
  }
  const green = deriveBadges(sim8.world)
  ok(green.app === 'RUNNING' && green.db === 'RUNNING' && green.nginx === 'RUNNING', 'a healthy cluster after the lab', () => JSON.stringify(green))

  for (const inc of STAGE_8.chaosLabs) {
    tr8.inject(inc.id)
    ok(deriveBadges(sim8.world).app !== 'RUNNING', `${inc.id}: the map shows a problem`)
    const steps = [...inc.diagnosticTrail, ...inc.exactFix]
    for (let i = 0; i < steps.length; i++) await play8(sim8.current.shell.id, steps[i], `${inc.id} step ${i + 1}`, i)
    ok(tr8.chaosDone(inc.id), `${inc.id} done`, where8)
  }
  await sim8.run(sim8.current.shell.id, 'kubectl get pods'); ok(tr8.p.gate['gate-pods'] === true, 'gate: database and shop pods are 1/1', () => text8(sim8.current.shell.id, 8))
  await sim8.run(sim8.current.shell.id, 'curl -s http://shop.localtest.me/api/health'); ok(tr8.p.gate['gate-ingress'] === true, 'gate: the ingress answers UP', () => text8(sim8.current.shell.id, 4))
  ok(!tr8.isComplete(), 'stage 8 incomplete before the quiz')
  ok(!tr8.submitQuiz([0, 0, 0, 0, 0]).passed, 'stage 8 wrong answers fail')
  ok(tr8.submitQuiz(STAGE_8.unlockGate.quiz.questions.map((q) => q.answerIndex)).passed, 'stage 8 right answers pass')
  ok(tr8.isComplete() && tr8.p.stageComplete, 'stage 8 complete', () => JSON.stringify(tr8.gateItems().filter((i) => !i.done)))
}

// BREAK-FIX DRILLS: each is injected and played to the end through the real Simulator and Tracker, and never touches the gate.
{
  const { enterStage2: in2 } = await import('./stage2world')
  const { enterStage4: in4 } = await import('./stage4world')
  const { PLAYGROUND_STAGE2: pg2, STAGE_2: s2 } = await import('../data/stage2')
  const { PLAYGROUND_STAGE4: pg4, STAGE_4: s4 } = await import('../data/stage4')
  const { PLAYGROUND_STAGE1: pg1, STAGE_1: s1 } = await import('../data/stage1')
  devopsAccess.unlockAll = true   // drills are injected without playing the labs first
  for (const [n, base, pg, init] of [[1, s1, pg1, undefined], [2, s2, pg2, in2], [4, s4, pg4, in4]] as const) {
    for (const inc of DRILLS[n]) {
      const sim = new Simulator(pg, { stage: n, key: `drill:${inc.id}`, init })
      const tr = new Tracker(withDrills(base), sim)
      const tab = sim.current.shell.id
      const tail = () => stripAnsi(sim.tab(tab)!.lines.slice(-10).map((l) => (l.t === 'cmd' ? `${l.prompt}${l.s}` : l.s)).join('\n'))
      tr.inject(inc.id)
      const steps = [...inc.diagnosticTrail, ...inc.exactFix]
      for (let i = 0; i < steps.length; i++) {
        const st = steps[i]
        // log in (or out) as the instruction says, before the step's own command
        const onLaptop = st.instruction.startsWith('You are on your laptop')
        if (!onLaptop && !sim.tab(tab)!.shell.ssh) await sim.run(tab, 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10')
        ok(tr.current()?.index === i, `[drill] ${inc.id} step ${i + 1} is still open when reached`, tail)
        if (st.snippet) { await sim.run(tab, st.command!); const r = sim.saveEditor(tab, st.snippet.text); ok(r.ok, `[drill] ${inc.id} save`, () => r.msg); sim.closeEditor(tab) }
        else await sim.run(tab, st.command!)
        if (sim.tab(tab)!.shell.repl?.kind === 'password') await sim.run(tab, 'ShopPass123!')   // the learner types it at the prompt
        await sim.run(tab, 'sleep 15')
        ok(tr.chaosDone(inc.id) || (tr.current()?.index ?? 0) > i, `[drill] ${inc.id} step ${i + 1}: ${st.command}`, tail)
      }
      ok(tr.chaosDone(inc.id), `${inc.id} done`, tail)
      ok(!tr.gateItems().some((g) => g.id === inc.id), `${inc.id} is not part of the unlock gate`)
    }
  }
  devopsAccess.unlockAll = false
}

// ---------- Reset simulator starts the labs over but keeps what was earned
{
  const earned = { quiz: { ...tr.p.quiz }, stageComplete: tr.p.stageComplete }
  sim.reset(); tr.restartLabs()
  const c = tr.current()
  ok(c?.ref.id === STAGE_1.labs[0].id && c.index === 0 && !STAGE_1.labs.some((l) => tr.labDone(l.id)), 'reset returns to the first step of the first lab')
  ok(tr.p.quiz.passed === earned.quiz.passed && tr.p.stageComplete === earned.stageComplete, 'reset keeps the quiz result and completed-stage mark')
}

console.log(failures ? `\n${failures} of ${checks} checks FAILED` : `All ${checks} checks passed ✓`)
if (failures) throw new Error(`${failures} verification check(s) failed`)

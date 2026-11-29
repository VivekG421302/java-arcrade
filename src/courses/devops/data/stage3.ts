// Stage 3: Shell Scripting & Zero-Downtime Artifact Automation. Source: spec sections 3A-3D.
import type { ChaosIncident, CourseStage, InteractiveLab, PlaygroundSpec, TopologyNode } from '../types'
import { LOCAL_FS, REMOTE_FS } from './stage1'
import { validateStage } from './validate'

const SSH_RX = '^ssh\\s+(-i\\s+\\S+\\s+)?ubuntu@(203\\.0\\.113\\.10|shop\\.example\\.com)\\s*$'

// ---------- the files the learner writes (shown with a Copy button; the simplified nano accepts paste) ----------

export const DEPLOY_SH = `#!/usr/bin/env bash
set -euo pipefail   # conveyor belt safety: any broken step stops the whole line

APP_DIR=/opt/myapp
VERSION=\${1:?usage: deploy.sh <version>}
mkdir -p "$APP_DIR/releases/$VERSION" "$APP_DIR/shared/logs"

# 1. Copy artifact (idempotent: rsync won't re-copy unchanged bytes)
rsync -av "/tmp/upload/app.jar" "$APP_DIR/releases/$VERSION/app.jar"

# 2. Atomic track switch
ln -sfn "$APP_DIR/releases/$VERSION" "$APP_DIR/current"

# 3. Restart via the building manager
sudo systemctl restart springboot
sudo systemctl is-active --quiet springboot && echo "DEPLOY OK: $VERSION"

# 4. Smoke test
curl -fsS http://localhost/api/health | grep -q '"UP"' && echo "SMOKE TEST PASSED"
`

export const ROLLBACK_SH = `#!/usr/bin/env bash
set -euo pipefail

APP_DIR=/opt/myapp
VERSION=\${1:-v1}

# flip the sign back to an older track, then restart
ln -sfn "$APP_DIR/releases/$VERSION" "$APP_DIR/current"
sudo systemctl restart springboot
sudo systemctl is-active --quiet springboot && echo "ROLLBACK OK: $VERSION"
`

export const LOGROTATE_CONF = `/opt/myapp/shared/logs/*.log {
    weekly
    rotate 4
    compress
    missingok
    notifempty
    copytruncate
}
`

export const LOGROTATE_HARDENED = `/opt/myapp/shared/logs/*.log {
    daily
    maxsize 100M
    rotate 4
    compress
    missingok
    notifempty
    copytruncate
}
`

export const BACKUP_SH = `#!/usr/bin/env bash
# backup.sh: run by crontab at 02:00
TS=$(date +%Y%m%d-%H%M%S)
pg_dump -U shopuser -h localhost shopdb | gzip > /opt/myapp/shared/backups/shopdb-$TS.sql.gz
find /opt/myapp/shared/backups -name 'shopdb-*.sql.gz' -mtime +7 -delete
`

export const CRON_LINE = '0 2 * * * /opt/myapp/backup.sh >> /opt/myapp/shared/logs/backup.log 2>&1\n'

const BACKUP_FILE = '/opt/myapp/shared/backups/shopdb-20261123-020001.sql.gz'

// ---------- playground ----------
// Same topology shape as Stage 2 (the badges are derived per node id), with Stage 3 wording.

export const TOPOLOGY_NODES_3: TopologyNode[] = [
  { id: 'customer', name: 'Customer browser', kind: 'laptop', x: 10, y: 16, edges: [{ to: 'nginx', protocol: 'HTTPS', port: 443, label: 'HTTPS :443' }] },
  { id: 'nginx', name: 'Nginx front desk', kind: 'proxy', x: 43, y: 16, edges: [{ to: 'app', protocol: 'HTTP', port: 8080, label: 'proxy_pass :8080' }] },
  { id: 'app', name: 'Spring Boot (current/app.jar)', kind: 'app', x: 76, y: 16, edges: [{ to: 'db', protocol: 'JDBC', port: 5432, label: 'JDBC :5432' }] },
  { id: 'laptop', name: 'Your laptop', kind: 'laptop', x: 10, y: 74, edges: [{ to: 'systemd', protocol: 'SSH', port: 22, label: 'rsync / SSH :22' }] },
  { id: 'systemd', name: 'systemd + deploy.sh + cron', kind: 'ci', x: 43, y: 74, edges: [{ to: 'app', protocol: 'TCP', label: 'restarts' }] },
  { id: 'db', name: 'PostgreSQL :5432', kind: 'database', x: 76, y: 74, edges: [] },
]

export const PLAYGROUND_STAGE3: PlaygroundSpec = {
  layout: 'split-vertical',
  terminal: { shell: 'bash', supportedCommands: ['everything from Stages 1 and 2', 'bash', 'rsync', 'ln -sfn', 'readlink', 'chmod', 'crontab', 'logrotate', 'pg_dump', 'gzip', 'gunzip', 'du', 'df', 'find', 'nano'], filesystem: LOCAL_FS, remoteFilesystem: REMOTE_FS, editor: 'nano' },
  topology: { nodes: TOPOLOGY_NODES_3, showHealthBadges: true },
  rescueConsole: true,
}

// ---------- labs ----------

export const LABS_3: InteractiveLab[] = [
  {
    id: 'lab-3-1', title: 'Lab 3.1 — The conveyor belt: versioned releases and an idempotent deploy.sh', environment: 'terminal', estimatedMinutes: 20,
    objective: 'Stop uploading over the live jar. Put every build in its own releases/vN folder, flip a symlink to go live, and wrap the whole thing in a script that can be run twice with the same result. Then flip back.',
    steps: [
      { instruction: 'Log in to the server. This is the shop from Stage 2, now tidier: it already keeps its jar in a versioned folder.', command: 'ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10', validation: { kind: 'regex', pattern: SSH_RX }, hintAfterAttempts: 2, hintText: 'Same login as always: ssh -i ~/.ssh/deploy.pem ubuntu@203.0.113.10' },
      { instruction: 'Look at the factory floor. The sign called "current" is the railroad switch: see where it points.', command: 'ls -l /opt/myapp', expectedOutput: 'current -> releases/v1', validation: { kind: 'output-contains-all', args: ['current -> releases/v1'] }, hintAfterAttempts: 2, hintText: 'ls -l shows a symlink as name -> target. Look at /opt/myapp.' },
      { instruction: 'The new build is waiting at the loading dock. Check that it is there.', command: 'ls -l /tmp/upload', expectedOutput: 'app.jar', validation: { kind: 'output-contains-all', args: ['app.jar'] }, hintAfterAttempts: 2, hintText: 'ls -l /tmp/upload' },
      { instruction: 'Write the conveyor belt: one script that copies the build into a new release folder, flips the sign, restarts the service and checks it is alive. Paste it, Ctrl+O, Ctrl+X.', command: 'nano /opt/myapp/deploy.sh', snippet: { title: '/opt/myapp/deploy.sh', text: DEPLOY_SH }, validation: { kind: 'state-equals', pattern: 'x.d.deployScript', expected: 'ok' }, hintAfterAttempts: 2, hintText: 'Paste the whole snippet. It must contain rsync, ln -sfn and systemctl restart springboot.' },
      { instruction: 'A text file is not a program until it has the execute bit. Give it one.', command: 'chmod +x /opt/myapp/deploy.sh', validation: { kind: 'state-equals', pattern: 'x.d.deployExec', expected: true }, hintAfterAttempts: 2, hintText: 'chmod +x FILE. Without it, ./deploy.sh answers "Permission denied".' },
      { instruction: 'Press the green button: deploy build v2.', command: 'cd /opt/myapp && ./deploy.sh v2', expectedOutput: 'DEPLOY OK: v2 / SMOKE TEST PASSED', validation: { kind: 'output-contains-all', args: ['DEPLOY OK: v2', 'SMOKE TEST PASSED'] }, hintAfterAttempts: 2, hintText: 'From /opt/myapp: ./deploy.sh v2. The version is the first argument ($1 inside the script).' },
      { instruction: 'Check where the railroad switch points now.', command: 'ls -l /opt/myapp/current', expectedOutput: 'current -> .../releases/v2', validation: { kind: 'output-contains-all', args: ['current ->', 'releases/v2'] }, hintAfterAttempts: 2, hintText: 'ls -l /opt/myapp/current' },
      { instruction: 'Press the button again with the same version. A conveyor belt gives the same result every time: notice that rsync lists no files this time, because nothing changed.', command: './deploy.sh v2', expectedOutput: 'DEPLOY OK: v2', validation: { kind: 'output-contains-all', args: ['DEPLOY OK: v2', 'SMOKE TEST PASSED'] }, hintAfterAttempts: 2, hintText: './deploy.sh v2 again. Idempotent means safe to repeat.' },
      { instruction: 'Both tracks are still there. This is your rollback runway.', command: 'ls -l /opt/myapp/releases/', validation: { kind: 'output-contains-all', args: ['v1', 'v2'] }, hintAfterAttempts: 2, hintText: 'ls -l /opt/myapp/releases/' },
      { instruction: 'Write the undo button: a script that flips the sign back to an older release.', command: 'nano /opt/myapp/rollback.sh', snippet: { title: '/opt/myapp/rollback.sh', text: ROLLBACK_SH }, validation: { kind: 'state-equals', pattern: 'x.d.rollbackScript', expected: 'ok' }, hintAfterAttempts: 2, hintText: 'Paste the snippet. It takes an optional version (default v1).' },
      { instruction: 'Make it executable.', command: 'chmod +x /opt/myapp/rollback.sh', validation: { kind: 'state-equals', pattern: 'x.d.rollbackExec', expected: true }, hintAfterAttempts: 2, hintText: 'chmod +x /opt/myapp/rollback.sh' },
      { instruction: 'Something is wrong with v2 (pretend). Press the undo button.', command: './rollback.sh', expectedOutput: 'ROLLBACK OK: v1', validation: { kind: 'output-contains-all', args: ['ROLLBACK OK: v1'] }, hintAfterAttempts: 2, hintText: './rollback.sh (from /opt/myapp). No arguments means v1.' },
      { instruction: 'Prove the switch moved back. readlink prints just where a symlink points.', command: 'readlink /opt/myapp/current', expectedOutput: '/opt/myapp/releases/v1', validation: { kind: 'output-contains-all', args: ['releases/v1'] }, hintAfterAttempts: 2, hintText: 'readlink /opt/myapp/current' },
    ],
  },
  {
    id: 'lab-3-2', title: 'Lab 3.2 — logrotate: the factory\'s recycling program', environment: 'terminal', estimatedMinutes: 8,
    objective: 'Teach the server to compress old log notebooks and shred the oldest, so the shelf never overflows. Rehearse first with a dry run.',
    steps: [
      { instruction: 'Write the recycling rules for the app\'s logs (weekly, keep four, compress). The file lives in /etc, so use sudo.', command: 'sudo nano /etc/logrotate.d/shop', snippet: { title: '/etc/logrotate.d/shop', text: LOGROTATE_CONF }, validation: { kind: 'state-equals', pattern: 'x.d.logrotateConf', expected: 'ok' }, hintAfterAttempts: 2, hintText: 'Paste the whole block: the path pattern, then the directives inside braces.' },
      { instruction: 'Rehearse. -d is a dry run: it prints the plan and changes nothing.', command: 'sudo logrotate -d /etc/logrotate.d/shop', expectedOutput: 'rotating pattern: ... log needs rotating', validation: { kind: 'output-contains-all', args: ['rotating pattern', 'app.log'] }, hintAfterAttempts: 2, hintText: 'sudo logrotate -d <config file>' },
      { instruction: 'Do not wait until Sunday. Force a rotation right now.', command: 'sudo logrotate -f /etc/logrotate.d/shop', validation: { kind: 'regex', pattern: '^sudo\\s+logrotate\\s+-f\\s+/etc/logrotate\\.d/shop\\s*$' }, hintAfterAttempts: 2, hintText: 'sudo logrotate -f <config file>. -f means force.' },
      { instruction: 'Look at the shelf. The old notebook is now a compressed archive and the live one starts empty.', command: 'ls -l /opt/myapp/shared/logs/', expectedOutput: 'app.log.1.gz', validation: { kind: 'output-contains-all', args: ['app.log.1.gz'] }, hintAfterAttempts: 2, hintText: 'ls -l /opt/myapp/shared/logs/' },
    ],
  },
  {
    id: 'lab-3-3', title: 'Lab 3.3 — Automated backups: the nightly photocopy guard', environment: 'terminal', estimatedMinutes: 10,
    objective: 'Write a backup script, test it by hand, and hand it to cron so a compressed copy of the database lands in the safe every night at 02:00.',
    steps: [
      { instruction: 'Write the night guard\'s checklist: dump the database, compress it with a timestamp in the name, and shred copies older than a week.', command: 'nano /opt/myapp/backup.sh', snippet: { title: '/opt/myapp/backup.sh', text: BACKUP_SH }, validation: { kind: 'state-equals', pattern: 'x.d.backupScript', expected: 'ok' }, hintAfterAttempts: 2, hintText: 'Paste the snippet. It pipes pg_dump into gzip.' },
      { instruction: 'Make it executable.', command: 'chmod +x /opt/myapp/backup.sh', validation: { kind: 'state-equals', pattern: 'x.d.backupExec', expected: true }, hintAfterAttempts: 2, hintText: 'chmod +x /opt/myapp/backup.sh' },
      { instruction: 'Test by hand before you trust the night guard with it.', command: '/opt/myapp/backup.sh', validation: { kind: 'state-equals', pattern: 'x.d.backupCount', expected: 2 }, hintAfterAttempts: 2, hintText: 'Run it with its full path: /opt/myapp/backup.sh. There is already one backup from last night, so you should end up with two.' },
      { instruction: 'Look in the safe. The file name carries the date and time.', command: 'ls -lh /opt/myapp/shared/backups/', expectedOutput: 'shopdb-2026....sql.gz', validation: { kind: 'output-contains-all', args: ['shopdb-', '.sql.gz'] }, hintAfterAttempts: 2, hintText: 'ls -lh /opt/myapp/shared/backups/' },
      { instruction: 'Now hire the night guard: open your personal crontab and add one line (minute 0, hour 2, every day).', command: 'crontab -e', snippet: { title: 'crontab', text: CRON_LINE }, validation: { kind: 'state-equals', pattern: 'x.d.cronInstalled', expected: true }, hintAfterAttempts: 2, hintText: 'crontab -e opens the editor. Paste the line, Ctrl+O, Ctrl+X. A bad schedule is refused, so count the five time fields.' },
      { instruction: 'Read back the schedule.', command: 'crontab -l', expectedOutput: '0 2 * * * /opt/myapp/backup.sh ...', validation: { kind: 'output-contains-all', args: ['0 2 * * *', 'backup.sh'] }, hintAfterAttempts: 2, hintText: 'crontab -l lists your jobs.' },
      { instruction: 'Do not wait a real day. The simulated clock jumps when you sleep: skip 24 hours.', command: 'sleep 86400', validation: { kind: 'regex', pattern: '^sleep\\s+\\d{5,}\\s*$' }, hintAfterAttempts: 2, hintText: 'sleep 86400 waits one day (instantly, here). Cron runs the jobs that came due while time passed.' },
      { instruction: 'Look in the safe again. A new dump from 02:00 should be there.', command: 'ls /opt/myapp/shared/backups/', expectedOutput: 'shopdb-20261125-0200...', validation: { kind: 'output-contains-all', args: ['20261125'] }, hintAfterAttempts: 2, hintText: 'ls /opt/myapp/shared/backups/. The date in the name is the next day.' },
      { instruction: 'Cron signs a guest book every time it runs a job. Find its entry.', command: 'grep CRON /var/log/syslog | tail -2', expectedOutput: '(ubuntu) CMD (/opt/myapp/backup.sh ...)', validation: { kind: 'output-contains-all', args: ['CRON', 'backup.sh'] }, hintAfterAttempts: 2, hintText: 'grep CRON /var/log/syslog | tail -2' },
    ],
  },
  {
    id: 'lab-3-4', title: 'Lab 3.4 — Disaster recovery drill: rebuild from the photocopy', environment: 'terminal', estimatedMinutes: 10,
    objective: 'A backup you have never restored is a hope, not a backup. Rebuild the orders table into a scratch database and check the numbers match.',
    steps: [
      { instruction: 'Create an empty scratch database to rebuild into. Never practise on production.', command: 'sudo -u postgres psql -c "CREATE DATABASE shopdb_restore OWNER shopuser;"', expectedOutput: 'CREATE DATABASE', validation: { kind: 'output-contains-all', args: ['CREATE DATABASE'] }, hintAfterAttempts: 2, hintText: 'You are the ubuntu user, so run psql as the postgres user: sudo -u postgres psql -c "..."' },
      { instruction: 'Unwrap last night\'s photocopy (gunzip -c prints it) and feed it straight into the scratch database.', command: `gunzip -c ${BACKUP_FILE} | psql -U shopuser -h localhost -d shopdb_restore`, expectedOutput: 'CREATE TABLE ... COPY 3', validation: { kind: 'output-contains-all', args: ['CREATE TABLE', 'COPY 3'] }, hintAfterAttempts: 2, hintText: `The pipe | sends the unzipped text into psql. The file is ${BACKUP_FILE}` },
      { instruction: 'Count the rebuilt orders.', command: 'psql -U shopuser -h localhost -d shopdb_restore -c "SELECT COUNT(*) FROM orders;"', expectedOutput: 'count 3', validation: { kind: 'output-contains-all', args: ['count', '3'] }, hintAfterAttempts: 2, hintText: 'psql -U shopuser -h localhost -d shopdb_restore -c "SELECT COUNT(*) FROM orders;"' },
      { instruction: 'Count the same table in production. The two numbers must match.', command: 'psql -U shopuser -h localhost -d shopdb -c "SELECT COUNT(*) FROM orders;"', expectedOutput: 'count 3', validation: { kind: 'output-contains-all', args: ['count', '3'] }, hintAfterAttempts: 2, hintText: 'Same query, but -d shopdb.' },
    ],
  },
]

// ---------- chaos labs ----------

export const CHAOS_3: ChaosIncident[] = [
  {
    id: 'chaos-3-1', title: 'The Recycling Program Never Ran', injectionScript: 'diskFull()',
    symptom: 'Deploys fail: "rsync: write failed ... No space left on device". df -h shows / at 100%. The app may even crash writing its own logs.',
    imagineAnalogy: 'The factory\'s waste shelf overflowed because the recycling truck (logrotate) was never scheduled. New boxes cannot be unloaded.',
    diagnosticTrail: [
      { instruction: 'On the server, check how full the shelf is.', command: 'df -h', validation: { kind: 'output-contains-all', args: ['100%'] }, hintAfterAttempts: 2, hintText: 'df -h shows disk use per mount. Look at the line for /.' },
      { instruction: 'Find what is eating the space. First the log notebooks.', command: 'du -sh /opt/myapp/shared/logs/*', validation: { kind: 'output-contains-all', args: ['app.log'] }, hintAfterAttempts: 2, hintText: 'du -sh PATH/* prints the size of every item in a folder.' },
      { instruction: 'Now the old release folders.', command: 'du -sh /opt/myapp/releases/*', validation: { kind: 'output-contains-all', args: ['v1', 'v2', 'v3'] }, hintAfterAttempts: 2, hintText: 'du -sh /opt/myapp/releases/*' },
    ],
    exactFix: [
      { instruction: 'Write the recycling rules, this time with a size cap and a daily check so it can never grow like that again.', command: 'sudo nano /etc/logrotate.d/shop', snippet: { title: '/etc/logrotate.d/shop', text: LOGROTATE_HARDENED }, validation: { kind: 'state-equals', pattern: 'x.d.logrotateHardened', expected: true }, hintAfterAttempts: 2, hintText: 'Paste the snippet: daily and maxsize 100M are the two new lines.' },
      { instruction: 'Send the recycling truck now.', command: 'sudo logrotate -f /etc/logrotate.d/shop', validation: { kind: 'regex', pattern: '^sudo\\s+logrotate\\s+-f\\s+/etc/logrotate\\.d/shop\\s*$' }, hintAfterAttempts: 2, hintText: 'sudo logrotate -f /etc/logrotate.d/shop' },
      { instruction: 'Before deleting any release, confirm which one is live.', command: 'readlink /opt/myapp/current', validation: { kind: 'output-contains-all', args: ['releases/v3'] }, hintAfterAttempts: 2, hintText: 'readlink /opt/myapp/current. Never delete the release the sign points at.' },
      { instruction: 'Shred the oldest release, which nothing points at.', command: 'rm -rf /opt/myapp/releases/v1', validation: { kind: 'regex', pattern: '^(sudo\\s+)?rm\\s+-rf?\\s+/opt/myapp/releases/v1/?\\s*$' }, hintAfterAttempts: 2, hintText: 'rm -rf /opt/myapp/releases/v1' },
      { instruction: 'Check the shelf again. It should be under 70%.', command: 'df -h', validation: { kind: 'state-equals', pattern: 'x.d.diskUnder70', expected: true }, hintAfterAttempts: 2, hintText: 'df -h. If it is still high, check that logrotate -f actually ran.' },
    ],
    lesson: 'A disk fills silently. Rotate logs on a schedule with a size cap, keep only a few old releases, and when the disk is full find the biggest thing first (df -h, then du -sh).',
    relatedScenarios: ['BF-21', 'BF-24'],
  },
  {
    id: 'chaos-3-2', title: 'The Sign Points to a Demolished Track', injectionScript: 'demolishedTrack()',
    symptom: 'The shop is down. systemctl status shows the service failing, and the log says "Unable to access jarfile /opt/myapp/current/app.jar".',
    imagineAnalogy: 'Someone demolished old track v1 and repainted the ground, but the railroad sign still says "current to v1". The next train derails into a hole in the ground.',
    diagnosticTrail: [
      { instruction: 'Read the service logbook.', command: 'journalctl -u springboot -n 10 --no-pager', validation: { kind: 'output-contains-all', args: ['Unable to access jarfile'] }, hintAfterAttempts: 2, hintText: 'journalctl -u springboot -n 10 --no-pager' },
      { instruction: 'Look at the railroad sign.', command: 'ls -l /opt/myapp/current', validation: { kind: 'output-contains-all', args: ['current ->', 'releases/v1'] }, hintAfterAttempts: 2, hintText: 'ls -l /opt/myapp/current. A symlink whose target is missing is called dangling.' },
      { instruction: 'Which tracks still exist?', command: 'ls /opt/myapp/releases/', validation: { kind: 'output-contains-all', args: ['v2'] }, hintAfterAttempts: 2, hintText: 'ls /opt/myapp/releases/. v1 is gone, v2 survived.' },
    ],
    exactFix: [
      { instruction: 'Point the sign at a track that exists (the rollback mindset).', command: 'ln -sfn /opt/myapp/releases/v2 /opt/myapp/current', validation: { kind: 'state-equals', pattern: 'x.d.currentTarget', expected: 'v2' }, hintAfterAttempts: 2, hintText: 'ln -sfn TARGET LINKNAME replaces a symlink in one step.' },
      { instruction: 'Restart the service so it looks for the jar again.', command: 'sudo systemctl restart springboot', validation: { kind: 'regex', pattern: '^sudo\\s+systemctl\\s+restart\\s+springboot\\s*$' }, hintAfterAttempts: 2, hintText: 'sudo systemctl restart springboot' },
      { instruction: 'Confirm the shop answers.', command: 'curl -s http://localhost/api/health', validation: { kind: 'output-contains-all', args: ['"status":"UP"'] }, hintAfterAttempts: 2, hintText: 'curl -s http://localhost/api/health. If it says 502, wait a few seconds and retry.' },
    ],
    lesson: 'Never delete a release that current still points at. Make deploy.sh clean up old releases only after the smoke test passes, and keep the previous release for rollback.',
    relatedScenarios: ['BF-22', 'BF-28'],
  },
  {
    id: 'chaos-3-3', title: 'The Stockroom Inventory Got Corrupted', injectionScript: 'droppedOrders()',
    symptom: 'Orders pages fail. Querying the table says: relation "orders" does not exist. A trainee ran DROP TABLE orders on the production database.',
    imagineAnalogy: 'A fire damaged tonight\'s stock, but last night\'s photocopy in the fireproof safe is intact.',
    diagnosticTrail: [
      { instruction: 'See the damage.', command: 'psql -U shopuser -h localhost -d shopdb -c "SELECT COUNT(*) FROM orders;"', validation: { kind: 'output-contains-all', args: ['does not exist'] }, hintAfterAttempts: 2, hintText: 'psql -U shopuser -h localhost -d shopdb -c "SELECT COUNT(*) FROM orders;"' },
      { instruction: 'Find the newest good backup in the safe.', command: 'ls -lt /opt/myapp/shared/backups/ | head -3', validation: { kind: 'output-contains-all', args: ['shopdb-20261123'] }, hintAfterAttempts: 2, hintText: 'ls -lt sorts by time, newest first.' },
      { instruction: 'Read the manifest: how many orders should come back?', command: 'cat /opt/myapp/shared/backups/MANIFEST.txt', validation: { kind: 'output-contains-all', args: ['orders=3'] }, hintAfterAttempts: 2, hintText: 'cat /opt/myapp/shared/backups/MANIFEST.txt' },
    ],
    exactFix: [
      { instruction: 'Keep the evidence first: dump the broken state to a .corrupt file for forensics.', command: 'pg_dump -U shopuser -h localhost shopdb > /opt/myapp/shared/backups/shopdb-broken.corrupt', validation: { kind: 'file-exists', args: ['/opt/myapp/shared/backups/shopdb-broken.corrupt', 'remote'] }, hintAfterAttempts: 2, hintText: 'pg_dump writes to the screen; > sends it into a file.' },
      { instruction: 'Never overwrite production blindly: rebuild into a scratch database first.', command: 'sudo -u postgres psql -c "CREATE DATABASE scratch OWNER shopuser;"', validation: { kind: 'output-contains-all', args: ['CREATE DATABASE'] }, hintAfterAttempts: 2, hintText: 'sudo -u postgres psql -c "CREATE DATABASE scratch OWNER shopuser;"' },
      { instruction: 'Restore last night\'s photocopy into scratch and check it.', command: `gunzip -c ${BACKUP_FILE} | psql -U shopuser -h localhost -d scratch`, validation: { kind: 'output-contains-all', args: ['COPY 3'] }, hintAfterAttempts: 2, hintText: `gunzip -c ${BACKUP_FILE} | psql -U shopuser -h localhost -d scratch` },
      { instruction: 'The scratch copy looks right (3 orders, as the manifest says). Now restore into production.', command: `gunzip -c ${BACKUP_FILE} | psql -U shopuser -h localhost -d shopdb`, validation: { kind: 'output-contains-all', args: ['CREATE TABLE', 'COPY 3'] }, hintAfterAttempts: 2, hintText: 'Same command, with -d shopdb.' },
      { instruction: 'Validate: the count must match the manifest.', command: 'psql -U shopuser -h localhost -d shopdb -c "SELECT COUNT(*) FROM orders;"', validation: { kind: 'output-contains-all', args: ['count', '3'] }, hintAfterAttempts: 2, hintText: 'psql -U shopuser -h localhost -d shopdb -c "SELECT COUNT(*) FROM orders;"' },
    ],
    lesson: 'Backups are only real when restored. Keep a copy of the broken state, rebuild into a scratch database, check the row counts against the manifest, and only then restore into production.',
    relatedScenarios: ['BF-25', 'BF-29'],
  },
]

// ---------- the stage ----------

export const STAGE_3: CourseStage = {
  id: 'stage-3-shell-automation', number: 3, title: 'Shell Scripting & Zero-Downtime Artifact Automation', eraName: 'The Conveyor Belt & Railroad Switch',
  imagineCard: {
    headline: 'The Conveyor Belt and the Railroad Switch',
    analogy: [
      'Imagine your shop is now a busy factory.',
      'deploy.sh is the conveyor belt. One worker presses a single green button, and the belt carries the new goods (the jar) from the loading dock, stamps them with a version number (releases/v7/app.jar) and flips the factory sign. Every step is identical, every time, no matter who presses the button.',
      'The symlink current -> releases/vN is the railroad track switch. Trains (customer traffic) always arrive at the sign marked "current". To change tracks, the foreman moves the sign instantly, and the very next train rides the new rails. The old track stays intact, so rolling back means flipping the sign back.',
      'logrotate is the factory\'s recycling program. Old log notebooks are compressed into neat archives and the oldest are shredded, so the shelf never overflows.',
      'crontab plus pg_dump is the nightly security guard who photocopies the stockroom inventory and locks the copy in a fireproof safe. If the stockroom burns down, you rebuild from last night\'s photocopy.',
    ].join('\n\n'),
    mappingTable: {
      id: 'stage3-imagine-map', title: 'The factory, translated', columns: ['Concept', 'In the Analogy'],
      rows: [
        ['deploy.sh', 'The conveyor belt and its one green button'],
        ['releases/v1, v2, v3', 'Separate railroad tracks, one per build'],
        ['current -> releases/vN', 'The railroad switch sign (moving it is instant)'],
        ['rollback.sh', 'Flipping the sign back to an older track'],
        ['rsync', 'A conveyor that only moves boxes that changed'],
        ['logrotate', 'The recycling program for old log notebooks'],
        ['crontab', 'The night guard\'s schedule'],
        ['pg_dump | gzip', 'The nightly photocopy locked in a fireproof safe'],
        ['A restore drill', 'Checking the photocopy is readable before the fire'],
      ],
    },
    illustrationPrompt: 'Warm flat illustration of a small factory floor. A conveyor belt carries a labelled box (v7) toward a railroad switch whose signpost reads "current". Two side tracks hold older boxes (v5, v6). A recycling bin full of neatly bundled notebooks sits in the corner, and a night guard with a flashlight photocopies a ledger and drops the copy into a fireproof safe. Pastel, friendly, no text other than the version labels and the word current.',
  },
  architectureFlow: [
    {
      id: 'stage-3-layout', kind: 'ascii', title: 'Stage 3 layout on the server', caption: 'Every build lives in its own folder. The word "current" is just a signpost.',
      asciiArt: `/opt/myapp/
├── releases/
│   ├── v1/app.jar   v1/application.properties
│   ├── v2/app.jar
│   └── v3/app.jar   ←── new artifact lands here (rsync)
├── current ──symlink──▶ releases/v3     ←── track switch!
├── shared/
│   ├── logs/app.log  (logrotate: keep 4)
│   └── backups/shopdb-20261123.sql.gz   (cron pg_dump 02:00 daily)
└── deploy.sh  backup.sh  rollback.sh`,
    },
    {
      id: 'stage-3-mermaid', kind: 'mermaid-flowchart', title: 'Stage 3 as a flowchart',
      mermaidCode: `flowchart LR
    DEV[Dev laptop<br/>mvn package] -- "rsync releases/v4/" --> REL[releases/v4]
    OPS[Ops runs ./deploy.sh v4] -- "ln -sfn releases/v4 current<br/>(atomic switch)" --> CUR[current]
    CUR -- "systemctl restart springboot<br/>ExecStart points at current/app.jar" --> JVM[Spring Boot]
    CRON[crontab 02:00] -- "pg_dump | gzip" --> BK[backups/]
    JVM -- "JDBC" --> DB[(PostgreSQL)]`,
      asciiArt: `laptop ──rsync──▶ releases/v4 ◀── ./deploy.sh v4 ──ln -sfn──▶ current ──▶ systemctl restart ──▶ Spring Boot ──▶ PostgreSQL
cron 02:00 ──pg_dump | gzip──▶ shared/backups/`,
    },
    {
      id: 'stage-3-before-after', kind: 'before-after-diff', title: 'What changed since Stage 2', caption: 'Each box on the right fixes a pain from Stage 2.',
      beforeAscii: `BEFORE (Stage 2)
┌─────────────────────────────┐
│ upload over the live jar    │
│ 20 commands per deploy      │
│ no log rotation (disk full) │
│ no backups                  │
└─────────────────────────────┘`,
      afterAscii: `AFTER (Stage 3)
┌───────────────────────────────────┐
│ releases/vN + current symlink     │
│ ./deploy.sh vN (idempotent)       │
│ ./rollback.sh (flip the sign)     │
│ logrotate + nightly cron backups  │
└───────────────────────────────────┘`,
    },
  ],
  labs: LABS_3,
  extraTables: [
    {
      id: 'stage3-command-map', title: 'The Stage 3 toolbox in plain English', columns: ['Command', 'What it does', 'Trap'],
      rows: [
        ['set -euo pipefail', 'Stop the script at the first failure, on unset variables, and on a failure inside a pipe.', 'Without it a script keeps going after an error and can do damage.'],
        ['ln -sfn TARGET LINK', 'Move a symlink in one step.', 'Without -n, a link to a folder gets a new link created INSIDE that folder.'],
        ['mv -T new current', 'Replace a symlink atomically (the zero-downtime trick).', 'mv new current moves new INTO the folder current points at.'],
        ['readlink PATH', 'Print where a symlink points.', 'Prints nothing if PATH is not a link.'],
        ['rsync -av SRC DEST', 'Copy only what changed.', 'A trailing slash on SRC means "the contents of", not the folder itself.'],
        ['chmod +x script.sh', 'Make a text file runnable.', 'Without it: Permission denied. bash script.sh works without it.'],
        ['crontab -e / -l', 'Edit / list your scheduled jobs.', 'Cron has a bare environment: use full paths and a password file.'],
        ['logrotate -d / -f', 'Dry-run / force the rotation.', 'Needs sudo for the real run.'],
        ['pg_dump DB | gzip > file.gz', 'A compressed copy of the database.', 'It is not a backup until you have restored it once.'],
        ['df -h, du -sh PATH/*', 'How full is the disk, and what filled it.', 'Look at df first, then drill down with du.'],
      ],
    },
  ],
  chaosLabs: CHAOS_3,
  painPointTable: {
    id: 'stage3-pain', title: 'Pain points that unlock Stage 4', columns: ['#', 'Pain', 'Root Cause', 'Why Stage 3 Still Isn\'t Enough'],
    rows: [
      ['P3.1', '"Works on my laptop (Java 21 + glibc 2.35), crashes on server (Java 17 + glibc 2.31): NoSuchMethodError / GLIBC_2.34 not found."', 'Runtime environment = whatever is installed on that specific box.', 'No environment packaging.'],
      ['P3.2', 'Two apps on one server need different Java/Postgres versions: dependency hell.', 'Shared host OS is the unit of deployment.', 'No isolation.'],
      ['P3.3', '"It runs on the server but I can\'t reproduce it locally": a new developer takes two days to set up.', 'Setup is tribal knowledge plus wiki pages.', 'No portable, versioned environment.'],
      ['P3.4', 'The onboarding doc says "install Java, Postgres, Nginx, edit 4 configs": every new machine is a snowflake.', 'Environment is not an artifact.', 'No immutable infrastructure.'],
    ],
  },
  cheatSheet: {
    id: 'stage3-cheatsheet', title: 'Stage 3 cheat sheet: files and habits', columns: ['Item', 'What it is (plain English)', 'Where you see it', 'Trap'],
    rows: [
      ['/opt/myapp/releases/vN/', 'One folder per build.', 'ls /opt/myapp/releases/', 'Never delete the one current points at.'],
      ['/opt/myapp/current', 'The railroad switch sign (a symlink).', 'ls -l /opt/myapp/current', 'A dangling link means the service cannot find its jar.'],
      ['deploy.sh / rollback.sh', 'The conveyor belt and the undo button.', '/opt/myapp/', 'Needs chmod +x; the version is $1.'],
      ['/etc/logrotate.d/shop', 'The recycling rules.', 'sudo logrotate -d /etc/logrotate.d/shop', 'Add maxsize and daily so a log can never grow unchecked.'],
      ['/opt/myapp/shared/backups/', 'The fireproof safe.', 'ls -lt /opt/myapp/shared/backups/', 'Practise restoring into a scratch database.'],
      ['crontab (0 2 * * *)', 'Minute hour day month weekday, then the command.', 'crontab -l, grep CRON /var/log/syslog', 'Cron has a bare environment; ~/.pgpass supplies the password.'],
      ['~/.pgpass (mode 600)', 'The sealed envelope with the database password for scripts.', 'pg_dump without a prompt', 'Wrong mode and it is ignored.'],
      ['df -h and du -sh', 'How full, and what filled it.', 'Disk-full emergencies', 'Free space is also needed to deploy.'],
    ],
  },
  unlockGate: {
    description: 'To open Stage 4: finish all four labs, reproduce and fix Chaos 3.2 (the dangling sign), pass the quiz, and show that the shop answers while the sign points at a real release.',
    requiredLabIds: LABS_3.map((l) => l.id),
    requiredChaosIds: ['chaos-3-2'],
    checks: [
      { id: 'gate-current-link', label: 'On the server: show the current sign pointing at a release (ls -l /opt/myapp/current)', commandPattern: '^ls\\s+-l\\S*\\s+/opt/myapp/current/?\\s*$', rule: { kind: 'output-contains-all', args: ['current ->', 'releases/v'] } },
      { id: 'gate-health', label: 'On the server: ask the health page through the front desk and get {"status":"UP"}', commandPattern: '^curl\\s+(-\\S+\\s+)*https?://localhost/api/health\\s*$', rule: { kind: 'output-contains-all', args: ['"status":"UP"'] } },
    ],
    quiz: {
      id: 'quiz-3', title: 'Stage 3 check-in', passMark: 0.8,
      questions: [
        { id: 'q1', prompt: 'Why does the deploy script use `ln -sfn` to move the current link?', options: ['It compresses the jar', 'It replaces the link in one step, so the switch is instant', 'It restarts the service', 'It deletes the old release'], answerIndex: 1, explanation: 'The link points at the old release one moment and the new one the next. There is no half-way state, which is the zero-downtime trick.' },
        { id: 'q2', prompt: 'What does `set -euo pipefail` buy you in a deploy script?', options: ['Faster scripts', 'The script stops at the first failure instead of carrying on and doing damage', 'Colour output', 'Automatic rollback'], answerIndex: 1, explanation: 'e stops on an error, u on an unset variable, pipefail on a failure inside a pipe.' },
        { id: 'q3', prompt: 'A script is "idempotent". What does that mean for deploy.sh v2?', options: ['It can only run once', 'Running it twice gives the same result as running it once', 'It needs no arguments', 'It runs faster the second time'], answerIndex: 1, explanation: 'rsync copies only what changed and ln -sfn lands on the same link, so repeating the deploy is safe.' },
        { id: 'q4', prompt: 'The service logs "Unable to access jarfile /opt/myapp/current/app.jar". What is the most likely cause?', options: ['The disk is full', 'current points at a release folder that no longer exists', 'Nginx is down', 'The firewall blocks 8080'], answerIndex: 1, explanation: 'A dangling symlink: the sign points at a track that was demolished. Re-point it at a release that exists and restart.' },
        { id: 'q5', prompt: 'You must restore a backup after someone dropped a table. What is the safe order?', options: ['Restore straight into production', 'Keep the broken state, restore into a scratch database, check the counts, then restore into production', 'Delete the database and hope', 'Reboot the server'], answerIndex: 1, explanation: 'A scratch restore proves the backup is readable and the row counts match before production is touched.' },
      ],
    },
  },
}

validateStage(STAGE_3)

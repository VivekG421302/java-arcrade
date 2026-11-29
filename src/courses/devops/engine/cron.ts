// cron (Stage 3): crontab files live in /var/spool/cron/crontabs/<user>; a scheduler walks the simulated clock minute by minute and runs due jobs.
import { jdate } from './systemd'
import { appendText } from './app'
import type { World } from './world'

export const CRON_DIR = '/var/spool/cron/crontabs'
export const crontabPath = (user: string) => `${CRON_DIR}/${user}`

export interface CronJob { min: number[]; hour: number[]; dom: number[]; mon: number[]; dow: number[]; domAny: boolean; dowAny: boolean; cmd: string }

const RANGES: [number, number][] = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]]
const FIELD = ['minute', 'hour', 'day-of-month', 'month', 'day-of-week']
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MACROS: Record<string, string> = { '@hourly': '0 * * * *', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@weekly': '0 0 * * 0', '@monthly': '0 0 1 * *', '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *' }

function field(s: string, i: number): number[] | null {
  const [lo, hi] = RANGES[i]
  const val = (x: string) => { const n = /^\d+$/.test(x) ? Number(x) : i === 3 ? MON.indexOf(x.toLowerCase()) + 1 : i === 4 ? DOW.indexOf(x.toLowerCase()) : -1; return n }
  const out = new Set<number>()
  for (const part of s.split(',')) {
    const m = /^(\*|[\w]+(?:-[\w]+)?)(?:\/(\d+))?$/.exec(part)
    if (!m) return null
    const step = m[2] ? Number(m[2]) : 1
    if (step < 1) return null
    let a = lo, b = hi
    if (m[1] !== '*') {
      const [x, y] = m[1].split('-')
      a = val(x); b = y === undefined ? (m[2] ? hi : a) : val(y)
      if (a < lo || b > hi || a > b || Number.isNaN(a) || Number.isNaN(b)) return null
    }
    for (let v = a; v <= b; v += step) out.add(i === 4 && v === 7 ? 0 : v)
  }
  return [...out]
}

/** Parses one crontab line. Returns null for blank lines, comments and VAR=value lines; throws a message for a bad schedule. */
export function parseCronLine(raw: string): CronJob | null {
  const line = raw.trim()
  if (!line || line.startsWith('#') || /^[A-Za-z_]\w*\s*=/.test(line)) return null
  let rest = line
  const first = line.split(/\s+/)[0]
  if (first.startsWith('@')) {
    if (first === '@reboot') return null
    const m = MACROS[first]
    if (!m) throw new Error('bad command')
    rest = `${m} ${line.slice(first.length).trim()}`
  }
  const parts = rest.split(/\s+/)
  if (parts.length < 6) throw new Error(parts.length < 5 ? 'bad minute' : 'bad command')
  const f: number[][] = []
  for (let i = 0; i < 5; i++) { const v = field(parts[i], i); if (!v) throw new Error(`bad ${FIELD[i]}`); f.push(v) }
  const cmd = parts.slice(5).join(' ')
  return { min: f[0], hour: f[1], mon: f[3], dom: f[2], dow: f[4], domAny: parts[2] === '*', dowAny: parts[4] === '*', cmd }
}

/** Checks a whole crontab; returns the first error as crontab itself words it, or null when it is fine. */
export function validateCrontab(text: string): string | null {
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    try { parseCronLine(lines[i]) } catch (e) { return `line ${i + 1}: ${(e as Error).message}` }
  }
  return null
}

export function dueAt(j: CronJob, epochMin: number): boolean {
  const d = new Date(epochMin * 60000)
  if (!j.min.includes(d.getUTCMinutes()) || !j.hour.includes(d.getUTCHours()) || !j.mon.includes(d.getUTCMonth() + 1)) return false
  const dom = j.dom.includes(d.getUTCDate()), dow = j.dow.includes(d.getUTCDay())
  if (j.domAny && j.dowAny) return true
  if (j.domAny) return dow
  if (j.dowAny) return dom
  return dom || dow   // both restricted: cron runs the job when either matches
}

/** Walk every minute since the last look and run the jobs that were due, as their owners, with the clock set to that minute. */
export async function runCron(w: World, run: (owner: string, cmd: string) => Promise<void>) {
  const cr = w.x.cron
  if (!cr) return
  const nowMin = Math.floor(w.clock / 60)
  if (nowMin <= cr.lastMinute) return
  const tabs: { owner: string; jobs: CronJob[] }[] = []
  for (const [p, e] of Object.entries(w.fs.remote)) {
    if (e.type !== 'file' || !p.startsWith(CRON_DIR + '/') || !e.content) continue
    const jobs: CronJob[] = []
    for (const l of e.content.split('\n')) { try { const j = parseCronLine(l); if (j) jobs.push(j) } catch { /* a bad line never gets installed */ } }
    if (jobs.length) tabs.push({ owner: p.slice(CRON_DIR.length + 1), jobs })
  }
  const original = w.clock
  let end = original
  const from = Math.max(cr.lastMinute + 1, nowMin - 14 * 1440)   // never replay more than two weeks of minutes
  cr.lastMinute = nowMin
  if (!tabs.length) return
  for (let m = from; m <= nowMin; m++) {
    for (const t of tabs) for (const j of t.jobs) {
      if (!dueAt(j, m)) continue
      w.clock = m * 60 + 1
      appendText(w.fs.remote, '/var/log/syslog', `${jdate(w.clock)} shop-server CRON[${2900 + (m % 97)}]: (${t.owner}) CMD (${j.cmd})\n`, 'syslog', w.clock)
      await run(t.owner, j.cmd)
      end = Math.max(end, w.clock)
    }
  }
  w.clock = Math.max(original, end)
  cr.lastMinute = Math.max(nowMin, Math.floor(w.clock / 60))
}

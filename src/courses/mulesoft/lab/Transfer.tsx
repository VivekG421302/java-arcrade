import { ArrowLeft, ArrowRight, File as FileIcon, Folder, FolderUp, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { base, join, parentOf, type Vfs } from '../engine'
import { save, type Session } from './session'

function Site({ title, fs, cwd, setCwd, sel, setSel, note }: { title: string; fs: Vfs; cwd: string; setCwd: (p: string) => void; sel: string | null; setSel: (p: string | null) => void; note: string }) {
  const es = fs.list(cwd)
  return (
    <section className="flex min-h-[260px] shrink-0 flex-col rounded-lg border border-slate-200 sm:min-h-0 sm:flex-1 sm:shrink dark:border-white/10" aria-label={title}>
      <header className="border-b border-slate-200 px-2.5 py-1.5 dark:border-white/10"><div className="text-[11px] font-bold text-slate-500">{title}</div><div className="truncate font-mono text-[12px]" title={cwd}>{cwd}</div><div className="text-[11px] text-slate-400">{note}</div></header>
      <ul className="min-h-0 flex-1 overflow-auto py-1 text-[12.5px]">
        {cwd !== '/' && <li><button type="button" onClick={() => { setCwd(parentOf(cwd)); setSel(null) }} className="flex min-h-[44px] w-full items-center gap-2 px-2.5 py-1 text-left hover:bg-slate-100 dark:hover:bg-white/5"><FolderUp size={14} aria-hidden /> ..</button></li>}
        {es.length === 0 && <li className="px-2.5 py-1 text-slate-400">(empty)</li>}
        {es.map((e) => {
          const p = join(cwd, e.name)
          return (
            <li key={e.name}>
              <button type="button" aria-pressed={sel === p} onClick={() => (e.type === 'dir' ? (setCwd(p), setSel(null)) : setSel(p))}
                className={`flex min-h-[44px] w-full items-center gap-2 px-2.5 py-1 text-left ${sel === p ? 'bg-sky-500/20' : 'hover:bg-slate-100 dark:hover:bg-white/5'}`}>
                {e.type === 'dir' ? <Folder size={14} className="shrink-0 text-amber-500" aria-hidden /> : <FileIcon size={14} className="shrink-0 text-slate-400" aria-hidden />}
                <span className="min-w-0 flex-1 truncate">{e.name}</span>{e.type === 'file' && <span className="text-[11px] text-slate-400">{e.size} B</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** A FileZilla-style pane: your laptop on the left, the Mule server (SFTP) on the right. Uploading into a watched directory wakes the file listener. */
export default function Transfer({ s, bump }: { s: Session; bump: () => void }) {
  const [, again] = useState(0), tx = s.tx
  const lc = tx.l, rc = tx.r, ls = tx.ls, rs = tx.rs
  const setLc = (p: string) => { tx.l = p; again((n) => n + 1) }, setRc = (p: string) => { tx.r = p; again((n) => n + 1) }
  const setLs = (p: string | null) => { tx.ls = p; again((n) => n + 1) }, setRs = (p: string | null) => { tx.rs = p; again((n) => n + 1) }
  const log = (m: string) => { s.transfer.push(m); if (s.transfer.length > 60) s.transfer.shift() }
  const afterChange = () => {
    // the Mule file listener polls the watched directories: do it right away so the effect is visible
    if (s.rt.state === 'STARTED') {
      const runs = s.rt.poll()
      for (const r of runs) log(`Mule picked up ${base(r.file)}: ${r.ok ? 'processed ✓' : `FAILED ${r.error?.type}`}`)
      if (runs.length) s.last = { kind: 'file', label: base(runs[runs.length - 1].file), res: runs[runs.length - 1] }
    } else log('The application is not deployed, so nothing is watching the directory. Deploy it, then upload again.')
    save(s); bump()
  }
  const up = () => {
    if (!ls || !s.local.isFile(ls)) return log('Select a file on the left first.'), bump()
    const to = join(rc, base(ls)); s.server.write(to, s.local.read(ls) ?? ''); log(`Uploaded ${base(ls)} → sftp:${to}`); afterChange()
  }
  const down = () => {
    if (!rs || !s.server.isFile(rs)) return log('Select a file on the right first.'), bump()
    const to = join(lc, base(rs)); s.local.write(to, s.server.read(rs) ?? ''); log(`Downloaded ${base(rs)} → ${to}`); save(s); bump()
  }
  const del = () => { if (!rs || !s.server.isFile(rs)) return log('Select a file on the right to delete.'), bump(); s.server.rm(rs); log(`Deleted ${rs}`); setRs(null); save(s); bump() }
  const btn = 'inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-slate-300 px-3 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10'
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto p-3">
      <div className="rounded-md bg-slate-100 px-2.5 py-1.5 text-[12px] dark:bg-white/5"><b>Status:</b> Connected to <span className="font-mono">sftp://dev@mule-server:22</span>. Upload a file into a directory that a <code>file:listener</code> watches and the flow starts.</div>
      <div className="flex flex-col gap-2 sm:min-h-0 sm:flex-1 sm:flex-row">
        <Site title="Local site (your laptop)" fs={s.local} cwd={lc} setCwd={setLc} sel={ls} setSel={setLs} note="Sample files live in samples/" />
        <div className="flex shrink-0 items-center justify-center gap-2 sm:flex-col">
          <button type="button" onClick={up} className={btn} aria-label="Upload the selected local file to the server"><ArrowRight size={14} aria-hidden /> Upload</button>
          <button type="button" onClick={down} className={btn} aria-label="Download the selected server file"><ArrowLeft size={14} aria-hidden /> Download</button>
          <button type="button" onClick={del} className={btn} aria-label="Delete the selected server file"><Trash2 size={14} aria-hidden /> Delete</button>
        </div>
        <Site title="Remote site (Mule server)" fs={s.server} cwd={rc} setCwd={setRc} sel={rs} setSel={setRs} note="The runtime watches the directories your flows name" />
      </div>
      <div role="log" aria-label="Transfer log" aria-live="polite" className="h-24 shrink-0 overflow-auto rounded-md border border-slate-200 p-2 font-mono text-[11.5px] text-slate-600 dark:border-white/10 dark:text-slate-300">
        {s.transfer.length === 0 ? <span className="text-slate-400">Transfers and file-listener activity appear here.</span> : s.transfer.map((l, i) => <div key={i}>{l}</div>)}
      </div>
    </div>
  )
}

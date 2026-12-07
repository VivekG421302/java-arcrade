// Validates every ```diagram and ```sequence block in the given markdown files with the real layout code (src/lib/diagramLayout.ts):
// JSON, node ids, duplicate grid cells, edges to unknown nodes, overlapping nodes, and two diagram blocks back to back with no prose between.
// Usage (from the repo root): npm run verify:diagrams            (all roadmaps)   |   node scripts/check-diagrams.mjs <file.md> ...
import { build } from 'esbuild'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
await build({ entryPoints: ['src/lib/diagramLayout.ts'], bundle: true, format: 'esm', outfile: '/tmp/dl.bundle.mjs', platform: 'node', logLevel: 'error' })
const { layoutFlow, layoutSeq } = await import(pathToFileURL('/tmp/dl.bundle.mjs').href)
const tw = (s, k) => s.length * (k === 'node' ? 7.4 : 6.4)
let probs = 0
const files = process.argv.slice(2)
if (!files.length) { console.error('usage: node scripts/check-diagrams.mjs <file.md> ...'); process.exit(2) }
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8')
  const lines = text.split('\n')
  const count = { diagram: 0, sequence: 0 }
  let fileProbs = 0
  const bad = (ln, msg) => { probs++; fileProbs++; console.log(`${file}:${ln}: ${msg}`) }
let lastDiagEnd = -1, proseSince = true
for (let i = 0; i < lines.length; i++) {
  const m = lines[i].match(/^```(diagram|sequence)\s*$/)
  if (!m) { if (lines[i].trim() && !/^```/.test(lines[i]) && i > lastDiagEnd) proseSince = true; continue }
  const kind = m[1], start = i + 1
  let j = i + 1; const body = []
  while (j < lines.length && !/^```\s*$/.test(lines[j])) body.push(lines[j++])
  if (kind && lastDiagEnd >= 0 && !proseSince) bad(start, 'two diagram blocks back-to-back without prose between')
  count[kind]++
  let spec
  try { spec = JSON.parse(body.join('\n')) } catch (e) { bad(start, 'invalid JSON'); i = j; lastDiagEnd = j; proseSince = false; continue }
  if (kind === 'diagram') {
    const ids = new Set(), cells = new Set()
    for (const s of spec.n.split('|')) {
      const p = s.split(':'), r = +p[p.length - 1], c = +p[p.length - 2], id = p[0]
      if (!/^\w+$/.test(id)) bad(start, `bad id ${id}`)
      if (ids.has(id)) bad(start, `duplicate id ${id}`); ids.add(id)
      if (!Number.isInteger(c) || !Number.isInteger(r) || p.length < 4) bad(start, `bad node ${s}`)
      const k = `${c},${r}`; if (cells.has(k)) bad(start, `two nodes at col,row ${k}`); cells.add(k)
    }
    for (const e of spec.e.split('|')) {
      const [a, q] = e.split('>'); const b = q.includes(':') ? q.slice(0, q.indexOf(':')) : q
      if (!ids.has(a) || !ids.has(b)) bad(start, `edge ${e} uses unknown id`)
    }
    const L = layoutFlow(spec.n, spec.e, tw)
    for (let a = 0; a < L.nodes.length; a++) for (let b = a + 1; b < L.nodes.length; b++) {
      const A = L.nodes[a], B = L.nodes[b]
      if (Math.abs(A.x - B.x) < (A.w + B.w) / 2 && Math.abs(A.y - B.y) < (A.h + B.h) / 2) bad(start, `nodes ${A.id}/${B.id} overlap in layout`)
    }
  } else {
    const ids = new Set(spec.p.split('|').map((s) => s.slice(0, s.indexOf(':'))))
    for (const s of spec.m.split('|')) { const [a, q] = s.split('>'); const b = q.slice(0, q.indexOf(':')); if (!ids.has(a) || !ids.has(b)) bad(start, `message ${s} uses unknown id`) }
    layoutSeq(spec.p, spec.m, tw)
  }
  i = j; lastDiagEnd = j; proseSince = false
}
console.log(`${file}: diagrams=${count.diagram} sequences=${count.sequence} problems=${fileProbs}`)
}
process.exit(probs ? 1 : 0)

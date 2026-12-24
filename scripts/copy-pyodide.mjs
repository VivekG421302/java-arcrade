// Copies the Python runtime from node_modules into public/pyodide, so the app serves it itself (no CDN). Run by `npm run content`.
import fs from 'node:fs'

fs.mkdirSync('public/pyodide', { recursive: true })
for (const f of ['pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
  fs.copyFileSync(`node_modules/pyodide/${f}`, `public/pyodide/${f}`)
}

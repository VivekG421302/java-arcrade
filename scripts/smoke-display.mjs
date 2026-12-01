// Bundles scripts/smoke-display.tsx with esbuild (a Vite dependency) and runs it under jsdom. Needs: npm i --no-save jsdom
import { build } from 'esbuild'
import { copyFileSync, rmSync } from 'node:fs'
const out = '/tmp/smoke-display.bundle.mjs'
await build({ entryPoints: ['scripts/smoke-display.tsx'], bundle: true, platform: 'node', format: 'esm', outfile: out, jsx: 'automatic', external: ['jsdom'], logLevel: 'error', loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl' }, define: { 'import.meta.env': '{"BASE_URL":"/","DEV":false,"PROD":true,"MODE":"production"}' } })
copyFileSync(out, 'scripts/.smoke-display.bundle.mjs')   // must live inside the repo so jsdom resolves
try { await import('../scripts/.smoke-display.bundle.mjs') } finally { rmSync('scripts/.smoke-display.bundle.mjs', { force: true }) }

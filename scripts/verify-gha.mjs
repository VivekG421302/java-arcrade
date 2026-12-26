// Bundles the Timeline Keeper engine with esbuild (already a Vite dependency) and runs its rule checks.
// Usage: node scripts/verify-gha.mjs
import { build } from 'esbuild'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const out = join(tmpdir(), 'verify-gha.bundle.mjs')
await build({ entryPoints: ['src/courses/gha/engine/verify.ts'], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error' })
const { readFileSync } = await import('node:fs')
globalThis.lessonYaml = [...readFileSync('content/gha/roadmap.md', 'utf8').matchAll(/```yaml\n([\s\S]*?)```/g)].map((m) => m[1])
await import(pathToFileURL(out).href)

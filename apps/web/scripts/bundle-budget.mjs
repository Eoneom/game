// Landing page JavaScript budget (slice 072 §5): fails when the logged-out landing page and the login load more than
// 200 kB of gzipped JavaScript at first load. Run after `vite build` (`yarn workspace @eoneom/web budget`).
//
// Counted: the entry script and every `modulepreload` of `dist/index.html`, plus the chunks the router fetches for `/`
// (the lazy `/_shared` layout) with their static imports, read from Vite's manifest. Each file is counted once.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const BUDGET_BYTES = 200 * 1000
/** Lazy route files the router loads for `/` (root → `/_shared` → `/_shared/`); `/_shared/` itself is not lazy. */
const LANDING_LAZY_ROUTES = [ 'src/routes/_shared/route.lazy.tsx' ]

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const manifestPath = path.join(dist, '.vite', 'manifest.json')
if (!fs.existsSync(manifestPath)) {
  console.error(`bundle budget: ${path.relative(process.cwd(), manifestPath)} is missing: run the web build first.`)
  process.exit(1)
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')

const files = new Set()
for (const [ , src ] of html.matchAll(/<script[^>]*type="module"[^>]*src="\/([^"]+\.js)"/g)) files.add(src)
for (const [ , href ] of html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="\/([^"]+\.js)"/g)) files.add(href)
if (files.size === 0) {
  console.error('bundle budget: no entry script found in dist/index.html.')
  process.exit(1)
}

const addChunk = key => {
  const chunk = manifest[key]
  if (!chunk) throw new Error(`bundle budget: ${key} is not in the Vite manifest (renamed route?)`)
  if (files.has(chunk.file)) return
  files.add(chunk.file)
  for (const imported of chunk.imports ?? []) addChunk(imported)
}
// The manifest's view of the entry must match index.html: a static import missing from the HTML is still counted.
for (const imported of manifest['index.html']?.imports ?? []) addChunk(imported)
for (const route of LANDING_LAZY_ROUTES) addChunk(route)

const rows = [ ...files ].map(file => {
  const content = fs.readFileSync(path.join(dist, file))
  return { file, raw: content.length, gzip: gzipSync(content).length }
}).sort((a, b) => b.gzip - a.gzip)

const kB = bytes => `${(bytes / 1000).toFixed(2)} kB`
const total = rows.reduce((sum, row) => ({ raw: sum.raw + row.raw, gzip: sum.gzip + row.gzip }), { raw: 0, gzip: 0 })
for (const row of rows) console.log(`${row.file.padEnd(48)} ${kB(row.raw).padStart(12)} ${kB(row.gzip).padStart(12)} gzip`)
console.log(`${'landing page total'.padEnd(48)} ${kB(total.raw).padStart(12)} ${kB(total.gzip).padStart(12)} gzip (budget ${kB(BUDGET_BYTES)})`)

if (total.gzip > BUDGET_BYTES) {
  console.error(`bundle budget: the landing page loads ${kB(total.gzip)} of gzipped JavaScript, over ${kB(BUDGET_BYTES)}.`)
  process.exit(1)
}

import path from 'path'
import { fileURLToPath } from 'url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const repoRoot = path.resolve(__dirname, '../..')
const clientSrc = path.join(repoRoot, 'packages', 'api-client', 'src')
const serverCore = path.join(repoRoot, 'apps', 'server', 'src', 'core')
const webSrc = path.join(__dirname, 'src')

/**
 * Build id (« Nouvelle version disponible », slice 062): the deployed commit (`VITE_BUILD_ID`, a Docker build arg in
 * the deploy workflow), else the build time. Embedded in the bundle and written to `dist/version.json`, which open tabs
 * poll; a different id means a new version was deployed.
 */
const buildId = process.env.VITE_BUILD_ID || new Date().toISOString()

const versionFile = (id: string): Plugin => ({
  name: 'eoneom-version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify({ id })}\n` })
  },
})

export default defineConfig({
  plugins: [ react(), tailwindcss(), versionFile(buildId) ],
  define: {
    __EONEOM_BUILD_ID__: JSON.stringify(buildId),
  },
  resolve: {
    alias: {
      '#alliance': path.resolve(webSrc, 'modules/alliance'),
      '#helpers': path.resolve(webSrc, 'helpers'),
      '#hook': path.resolve(webSrc, 'hook'),
      '#location': path.resolve(webSrc, 'modules/location'),
      '#auth': path.resolve(webSrc, 'modules/auth'),
      '#admin': path.resolve(webSrc, 'modules/admin'),
      '#faction': path.resolve(webSrc, 'modules/faction'),
      '#building': path.resolve(webSrc, 'modules/building'),
      '#city': path.resolve(webSrc, 'modules/city'),
      '#cost': path.resolve(webSrc, 'modules/cost'),
      '#defense': path.resolve(webSrc, 'modules/defense'),
      '#communication': path.resolve(webSrc, 'modules/communication'),
      '#map': path.resolve(webSrc, 'modules/map'),
      '#movement': path.resolve(webSrc, 'modules/movement'),
      '#objective': path.resolve(webSrc, 'modules/objective'),
      '#onboarding': path.resolve(webSrc, 'modules/onboarding'),
      '#expedition': path.resolve(webSrc, 'modules/expedition'),
      '#journal': path.resolve(webSrc, 'modules/journal'),
      '#relic': path.resolve(webSrc, 'modules/relic'),
      '#world-event': path.resolve(webSrc, 'modules/world-event'),
      '#guild': path.resolve(webSrc, 'modules/guild'),
      '#route': path.resolve(webSrc, 'modules/route'),
      '#terraform': path.resolve(webSrc, 'modules/terraform'),
      '#territory': path.resolve(webSrc, 'modules/territory'),
      '#occupation': path.resolve(webSrc, 'modules/occupation'),
      '#outpost': path.resolve(webSrc, 'modules/outpost'),
      '#player': path.resolve(webSrc, 'modules/player'),
      '#ranking': path.resolve(webSrc, 'modules/ranking'),
      '#exchange': path.resolve(webSrc, 'modules/exchange'),
      '#requirement': path.resolve(webSrc, 'modules/requirement'),
      '#technology': path.resolve(webSrc, 'modules/technology'),
      '#troop': path.resolve(webSrc, 'modules/troop'),
      '#types': path.resolve(webSrc, 'types'),
      '#ui': path.resolve(webSrc, 'ui'),
      '@eoneom/api-client': path.join(clientSrc, 'index.ts'),
      '@server-core': serverCore,
      '#core': serverCore,
    },
  },
  build: {
    // Read by `scripts/bundle-budget.mjs` (slice 072 §5) to find the chunks the landing page loads. The server does
    // not serve it: `express.static` ignores dot directories.
    manifest: true,
  },
  server: {
    port: 3001,
    open: false,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    fileParallelism: true,
    setupFiles: [ 'src/setupTests.ts' ],
    include: [ 'src/**/*.{test,spec}.{ts,tsx}' ],
    coverage: {
      provider: 'v8',
      reporter: [ 'text', 'lcov' ],
      // Ratchet: the coverage reached, rounded down. Raise these as coverage grows, never lower them.
      thresholds: {
        statements: 86,
        branches: 75,
        functions: 82,
        lines: 88,
      },
    },
  },
})

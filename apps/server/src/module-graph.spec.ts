import { readFileSync } from 'fs'
import { resolve } from 'path'

/**
 * Slice 073: moving code between layers and removing lazy imports can change the order in which modules initialise.
 * In an import cycle, the module entered last runs first and sees the other one's exports as `undefined`: a class
 * that extends one, or a call on one at top level, throws (« Class extends value undefined », « Cannot read
 * properties of undefined »). The server bundle declares its modules with `var`, so it behaves the same way at boot.
 * These cases load the graph in two orders, so such an error fails CI instead of the boot. A read that only yields
 * `undefined` without throwing goes unnoticed here, as in the bundle.
 */

// Every module of the four inner layers and the composition root, eagerly: an initialisation error fails this file
// while it loads.
// Left out: the specs, and `migrate-cli.ts`, a script that runs the migrations against the database when loaded.
const modules = import.meta.glob<Record<string, unknown>>([
  './core/**/*.ts',
  './content/**/*.ts',
  './app/**/*.ts',
  './adapter/**/*.ts',
  './wiring.ts',
  '!./**/*.spec.ts',
  '!./adapter/database/migrate-cli.ts',
], { eager: true })

/** The static imports of `src/index.ts`, in order, without `./load-env` (it reads `.env`). */
const bootImports = (): string[] => {
  const source = readFileSync(resolve(__dirname, 'index.ts'), 'utf8')
  return [ ...source.matchAll(/^import\s+(?:[^']*?\s+from\s+)?'([^']+)'/gm) ]
    .map(match => match[1])
    .filter(path => path !== './load-env')
}

describe('module graph (slice 073)', () => {
  it('loads every module of the inner layers and the composition root without an initialisation error', () => {
    const paths = Object.keys(modules)
    for (const layer of [ 'core', 'content', 'app', 'adapter' ]) {
      expect(paths.some(path => path.startsWith(`./${layer}/`))).toBe(true)
    }
    expect(paths).toContain('./app/factory.ts')
    expect(paths).toContain('./wiring.ts')
    expect(paths).toContain('./app/service/occupation/engine.ts')
    for (const path of paths) {
      expect(modules[path], path).toBeTypeOf('object')
    }
  })

  it('loads the server entry imports in boot order, from an empty registry', async () => {
    const specifiers = bootImports()
    expect(specifiers).toContain('./wiring')
    expect(specifiers).toContain('#app/factory')
    expect(specifiers).toContain('#web/http')

    vi.resetModules()
    for (const specifier of specifiers) {
      await expect(import(/* @vite-ignore */ specifier), specifier).resolves.toBeTypeOf('object')
    }
  })
})

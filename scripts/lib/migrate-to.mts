// Moves the database of DATABASE_URL to an exact migration level, for `scripts/migration-roundtrip.sh`.
//
//   tsx scripts/lib/migrate-to.mts <migration name | none>
//
// Same Kysely migrator setup as `apps/server/src/adapter/database/migrate.ts` (file provider on the server's migrations
// folder, default migration tables), with `migrateTo` instead of `migrateToLatest` / `migrateDown`: the server CLI only
// goes to the latest level or one step down. `none` reverts every migration.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Kysely, PostgresDialect } from 'kysely'
import { FileMigrationProvider, Migrator, NO_MIGRATIONS } from 'kysely/migration'
import pg from 'pg'

const target = process.argv[2]
const url = process.env.DATABASE_URL
if (!target || !url) {
  console.error('usage: DATABASE_URL=… tsx scripts/lib/migrate-to.mts <migration name | none>')
  process.exit(2)
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const db = new Kysely<unknown>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url }) }) })
const migrator = new Migrator({
  db,
  provider: new FileMigrationProvider({
    fs,
    path,
    migrationFolder: path.join(root, 'apps', 'server', 'src', 'adapter', 'database', 'migrations'),
  }),
})

const { error, results } = await migrator.migrateTo(target === 'none' ? NO_MIGRATIONS : target)
for (const result of results ?? []) {
  console.log(`${result.status === 'Success' ? 'ok   ' : result.status.padEnd(5)} ${result.direction === 'Up' ? 'up  ' : 'down'} ${result.migrationName}`)
}
await db.destroy()
if (error) {
  console.error(error)
  process.exit(1)
}

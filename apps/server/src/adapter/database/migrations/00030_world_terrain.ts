import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 055: world generation.
 * - `cell`: `type` (forest / ruins / lake) gives way to `terrain`, `altitude`, `features` (bit flags) and
 *   `water_coefficient` (the water purifier coefficient is now set by the terrain).
 * - `world`: the single generated world (seed, size, generator version).
 * - `movement.path`: the compressed cell list the movement follows.
 * The world is regenerated, not converted: the slice ships with a database reset (`db:reset`). Defaults only let the
 * migration pass on a database that still holds cells; they are dropped right away.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('world')
    .addColumn('id', 'integer', (col) => col.primaryKey())
    .addColumn('seed', 'integer', (col) => col.notNull())
    .addColumn('size', 'smallint', (col) => col.notNull())
    .addColumn('generator_version', 'smallint', (col) => col.notNull())
    .addColumn('generated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .alterTable('cell')
    .dropColumn('type')
    .addColumn('terrain', 'text', (col) => col.notNull().defaultTo('plain'))
    .addColumn('altitude', 'smallint', (col) => col.notNull().defaultTo(100))
    .addColumn('features', 'smallint', (col) => col.notNull().defaultTo(0))
    .addColumn('water_coefficient', 'double precision', (col) => col.notNull().defaultTo(1))
    .execute()
  await db.schema
    .alterTable('cell')
    .alterColumn('terrain', (col) => col.dropDefault())
    .alterColumn('altitude', (col) => col.dropDefault())
    .alterColumn('water_coefficient', (col) => col.dropDefault())
    .execute()

  await db.schema
    .alterTable('movement')
    .addColumn('path', 'text')
    .execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('movement')
    .dropColumn('path')
    .execute()

  await db.schema
    .alterTable('cell')
    .dropColumn('water_coefficient')
    .dropColumn('features')
    .dropColumn('altitude')
    .dropColumn('terrain')
    .addColumn('type', 'text', (col) => col.notNull().defaultTo('lake'))
    .execute()
  await db.schema
    .alterTable('cell')
    .alterColumn('type', (col) => col.dropDefault())
    .execute()

  await db.schema.dropTable('world').execute()
}

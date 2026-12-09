import {
  down,
  up
} from '#adapter/database/migrations/00047_favourable_weather'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the migration against a dummy Postgres driver (no database) and records the SQL (slice 076 §8). */
describe('migration 00047_favourable_weather (slice 076)', () => {
  let queries: { sql: string, parameters: readonly unknown[] }[]
  let db: Kysely<unknown>

  beforeEach(() => {
    queries = []
    db = new Kysely<unknown>({
      dialect: {
        createAdapter: () => new PostgresAdapter(),
        createDriver: () => new DummyDriver(),
        createIntrospector: kysely => new PostgresIntrospector(kysely),
        createQueryCompiler: () => new PostgresQueryCompiler(),
      },
      log: event => {
        queries.push({
          sql: event.query.sql.replace(/\s+/g, ' ').trim(),
          parameters: event.query.parameters,
        })
      },
    })
  })

  it('creates the Trouée table with its keys, the per-code anchors and the level-0 rows', async () => {
    await up(db)
    const [ table ] = queries
    expect(table.sql).toContain('create table "world_event_clearing"')
    expect(table.sql).toContain('references "world_event" ("id") on delete cascade')
    expect(table.sql).toContain('references "player" ("id") on delete cascade')
    expect(table.sql).toContain('references "city" ("id") on delete set null')
    expect(table.sql).toContain('constraint "world_event_clearing_target_unique" unique ("world_event_id", "target_kind", "target_id")')
    expect(queries.some(query => query.sql === 'CREATE INDEX world_event_clearing_open_idx ON world_event_clearing (ends_at) WHERE end_notified_at IS NULL')).toBe(true)
    expect(queries.some(query => query.sql.includes('ADD COLUMN code_anchors_json jsonb NOT NULL DEFAULT \'{}\'::jsonb'))).toBe(true)
    const anchors = queries.find(query => query.sql.startsWith('UPDATE world_event_settings'))
    for (const code of [
      'fertile_rain',
      'clear_sky',
      'tailwind',
    ]) {
      expect(anchors?.sql).toContain(`'${code}'`)
    }
    const building = queries.find(query => query.sql.startsWith('INSERT INTO building'))
    expect(building?.parameters).toEqual([
      'radiation_dome',
      'radiation_dome',
    ])
    expect(building?.sql).toContain('WHERE NOT EXISTS')
    const technology = queries.find(query => query.sql.startsWith('INSERT INTO technology'))
    expect(technology?.parameters).toEqual([
      'meteorology',
      'meteorology',
    ])
  })

  it('down removes the new rows, cancels the pending Embellies, then drops the column and the table', async () => {
    await down(db)
    const statements = queries.map(query => query.sql)
    expect(statements.findIndex(statement => statement.startsWith('DELETE FROM building_upgrade_queue')))
      .toBeLessThan(statements.findIndex(statement => statement.startsWith('DELETE FROM building WHERE')))
    expect(queries.find(query => query.sql.startsWith('UPDATE world_event'))?.parameters).toEqual([
      'fertile_rain',
      'clear_sky',
      'tailwind',
    ])
    expect(statements.at(-2)).toBe('ALTER TABLE world_event_settings DROP COLUMN code_anchors_json')
    expect(statements.at(-1)).toBe('drop table "world_event_clearing"')
  })
})

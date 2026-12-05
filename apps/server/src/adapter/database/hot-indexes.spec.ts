import {
  down,
  up
} from '#adapter/database/migrations/00044_hot_indexes'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the migration against a dummy Postgres driver (no database) and records the SQL (slice 072 §3). */
describe('migration 00044_hot_indexes (slice 072 §3)', () => {
  let queries: string[]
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
        queries.push(event.query.sql)
      },
    })
  })

  const INDEXES = [
    'building_city_code_idx ON building (city_id, code)',
    'technology_player_code_idx ON technology (player_id, code)',
    'troop_cell_idx ON troop (cell_id)',
    'troop_player_idx ON troop (player_id)',
    'troop_movement_idx ON troop (movement_id) WHERE movement_id IS NOT NULL',
    'report_player_recorded_idx ON report (player_id, recorded_at DESC)',
    'report_player_unread_idx ON report (player_id) WHERE NOT was_read',
    'report_troop_report_idx ON report_troop (report_id)',
    'movement_player_idx ON movement (player_id)',
  ]

  it('creates each index once, plainly (inside the migrator transaction) and re-runnable', async () => {
    await up(db)

    expect(queries).toEqual(INDEXES.map(index => `CREATE INDEX IF NOT EXISTS ${index}`))
    expect(queries.some(query => query.includes('CONCURRENTLY'))).toBe(false)
  })

  it('down drops every index up created', async () => {
    await down(db)

    const created = INDEXES.map(index => index.split(' ')[0])
    expect([ ...queries ].sort()).toEqual(created.map(name => `DROP INDEX IF EXISTS ${name}`).sort())
  })
})

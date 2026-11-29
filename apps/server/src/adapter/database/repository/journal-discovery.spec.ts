// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00032_journal_discovery'
import { PostgresPlayerRepository } from '#adapter/database/repository/player'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 059). */
describe('journal discovery persistence (slice 059)', () => {
  let queries: { sql: string, parameters: readonly unknown[] }[]
  let db: Kysely<DB>

  beforeEach(() => {
    queries = []
    db = new Kysely<DB>({
      dialect: {
        createAdapter: () => new PostgresAdapter(),
        createDriver: () => new DummyDriver(),
        createIntrospector: kysely => new PostgresIntrospector(kysely),
        createQueryCompiler: () => new PostgresQueryCompiler(),
      },
      log: event => {
        queries.push({
          sql: event.query.sql,
          parameters: event.query.parameters
        })
      },
    })
    setRootDatabase(db)
  })

  it('migration adds player.journal_opened_at; down drops it', async () => {
    await up(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql)).toEqual([ 'alter table "player" add column "journal_opened_at" timestamptz' ])
    queries = []
    await down(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql)).toEqual([ 'alter table "player" drop column "journal_opened_at"' ])
  })

  it('keeps the first time the opening page was shown', async () => {
    await new PostgresPlayerRepository(db).markJournalOpened({
      player_id: 'p1',
      at: 1_000,
    })
    expect(queries[0].sql).toBe('update "player" set "journal_opened_at" = $1 where "id" = $2 and "journal_opened_at" is null')
  })
})

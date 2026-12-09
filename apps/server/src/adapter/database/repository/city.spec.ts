// Loads the repositories in their usual order (the generic repository imports the factory).
import '#app/factory'
import { setRootDatabase } from '#adapter/database/context'
import { PostgresCityRepository } from '#adapter/database/repository/city'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 078). */
describe('city persistence (slice 078)', () => {
  let queries: string[]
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
        queries.push(event.query.sql)
      },
    })
    setRootDatabase(db)
  })

  it('lists the player\'s cities oldest claim first, then by id', async () => {
    await new PostgresCityRepository(db).list({ player_id: 'p1' })
    expect(queries).toEqual([
      'select * from "city" where "player_id" = $1 order by "claimed_since", "id"',
    ])
  })
})

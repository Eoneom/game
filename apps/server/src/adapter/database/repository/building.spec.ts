// Loads the repositories in their usual order (the generic repository imports the factory).
import '#app/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00045_city_extension'
import { PostgresBuildingRepository } from '#adapter/database/repository/building'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 074). */
describe('building persistence (slice 074)', () => {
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

  it('getTotalLevels leaves out the Enceinte and the Agrandissement', async () => {
    // The dummy driver returns no row.
    await new PostgresBuildingRepository(db).getTotalLevels({ city_id: 'c1' }).catch(() => undefined)
    expect(queries[0].sql).toBe('select sum("level") as "total" from "building" where "city_id" = $1 and "code" not in ($2, $3)')
    expect(queries[0].parameters).toEqual([ 'c1', 'city_wall', 'city_extension' ])
  })

  it('migration inserts a level-0 Agrandissement row for every city that has none; down removes the rows and their queue rows', async () => {
    await up(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql.replace(/\s+/g, ' ').trim())).toEqual([
      'INSERT INTO building (city_id, code, level) SELECT c.id, $1, 0 FROM city c WHERE NOT EXISTS ( SELECT 1 FROM building b WHERE b.city_id = c.id AND b.code = $2 )',
    ])
    expect(queries[0].parameters).toEqual([ 'city_extension', 'city_extension' ])
    queries = []
    await down(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql)).toEqual([
      'DELETE FROM building_upgrade_queue WHERE building_code = $1',
      'DELETE FROM building WHERE code = $1',
    ])
    expect(queries.map(query => query.parameters)).toEqual([ [ 'city_extension' ], [ 'city_extension' ] ])
  })
})

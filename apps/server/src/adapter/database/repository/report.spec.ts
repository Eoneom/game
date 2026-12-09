// Loads the repositories in their usual order (the generic repository imports the factory).
import '#app/factory'
import { setRootDatabase } from '#adapter/database/context'
import { PostgresReportRepository } from '#adapter/database/repository/report'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the report list SQL against a dummy Postgres driver (no database) and records it (slice 075). */
describe('report list persistence (slice 075)', () => {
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

  it('sorts unread first, then newest first, and joins the battle and spy rows for the outcome', async () => {
    // The dummy driver returns no rows: the count query throws once both queries are compiled.
    await expect(new PostgresReportRepository(db).list({
      player_id: 'p1',
      limit: 10,
      offset: 10,
    })).rejects.toThrow()
    const select = queries.find(query => query.sql.includes('order by'))
    expect(select?.sql).toContain('left join "report_battle" on "report_battle"."report_id" = "report"."id"')
    expect(select?.sql).toContain('left join "report_spy" on "report_spy"."report_id" = "report"."id"')
    expect(select?.sql).toContain('"report_battle"."perspective" as "battle_perspective"')
    expect(select?.sql).toContain('(report_spy.metadata_json->>\'success\')::boolean')
    expect(select?.sql).toContain('order by "report"."was_read" asc, "report"."recorded_at" desc, "report"."id" desc')
    expect(select?.sql).not.toContain('"report"."was_read" =')
    expect(select?.parameters).toEqual([
      'p1',
      10,
      10
    ])
  })

  it('keeps the same order under a read filter', async () => {
    // The dummy driver returns no rows: the count query throws once both queries are compiled.
    await expect(new PostgresReportRepository(db).list({
      player_id: 'p1',
      limit: 10,
      offset: 0,
      was_read: false,
    })).rejects.toThrow()
    const select = queries.find(query => query.sql.includes('order by'))
    expect(select?.sql).toContain('where "report"."player_id" = $1 and "report"."was_read" = $2')
    expect(select?.sql).toContain('order by "report"."was_read" asc, "report"."recorded_at" desc, "report"."id" desc')
    const count = queries.find(query => query.sql.includes('count(*)'))
    expect(count?.sql).toContain('"was_read" = $2')
  })
})

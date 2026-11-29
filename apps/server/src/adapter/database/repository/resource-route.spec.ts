// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00033_resource_routes'
import { PostgresResourceRouteRepository } from '#adapter/database/repository/resource-route'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 061). */
describe('resource route persistence (slice 061)', () => {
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

  it('migration creates the route tables and movement.route_id; down drops them', async () => {
    await up(db as unknown as Kysely<unknown>)
    const created = queries.map(query => query.sql)
    for (const table of [
      'route',
      'route_carrier',
      'route_log',
      'alliance_route_refusal',
      'report_delivery' 
    ]) {
      expect(created.some(sql => sql.startsWith(`create table "${table}"`))).toBe(true)
    }
    expect(created).toContain('alter table "movement" add column "route_id" uuid references "route" ("id") on delete set null')
    queries = []
    await down(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql)).toEqual([
      'drop table "report_delivery"',
      'drop table "alliance_route_refusal"',
      'drop index "movement_route_idx"',
      'alter table "movement" drop column "route_id"',
      'drop table "route_log"',
      'drop table "route_carrier"',
      'drop table "route"',
    ])
  })

  it('counts only the home carriers of the player\'s routes leaving the cell, except one route', async () => {
    await new PostgresResourceRouteRepository().listReservedInCell({
      cell_id: 'cell',
      player_id: 'p1',
      except_route_id: 'r1',
    })
    const [ query ] = queries
    expect(query.sql).toContain('"route"."on_trip" = $')
    expect(query.sql).toContain('left join "city" on "city"."id" = "route"."origin_id" and "route"."origin_kind" = $')
    expect(query.sql).toContain('"route"."id" != $')
    expect(query.sql).toContain('group by "route_carrier"."troop_code"')
    expect(query.parameters).toEqual(expect.arrayContaining([
      'p1',
      false,
      'cell',
      'r1' 
    ]))
  })

  it('completes a trip line by its movement and keeps the last lines of a history', async () => {
    const repository = new PostgresResourceRouteRepository()
    await repository.completeTrip({
      route_id: 'r1',
      movement_id: 'm1',
      detail: {
        delivered: {
          plastic: 1,
          mushroom: 0,
          plasma: 0,
          water: 0,
        },
        outcome: 'delivered',
        arrived_at: 5,
      },
    })
    expect(queries[0].sql).toBe('update "route_log" set "detail_json" = detail_json || $1::jsonb where "route_id" = $2 and "kind" = $3 and detail_json->>\'movement_id\' = $4')
    queries = []
    await repository.addSkip({
      route_id: 'r1',
      at: 10,
      reason: 'no_slot',
      keep: 20,
    })
    const sqls = queries.map(query => query.sql.replace(/\s+/g, ' ').trim())
    expect(sqls).toHaveLength(3)
    expect(sqls[0]).toMatch(/^select \* from "route_log" where "route_id" = \$1 order by "at" desc, "id" desc limit/)
    expect(sqls[1]).toMatch(/^insert into "route_log"/)
    expect(sqls[2]).toMatch(/^DELETE FROM route_log WHERE route_id = \$1 AND id NOT IN \( SELECT id FROM route_log WHERE route_id = \$2 ORDER BY at DESC, id DESC LIMIT \$3 \)$/)
  })
})

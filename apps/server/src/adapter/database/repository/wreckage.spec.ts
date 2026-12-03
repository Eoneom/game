// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00024_battle_wreckage'
import { PostgresCellWreckageRepository } from '#adapter/database/repository/cell-wreckage'
import { PostgresWreckageKnowledgeRepository } from '#adapter/database/repository/wreckage-knowledge'
import type { DB } from '#adapter/database/types'
import { WreckageSource } from '#core/wreckage/type'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 048). */
describe('battle wreckage persistence (slice 048)', () => {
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

  it('migration creates both tables with the partial event index, and down drops them', async () => {
    await up(db as unknown as Kysely<unknown>)
    const sql = queries.map(query => query.sql)
    expect(sql[0]).toContain('create table "cell_wreckage"')
    expect(sql[0]).toContain('"cell_id" uuid primary key references "cell" ("id")')
    expect(sql[0]).toContain('"visible" boolean default false not null')
    expect(sql[0]).toContain('"world_event_id" uuid')
    expect(sql[1]).toBe('create index "cell_wreckage_world_event_id_idx" on "cell_wreckage" ("world_event_id") where "world_event_id" is not null')
    expect(sql[2]).toContain('create table "wreckage_knowledge"')
    expect(sql[2]).toContain('references "player" ("id") on delete cascade')
    expect(sql[2]).toContain('constraint "wreckage_knowledge_pkey" primary key ("player_id", "cell_id")')

    queries = []
    await down(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql)).toEqual([
      'drop table "wreckage_knowledge"',
      'drop table "cell_wreckage"',
    ])
  })

  it('locks the cell row when reading it for a haul or a pickup', async () => {
    await new PostgresCellWreckageRepository().getForUpdate({ cell_id: 'c1' })
    expect(queries[0].sql).toMatch(/for update$/)
    expect(queries[0].parameters).toEqual([ 'c1' ])
  })

  it('adds amounts to an existing row, inserting it when missing', async () => {
    await new PostgresCellWreckageRepository().add({
      cell_id: 'c1',
      amounts: {
        plastic: 10,
        mushroom: 5,
        plasma: 1
      },
    })
    expect(queries[0].sql).toContain('on conflict ("cell_id") do update set "plastic" = cell_wreckage.plastic + excluded.plastic')
  })

  it('deleteByWorldEvent removes the event rows and the knowledge records of their cells in one statement', async () => {
    await new PostgresCellWreckageRepository().deleteByWorldEvent({ world_event_id: 'event-1' })
    expect(queries).toHaveLength(1)
    expect(queries[0].sql).toBe('with "deleted" as (delete from "cell_wreckage" where "world_event_id" = $1 returning "cell_id") delete from "wreckage_knowledge" where "cell_id" in (select "deleted"."cell_id" from "deleted")')
    expect(queries[0].parameters).toEqual([ 'event-1' ])
  })

  it('lists the visible rows with their coordinates; the query keeps those on known cells (slice 064)', async () => {
    await new PostgresCellWreckageRepository().listVisible({})
    expect(queries[0].sql).toContain('inner join "cell" on "cell"."id" = "cell_wreckage"."cell_id"')
    expect(queries[0].sql).toContain('where "cell_wreckage"."visible" = $1')
    expect(queries[0].parameters).toEqual([ true ])

    queries = []
    await new PostgresCellWreckageRepository().listVisible({ include_hidden: true })
    expect(queries[0].sql).not.toContain('where')
  })

  it('upserts knowledge on (player, cell) and lists one player\'s records with coordinates', async () => {
    const repository = new PostgresWreckageKnowledgeRepository()
    await repository.upsertMany([
      {
        player_id: 'p1',
        cell_id: 'c1',
        plastic: 1,
        mushroom: 2,
        plasma: 3,
        seen_at: 1_000,
        source: WreckageSource.SPY,
      } 
    ])
    expect(queries[0].sql).toContain('on conflict ("player_id", "cell_id") do update set')

    queries = []
    await repository.listByPlayer({ player_id: 'p1' })
    expect(queries[0].sql).toContain('inner join "cell" on "cell"."id" = "wreckage_knowledge"."cell_id"')
    expect(queries[0].sql).toContain('where "wreckage_knowledge"."player_id" = $1')
  })

  it('writes nothing for empty batches', async () => {
    const repository = new PostgresWreckageKnowledgeRepository()
    await repository.upsertMany([])
    await repository.deleteMany([])
    await new PostgresCellWreckageRepository().listByCellIds({ cell_ids: [] })
    expect(queries).toHaveLength(0)
  })
})

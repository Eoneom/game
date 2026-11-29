// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00034_terraforming'
import { PostgresCellRepository } from '#adapter/database/repository/cell'
import { PostgresTerraformRepository } from '#adapter/database/repository/terraform'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 060). */
describe('terraforming persistence (slice 060)', () => {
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

  it('migration creates the improvement, project, work and report tables and the station rows; down drops them', async () => {
    await up(db as unknown as Kysely<unknown>)
    const created = queries.map(query => query.sql)
    for (const table of [
      'cell_improvement',
      'terraform_project',
      'terraform_work',
      'report_terraform',
    ]) {
      expect(created.some(sql => sql.startsWith(`create table "${table}"`))).toBe(true)
    }
    expect(created.find(sql => sql.startsWith('create table "cell_improvement"'))).toContain('"bonus" numeric(3, 2) default 0 not null')
    expect(created.find(sql => sql.startsWith('create table "cell_improvement"'))).toContain('primary key ("cell_id", "resource")')
    expect(created.some(sql => sql.includes('\'terraforming_station\', 0'))).toBe(true)
    queries = []
    await down(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql.trim())).toEqual([
      'DELETE FROM building_upgrade_queue WHERE building_code = \'terraforming_station\'',
      'DELETE FROM building WHERE code = \'terraforming_station\'',
      'drop table "report_terraform"',
      'drop index "terraform_work_movement_idx"',
      'drop table "terraform_work"',
      'drop table "terraform_project"',
      'drop table "cell_improvement"',
    ])
  })

  it('reads the improvements of the cells within bounds next to the cells', async () => {
    await new PostgresCellRepository(db).getByBounds({
      min_x: 1,
      max_x: 5,
      min_y: 1,
      max_y: 5,
    })
    expect(queries).toHaveLength(2)
    expect(queries[1].sql).toContain('from "cell_improvement" inner join "cell" on "cell"."id" = "cell_improvement"."cell_id"')
  })

  it('writes a bonus as an upsert on (cell, resource), in hundredths', async () => {
    await new PostgresCellRepository(db).saveImprovement({
      cell_id: 'cell',
      resource: 'water',
      bonus: 0.3,
      at: 0,
    })
    const [ query ] = queries
    expect(query.sql).toContain('insert into "cell_improvement"')
    expect(query.sql).toContain('on conflict ("cell_id", "resource") do update set')
    expect(query.parameters).toEqual(expect.arrayContaining([
      'cell',
      'water',
      '0.30',
    ]))
  })

  it('finds an outpost order by its convoy', async () => {
    await new PostgresTerraformRepository().findWorkByMovement('movement')
    const [ query ] = queries
    expect(query.sql).toBe('select * from "terraform_work" where "movement_id" = $1')
    expect(query.parameters).toEqual([ 'movement' ])
  })
})

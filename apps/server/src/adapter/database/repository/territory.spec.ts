// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up,
} from '#adapter/database/migrations/00041_territory'
import { PostgresTerritoryRepository } from '#adapter/database/repository/territory'
import type { DB } from '#adapter/database/types'
import {
  type CompiledQuery,
  type DatabaseConnection,
  type Driver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type QueryResult,
} from 'kysely'

/** A driver answering the migration's reads with fixed rows and recording every statement (no database). */
class ScriptedDriver implements Driver {
  constructor(private readonly answer: (sql: string) => unknown[]) {}
  async init(): Promise<void> {}
  async acquireConnection(): Promise<DatabaseConnection> {
    return {
      executeQuery: async <R>(query: CompiledQuery): Promise<QueryResult<R>> => ({ rows: this.answer(query.sql) as R[] }),
      streamQuery: async function* () {
        // Not used.
      },
    }
  }
  async beginTransaction(): Promise<void> {}
  async commitTransaction(): Promise<void> {}
  async rollbackTransaction(): Promise<void> {}
  async releaseConnection(): Promise<void> {}
  async destroy(): Promise<void> {}
}

/** Compiles the SQL against a scripted Postgres driver and records it (slice 065). */
describe('territory persistence (slice 065)', () => {
  let queries: { sql: string, parameters: readonly unknown[] }[]
  let db: Kysely<DB>
  let answer: (sql: string) => unknown[]

  beforeEach(() => {
    queries = []
    answer = () => []
    db = new Kysely<DB>({
      dialect: {
        createAdapter: () => new PostgresAdapter(),
        createDriver: () => new ScriptedDriver(sql => answer(sql)),
        createIntrospector: kysely => new PostgresIntrospector(kysely),
        createQueryCompiler: () => new PostgresQueryCompiler(),
      },
      log: event => {
        queries.push({
          sql: event.query.sql,
          parameters: event.query.parameters,
        })
      },
    })
    setRootDatabase(db)
  })

  describe('migration 00041', () => {
    const claimed_since = new Date('2026-12-01T00:00:00Z')

    it('adds the claim times, creates the tables, then fills the territory of cities and permanent outposts', async () => {
      answer = sql => {
        if (sql.includes('FROM city JOIN cell')) {
          return [
            {
              id: '00000000-0000-0000-0000-00000000000c',
              player_id: 'p1',
              x: 10,
              y: 10,
              claimed_since,
            },
          ]
        }
        if (sql.includes('FROM outpost JOIN cell')) {
          return [
            {
              id: '00000000-0000-0000-0000-00000000000a',
              player_id: 'p2',
              x: 14,
              y: 10,
              claimed_since,
            },
          ]
        }
        return []
      }
      await up(db as unknown as Kysely<unknown>)
      const sql = queries.map(query => query.sql)
      const index = (fragment: string) => sql.findIndex(statement => statement.includes(fragment))

      expect(sql[0]).toBe('alter table "city" add column "claimed_since" timestamptz default now() not null')
      expect(sql[1]).toBe('alter table "outpost" add column "claimed_since" timestamptz')
      expect(sql[2]).toBe('UPDATE outpost SET claimed_since = now() WHERE type = \'permanent\'')
      const table = sql[index('create table "territory_cell"')]
      expect(table).toContain('"cell_id" uuid primary key references "cell" ("id") on delete cascade')
      expect(table).toContain('"player_id" uuid not null references "player" ("id") on delete cascade')
      expect(table).toContain('check (location_kind IN (\'city\', \'outpost\'))')
      expect(sql[index('create unique index "territory_cell_xy_idx"')]).toContain('("x", "y")')
      expect(index('create table "report_territory_passage"')).toBeGreaterThan(0)
      expect(index('create table "report_rebase"')).toBeGreaterThan(0)
      // Camps are left out of the read: they claim nothing.
      expect(sql[index('FROM outpost JOIN cell')]).toContain('outpost.type = \'permanent\' AND outpost.claimed_since IS NOT NULL')

      const insert = queries.find(query => query.sql.includes('INSERT INTO territory_cell'))
      expect(insert).toBeDefined()
      // 6 parameters per row: 29 distinct cells. Every claim has the migration time, so (13,10) goes to the nearer seat.
      const parameters = insert?.parameters ?? []
      expect(parameters.length / 6).toBe(25 + 4)
      const rows = Array.from({ length: parameters.length / 6 }, (_, row) => parameters.slice(row * 6, row * 6 + 6))
      const at = (x: number, y: number) => rows.find(row => row[0] === x && row[1] === y)
      expect(at(13, 10)?.[2]).toBe('p2')
      expect(at(12, 10)?.[2]).toBe('p1')
      expect(at(14, 10)?.slice(2, 4)).toEqual([
        'p2',
        'outpost',
      ])
      expect(at(15, 10)?.[2]).toBe('p2')
      expect(at(10, 10)?.[5]).toEqual(claimed_since)
    })

    it('fills nothing on an empty world', async () => {
      await up(db as unknown as Kysely<unknown>)
      expect(queries.some(query => query.sql.includes('INSERT INTO territory_cell'))).toBe(false)
    })

    it('down drops the slice data, the tables and the columns', async () => {
      await down(db as unknown as Kysely<unknown>)
      expect(queries.map(query => query.sql)).toEqual([
        'DELETE FROM report WHERE type = \'territory_passage\'',
        'DELETE FROM player_counter WHERE code = \'territory_peak\'',
        'DELETE FROM player_achievement WHERE code = \'landholder\'',
        'DELETE FROM data_backfill WHERE key = \'territory\'',
        'drop table "report_rebase"',
        'drop table "report_territory_passage"',
        'drop table "territory_cell"',
        'alter table "outpost" drop column "claimed_since"',
        'alter table "city" drop column "claimed_since"',
      ])
    })
  })

  describe('repository', () => {
    const repository = new PostgresTerritoryRepository()

    it('locks with a transaction-level advisory lock', async () => {
      await repository.lock()
      expect(queries[0].sql).toBe('SELECT pg_advisory_xact_lock($1)')
    })

    it('reads claimants from cities and permanent outposts with a claim time only', async () => {
      await repository.listClaimants({
        min_x: 1,
        max_x: 10,
        min_y: 1,
        max_y: 10,
      })
      expect(queries[0].sql).toContain('FROM city JOIN cell')
      expect(queries[0].sql).toContain('outpost.type = \'permanent\' AND outpost.claimed_since IS NOT NULL')
      expect(queries[0].sql).toContain('cell.x BETWEEN')
    })

    it('matches many cells in one query and joins the seat of the claimant', async () => {
      await repository.listCellsAt([
        {
          x: 1,
          y: 2,
        },
        {
          x: 3,
          y: 4,
        },
      ])
      expect(queries).toHaveLength(1)
      expect(queries[0].sql).toContain('unnest($')
      expect(queries[0].sql).toContain('seat.id = COALESCE(city.cell_id, outpost.cell_id)')
      expect(queries[0].parameters).toContainEqual([
        1,
        3,
      ])
      expect(await repository.listCellsAt([])).toEqual([])
      expect(queries).toHaveLength(1)
    })

    it('replaces the rows of the given cells and inserts the new ones by coordinates', async () => {
      await repository.replaceCells({
        cells: [
          {
            x: 1,
            y: 2,
          },
        ],
        rows: [
          {
            x: 1,
            y: 2,
            player_id: 'p1',
            location_kind: 'city',
            location_id: 'c1',
            claimed_at: 1000,
          },
        ],
      })
      expect(queries[0].sql).toContain('DELETE FROM territory_cell')
      expect(queries[1].sql).toContain('INSERT INTO territory_cell')
      expect(queries[1].sql).toContain('JOIN cell ON cell.x = v.x AND cell.y = v.y')
    })

    it('finds whether a movement was already alerted through the passages metadata', async () => {
      await repository.hasPassageAlert({
        player_id: 'p1',
        movement_id: 'm1',
      })
      expect(queries[0].sql).toContain('metadata_json -> \'passages\' @> $')
      expect(queries[0].parameters).toContain(JSON.stringify([ { movement_id: 'm1' } ]))
    })

    it('locks the groupable passage report of the same mover', async () => {
      await repository.findGroupablePassageReport({
        player_id: 'p1',
        mover_player_id: 'p2',
        since: 0,
      })
      expect(queries[0].sql).toContain('"report"."was_read" = $')
      expect(queries[0].sql).toContain('for update')
    })
  })
})

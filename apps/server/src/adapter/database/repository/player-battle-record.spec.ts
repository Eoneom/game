// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00025_player_profiles'
import { PostgresBattleRepository } from '#adapter/database/repository/battle'
import { PostgresDataBackfillRepository } from '#adapter/database/repository/data-backfill'
import { PostgresPlayerBattleRecordRepository } from '#adapter/database/repository/player-battle-record'
import { PostgresPlayerRepository } from '#adapter/database/repository/player'
import { PostgresReportRepository } from '#adapter/database/repository/report'
import type { DB } from '#adapter/database/types'
import { EMPTY_BATTLE_RECORD } from '#core/player/battle-record'
import { PlayerEntity } from '#core/player/entity'
import { FactionCode } from '#core/faction/constant/code'
import {
  CompiledQuery,
  DatabaseConnection,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  QueryResult
} from 'kysely'

/** Dummy Postgres driver answering every query with `rows` (no database). */
class RowsDriver extends DummyDriver {
  constructor(private readonly rows: () => unknown[]) {
    super()
  }

  async acquireConnection(): Promise<DatabaseConnection> {
    const rows = this.rows
    return {
      executeQuery: async <R>(): Promise<QueryResult<R>> => ({ rows: rows() as R[] }),
      // eslint-disable-next-line require-yield
      streamQuery: async function* () {
        return
      },
    }
  }
}

/** Compiles the SQL against a dummy Postgres driver and records it (slice 054). */
describe('player profile persistence (slice 054)', () => {
  let queries: { sql: string, parameters: readonly unknown[] }[]
  let rows: unknown[]
  let db: Kysely<DB>

  beforeEach(() => {
    queries = []
    rows = []
    db = new Kysely<DB>({
      dialect: {
        createAdapter: () => new PostgresAdapter(),
        createDriver: () => new RowsDriver(() => rows),
        createIntrospector: kysely => new PostgresIntrospector(kysely),
        createQueryCompiler: () => new PostgresQueryCompiler(),
      },
      log: event => {
        queries.push({
          sql: (event.query as CompiledQuery).sql,
          parameters: event.query.parameters
        })
      },
    })
    setRootDatabase(db)
  })

  it('migration adds player.created_at backfilled from the earliest trace, the record and the backfill row', async () => {
    await up(db as unknown as Kysely<unknown>)
    const sql = queries.map(query => query.sql)
    expect(sql[0]).toBe('alter table "player" add column "created_at" timestamptz default now() not null')
    expect(sql[1]).toContain('UPDATE player p SET created_at = LEAST(')
    for (const trace of [
      'FROM battle WHERE attacker_player_id = p.id OR defender_player_id = p.id',
      'min(recorded_at) FROM report',
      'min(joined_at) FROM alliance_member',
      'min(created_at) FROM chat_message',
      'min(sent_at) FROM mail',
    ]) {
      expect(sql[1]).toContain(trace)
    }
    // LEAST ignores NULLs, and now() is the fallback for players without any trace.
    expect(sql[1]).toMatch(/now\(\)\s*\)/)
    expect(sql[2]).toContain('create table "player_battle_record"')
    expect(sql[2]).toContain('"player_id" uuid primary key references "player" ("id") on delete cascade')
    expect(sql[2]).toContain('"units_destroyed" bigint default 0 not null')
    expect(sql[2]).toContain('"biggest_battle_id" uuid references "battle" ("id")')
    expect(sql[3]).toContain('create table "data_backfill"')
    expect(sql[3]).toContain('"cutoff_at" timestamptz not null')
    expect(sql[4]).toBe('INSERT INTO data_backfill (key, cutoff_at, cursor, done_at) VALUES (\'battle_record\', now(), NULL, NULL)')
    // Ending a battle deletes its movement: the battle row must survive it.
    expect(sql[5]).toBe('alter table "battle" drop constraint "battle_movement_id_fkey"')

    queries = []
    await down(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql)).toEqual([
      'ALTER TABLE battle ADD CONSTRAINT battle_movement_id_fkey FOREIGN KEY (movement_id) REFERENCES movement (id) ON DELETE CASCADE NOT VALID',
      'drop table "data_backfill"',
      'drop table "player_battle_record"',
      'alter table "player" drop column "created_at"',
    ])
  })

  it('lets the column default date a new signup (created_at is never written)', async () => {
    await new PostgresPlayerRepository(db).create(PlayerEntity.initPlayer({
      name: 'Rivet',
      faction_code: FactionCode.THE_CONFEDERATION,
    }))
    expect(queries[0].sql).toMatch(/^insert into "player"/)
    expect(queries[0].sql).not.toContain('created_at')
  })

  it('reads the join date of a player', async () => {
    rows = [
      {
        id: 'p1',
        name: 'Rivet',
        faction_code: 'the_confederation',
        system_controlled: false,
        alliance_left_at: null,
        created_at: new Date(1_700_000_000_000),
        military_value: '0',
      } 
    ]
    const player = await new PostgresPlayerRepository(db).get('p1')
    expect(player.created_at).toBe(1_700_000_000_000)
  })

  it('upserts additive counters and replaces the biggest battle only when strictly larger', async () => {
    await new PostgresPlayerBattleRecordRepository().applyDeltas([
      {
        ...EMPTY_BATTLE_RECORD,
        player_id: 'p1',
        attacks_won: 1,
        units_destroyed: 12,
        biggest_battle_id: 'battle-1',
        biggest_battle_value: 5_000,
      },
      {
        ...EMPTY_BATTLE_RECORD,
        player_id: 'p2',
        defenses_lost: 1,
      },
    ])
    expect(queries).toHaveLength(2)
    expect(queries[0].sql).toContain('insert into "player_battle_record"')
    expect(queries[0].sql).toContain('on conflict ("player_id") do update set "attacks_won" = player_battle_record.attacks_won + excluded.attacks_won')
    expect(queries[0].sql).toContain('"units_destroyed" = player_battle_record.units_destroyed + excluded.units_destroyed')
    expect(queries[0].sql).toContain('"biggest_battle_id" = CASE WHEN excluded.biggest_battle_value > player_battle_record.biggest_battle_value THEN excluded.biggest_battle_id ELSE player_battle_record.biggest_battle_id END')
    expect(queries[0].sql).toContain('"biggest_battle_value" = GREATEST(player_battle_record.biggest_battle_value, excluded.biggest_battle_value)')
    expect(queries[0].parameters).toContain('battle-1')
    expect(queries[0].parameters).toContain(5_000)
    expect(queries[1].parameters).toContain(null)
  })

  it('converts bigint counters when reading a record', async () => {
    rows = [
      {
        player_id: 'p1',
        attacks_won: 2,
        attacks_lost: 1,
        attacks_drawn: 0,
        defenses_held: 3,
        defenses_lost: 0,
        cities_captured: 1,
        units_destroyed: '4812',
        units_lost: '2095',
        loot_taken: '900',
        biggest_battle_value: '2140000',
        biggest_battle_id: 'battle-1',
      } 
    ]
    expect(await new PostgresPlayerBattleRecordRepository().findByPlayerId({ player_id: 'p1' })).toEqual({
      attacks_won: 2,
      attacks_lost: 1,
      attacks_drawn: 0,
      defenses_held: 3,
      defenses_lost: 0,
      cities_captured: 1,
      units_destroyed: 4812,
      units_lost: 2095,
      loot_taken: 900,
      biggest_battle_id: 'battle-1',
      biggest_battle_value: 2_140_000,
    })

    rows = []
    expect(await new PostgresPlayerBattleRecordRepository().findByPlayerId({ player_id: 'p2' })).toBeNull()
  })

  it('locks the backfill row and saves the cursor and done_at', async () => {
    const repository = new PostgresDataBackfillRepository()
    await repository.getForUpdate({ key: 'battle_record' })
    expect(queries[0].sql).toMatch(/for update$/)
    await repository.saveCursor({
      key: 'battle_record',
      cursor: 'battle-9'
    })
    expect(queries[1].sql).toBe('update "data_backfill" set "cursor" = $1 where "key" = $2')
    await repository.finish({
      key: 'battle_record',
      done_at: 1_000
    })
    expect(queries[2].sql).toBe('update "data_backfill" set "done_at" = $1 where "key" = $2')
  })

  it('pages finished battles before the cutoff by (finished_at, id), after the cursor battle', async () => {
    const repository = new PostgresBattleRepository(db)
    await repository.listFinishedBefore({
      before: 5_000,
      after_battle_id: null,
      limit: 500
    })
    expect(queries[0].sql).toBe('select * from "battle" where "status" = $1 and "finished_at" is not null and "finished_at" < $2 order by "finished_at" asc, "id" asc limit $3')

    await repository.listFinishedBefore({
      before: 5_000,
      after_battle_id: 'battle-9',
      limit: 500
    })
    expect(queries[1].sql).toContain('(battle.finished_at, battle.id) > (SELECT b.finished_at, b.id FROM battle b WHERE b.id = $3)')
    expect(queries[1].parameters).toContain('battle-9')
  })

  it('reads the loot of attacker-perspective reports only', async () => {
    const repository = new PostgresReportRepository(db)
    expect(await repository.listAttackerLootByBattleIds([])).toEqual([])
    expect(queries).toHaveLength(0)

    rows = [
      {
        battle_id: 'b1',
        plastic: 10,
        mushroom: 20,
        plasma: 3,
        water: 1
      } 
    ]
    expect(await repository.listAttackerLootByBattleIds([ 'b1' ])).toEqual([
      {
        battle_id: 'b1',
        loot: {
          plastic: 10,
          mushroom: 20,
          plasma: 3,
          water: 1
        },
      } 
    ])
    expect(queries[0].sql).toContain('where "report_battle"."battle_id" in ($1) and "report_battle"."perspective" = $2')
    expect(queries[0].parameters).toEqual([
      'b1',
      'attacker'
    ])
  })

  it('adds the spy owner id from the row to spy_detected metadata (slice 030 reports lack it)', async () => {
    rows = [
      {
        report_id: 'r1',
        movement_id: 'm1',
        spy_player_id: 'spy-owner',
        target_player_id: 'me',
        target_json: {
          kind: 'city',
          coordinates: {
            x: 1,
            y: 2
          }
        },
        metadata_json: {
          spy_owner: {
            name: 'Espion',
            faction_code: 'the_confederation'
          },
          scouts_destroyed: 2
        },
      } 
    ]
    const metadata = await new PostgresReportRepository(db).getSpyMetadataByReportId('r1')
    expect(metadata).toMatchObject({
      spy_owner: {
        id: 'spy-owner',
        name: 'Espion',
        faction_code: 'the_confederation'
      },
      scouts_destroyed: 2,
    })

    rows = [
      {
        report_id: 'r2',
        movement_id: 'm2',
        spy_player_id: 'me',
        target_player_id: 'them',
        target_json: {},
        metadata_json: {
          success: true,
          tier: 1
        },
      } 
    ]
    expect(await new PostgresReportRepository(db).getSpyMetadataByReportId('r2')).not.toHaveProperty('spy_owner')
  })
})

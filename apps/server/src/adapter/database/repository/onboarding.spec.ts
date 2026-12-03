// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00038_first_steps'
import { PostgresOnboardingRepository } from '#adapter/database/repository/onboarding'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 066). */
describe('first steps persistence (slice 066)', () => {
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

  it('migration adds the tutorial columns, marks every existing player preexisting and creates player_dock_entry; down drops them', async () => {
    await up(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql)).toEqual([
      'alter table "player" add column "tutorial_state" text default \'pending\' not null check (tutorial_state IN (\'pending\', \'completed\', \'skipped\', \'preexisting\')), add column "tutorial_closed_at" timestamptz, add column "tutorial_closed_step" smallint',
      'UPDATE player SET tutorial_state = \'preexisting\'',
      'create table "player_dock_entry" ("player_id" uuid not null references "player" ("id") on delete cascade, "entry" text not null, "revealed_at" timestamptz not null, "seen_at" timestamptz, constraint "player_dock_entry_pkey" primary key ("player_id", "entry"))',
    ])
    queries = []
    await down(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql)).toEqual([
      'drop table "player_dock_entry"',
      'alter table "player" drop column "tutorial_state", drop column "tutorial_closed_at", drop column "tutorial_closed_step"',
    ])
  })

  it('stores reveals once (on conflict do nothing)', async () => {
    await new PostgresOnboardingRepository().insertDockEntries({
      player_id: 'p1',
      entries: [
        'technologies',
        'troops',
      ],
      revealed_at: 1_000,
      seen_at: null,
    })
    expect(queries[0].sql).toBe('insert into "player_dock_entry" ("player_id", "entry", "revealed_at", "seen_at") values ($1, $2, $3, $4), ($5, $6, $7, $8) on conflict ("player_id", "entry") do nothing')
  })

  it('keeps the first time an entry was seen', async () => {
    await new PostgresOnboardingRepository().markDockEntrySeen({
      player_id: 'p1',
      entry: 'journal',
      at: 1_000,
    })
    expect(queries[0].sql).toBe('update "player_dock_entry" set "seen_at" = $1 where "player_id" = $2 and "entry" = $3 and "seen_at" is null')
  })

  it('closes only a pending tutorial', async () => {
    await new PostgresOnboardingRepository().closeTutorial({
      player_id: 'p1',
      outcome: 'skipped',
      step: 2,
      at: 1_000,
    })
    expect(queries[0].sql).toBe('update "player" set "tutorial_state" = $1, "tutorial_closed_at" = $2, "tutorial_closed_step" = $3 where "id" = $4 and "tutorial_state" = $5')
    expect(queries[0].parameters).toEqual([
      'skipped',
      new Date(1_000),
      2,
      'p1',
      'pending',
    ])
  })

  it('lists for the backfill only the human players whose objective backfill is done', async () => {
    await new PostgresOnboardingRepository().listPlayersToBackfill({
      version: 1,
      objective_version: 1,
      after_id: null,
      limit: 100,
    })
    expect(queries[0].sql).toBe('select "player"."id" from "player" left join "player_counter" as "dock" on "dock"."player_id" = "player"."id" and "dock"."code" = $1 inner join "player_counter" as "objective" on "objective"."player_id" = "player"."id" and "objective"."code" = $2 where "player"."system_controlled" = $3 and "objective"."value" >= $4 and ("dock"."value" is null or "dock"."value" < $5) order by "player"."id" limit $6')
    expect(queries[0].parameters.slice(0, 2)).toEqual([
      'meta:dock_backfill_version',
      'meta:backfill_version',
    ])
  })
})

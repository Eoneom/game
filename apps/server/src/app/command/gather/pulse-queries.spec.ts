// Loads the repositories in their usual order (the generic repository imports the factory).
import { Factory } from '#app/factory'
import { setRootDatabase } from '#adapter/database/context'
import { PostgresRepository } from '#adapter/database/repository'
import type { DB } from '#adapter/database/types'
import { EngineGuildPort } from '#app/service/guild/engine'
import type { JobQueue } from '#adapter/job-queue/job-queue'
import { EngineOccupationPort } from '#app/service/occupation/engine'
import { EngineRelicPort } from '#app/service/relic/engine'
import { WorldEventService } from '#app/service/world-event'
import { progressGatherAllCities } from '#command/city/progress-gather-all'
import { progressGatherAllPermanentOutposts } from '#command/outpost/progress-gather-all'
import { BuildingCode } from '#core/building/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
// Integration test of the Postgres adapter: it drives `PostgresRepository` through a scripted Kysely driver.
// eslint-disable-next-line no-restricted-imports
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

type Rows = Record<string, Record<string, unknown>[]>

/** The table a compiled select reads, from its first `from "table"`. */
const tableOf = (sql: string): string | null => /from "([a-z_]+)"/.exec(sql)?.[1] ?? null

/** A Postgres driver with no database: selects return the scripted rows of their table, writes affect every row. */
class ScriptedDriver implements Driver {
  constructor(private readonly rows: Rows) {}

  async init(): Promise<void> {
    // No database to open.
  }

  async acquireConnection(): Promise<DatabaseConnection> {
    const rows = this.rows
    return {
      async executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
        if (/^\s*(update|insert|delete)/i.test(query.sql)) {
          return {
            rows: [],
            numAffectedRows: 1n,
          }
        }
        return { rows: (rows[tableOf(query.sql) ?? ''] ?? []) as R[] }
      },
      // eslint-disable-next-line require-yield
      async *streamQuery() {
        throw new Error('not scripted')
      },
    }
  }

  async beginTransaction(): Promise<void> {
    // Transactions are not scripted.
  }

  async commitTransaction(): Promise<void> {
    // Transactions are not scripted.
  }

  async rollbackTransaction(): Promise<void> {
    // Transactions are not scripted.
  }

  async releaseConnection(): Promise<void> {
    // One shared connection.
  }

  async destroy(): Promise<void> {
    // Nothing to close.
  }
}

const AT = new Date(0)
const NOW = 60_000

const uuid = (kind: number, index: number) => `00000000-0000-4000-8000-${String(kind).padStart(4, '0')}${String(index).padStart(8, '0')}`

const playerRow = (index: number) => ({
  id: uuid(1, index),
  name: `player-${index}`,
  faction_code: FactionCode.THE_CONFEDERATION,
  system_controlled: false,
  alliance_left_at: null,
  created_at: AT,
  guild_code: null,
  guild_joined_at: null,
  guild_left_at: null,
  guild_change_count: 0,
  guild_boost_steps: 0,
  guild_strikes_json: {},
  guild_state_json: {},
})

const cellRow = (index: number) => ({
  id: uuid(2, index),
  x: index,
  y: index,
  terrain: 'plain',
  altitude: 0,
  features: [],
  plastic_coefficient: 1,
  mushroom_coefficient: 1,
  water_coefficient: 1,
  solar_coefficient: 1,
})

const stockRow = (index: number) => ({
  id: uuid(3, index),
  cell_id: uuid(2, index),
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
  last_plastic_gather: AT,
  last_mushroom_gather: AT,
  last_plasma_gather: AT,
  last_water_gather: AT,
})

const technologyRows = (players: number) => Array.from({ length: players }, (_, index) => [
  TechnologyCode.AGRONOMY,
  TechnologyCode.STORAGE_COMPRESSION,
  TechnologyCode.OUTPOST_LOGISTICS,
].map((code, rank) => ({
  id: uuid(4, index * 10 + rank),
  player_id: uuid(1, index),
  code,
  level: 2,
}))).flat()

/**
 * `count` cities owned by `count` players (one each, so every per-player query sees `count` ids), each with producing
 * buildings; the first is occupied (normal policy) so the tribute is written, the second holds an awake relic so the
 * relic knowledge is read: the most queries a city pulse makes.
 */
const cityWorld = (count: number): Rows => ({
  player: Array.from({ length: count + 1 }, (_, index) => playerRow(index)),
  technology: technologyRows(count),
  city: Array.from({ length: count }, (_, index) => ({
    id: uuid(5, index),
    player_id: uuid(1, index),
    name: `city-${index}`,
    cell_id: uuid(2, index),
    default_combat_strategy: null,
    claimed_since: AT,
  })),
  cell: Array.from({ length: count }, (_, index) => cellRow(index)),
  resource_stock: Array.from({ length: count }, (_, index) => stockRow(index)),
  building: Array.from({ length: count }, (_, index) => [
    BuildingCode.RECYCLING_PLANT,
    BuildingCode.MUSHROOM_FARM,
    BuildingCode.SOLAR_PANEL,
    BuildingCode.PLASTIC_WAREHOUSE,
    BuildingCode.MUSHROOM_WAREHOUSE,
  ].map((code, rank) => ({
    id: uuid(6, index * 10 + rank),
    city_id: uuid(5, index),
    code,
    level: 5,
  }))).flat(),
  occupation: [
    {
      id: uuid(7, 0),
      location_kind: 'city',
      location_id: uuid(5, 0),
      cell_id: uuid(2, 0),
      x: 0,
      y: 0,
      owner_player_id: uuid(1, 0),
      occupier_player_id: uuid(1, count),
      started_at: AT,
      resistance: 10,
      resistance_at: AT,
      policy: 'normal',
      combat_strategy: 'balanced',
      tribute_plastic: 0,
      tribute_mushroom: 0,
      tribute_plasma: 0,
      tribute_water: 0,
      sabotage_carry: 0,
      sabotage_pending_json: {},
      sabotage_reported_at: AT,
      sabotage_reported_resistance: 10,
      revolt_cooldown_until: null,
      tribute_hauled: 0,
      start_battle_id: null,
      ended_at: null,
      end_reason: null,
    },
  ],
  relic_copy: count > 1
    ? [
      {
        id: uuid(8, 0),
        relic_code: 'strain_heart',
        copy_index: 1,
        state: 'held',
        dormant: false,
        player_id: uuid(1, 1),
        city_id: uuid(5, 1),
        acquired_at: AT,
        acquired_via: 'admin',
        cooldowns_json: {},
        last_transfer_at: null,
        rebuild_finishes_at: null,
        rebuild_cost_json: null,
        transit_from_city_id: null,
        transit_to_city_id: null,
        transit_arrive_at: null,
      },
    ]
    : [],
})

/** `count` permanent outposts with farmers and recyclers, one owner each. */
const outpostWorld = (count: number): Rows => ({
  player: Array.from({ length: count }, (_, index) => playerRow(index)),
  technology: technologyRows(count),
  outpost: Array.from({ length: count }, (_, index) => ({
    id: uuid(9, index),
    player_id: uuid(1, index),
    cell_id: uuid(2, index),
    type: OutpostType.PERMANENT,
    default_combat_strategy: null,
    claimed_since: AT,
  })),
  cell: Array.from({ length: count }, (_, index) => cellRow(index)),
  resource_stock: Array.from({ length: count }, (_, index) => stockRow(index)),
  troop: Array.from({ length: count }, (_, index) => [
    TroopCode.FARMER,
    TroopCode.RECYCLER,
  ].map((code, rank) => ({
    id: uuid(10, index * 10 + rank),
    player_id: uuid(1, index),
    cell_id: uuid(2, index),
    code,
    count: 20,
    movement_id: null,
  }))).flat(),
})

/**
 * Slice 072 §4.2: a gathering pulse makes a fixed number of queries whatever the settlement count. The real Postgres
 * repositories and engine ports run against a scripted driver; every compiled query is counted through Kysely's `log`.
 */
describe('gathering pulse queries', () => {
  let queries: string[]
  let emitted: string[]

  const install = (rows: Rows) => {
    queries = []
    emitted = []
    setRootDatabase(new Kysely<DB>({
      dialect: {
        createAdapter: () => new PostgresAdapter(),
        createDriver: () => new ScriptedDriver(rows),
        createIntrospector: kysely => new PostgresIntrospector(kysely),
        createQueryCompiler: () => new PostgresQueryCompiler(),
      },
      log: event => {
        queries.push(event.query.sql)
      },
    }))
    vi.spyOn(Factory, 'getRepository').mockReturnValue(new PostgresRepository())
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleCityResourcesGather: vi.fn(async () => 'job'),
      scheduleOutpostResourcesGather: vi.fn(async () => 'job'),
    } as unknown as JobQueue)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({
      emit: (event: string) => {
        emitted.push(event)
        return true
      },
    } as never)
    const world_events = new WorldEventService({} as never)
    world_events.loadModifiers([], 1)
    vi.spyOn(Factory, 'getWorldEventService').mockReturnValue(world_events)
    Factory.setRelicPort(new EngineRelicPort())
    Factory.setGuildPort(new EngineGuildPort())
    Factory.setOccupationPort(new EngineOccupationPort())
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: [ 'Date' ] })
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const tables = () => queries.map(sql => `${sql.trimStart().split(/\s/)[0].toLowerCase()} ${tableOf(sql) ?? /update (\w+)/i.exec(sql)?.[1]}`)

  it.each([
    1,
    10,
    50,
  ])('the city pulse makes the same 15 queries for %i cities', async count => {
    install(cityWorld(count))

    await progressGatherAllCities()

    expect(emitted).toHaveLength(count)
    expect(queries.length).toBeLessThanOrEqual(15)
    expect(tables().sort()).toEqual([
      'select building',
      'select cell',
      'select cell_improvement',
      'select city',
      'select occupation',
      'select occupation',
      'select player',
      'select player',
      'select relic_copy',
      'select relic_effect',
      'select resource_stock',
      'select technology',
      ...count > 1 ? [ 'select relic_knowledge' ] : [],
      'update occupation',
      'update resource_stock',
    ].sort())
  })

  it.each([
    1,
    10,
    50,
  ])('the outpost pulse makes the same 10 queries for %i outposts', async count => {
    install(outpostWorld(count))

    await progressGatherAllPermanentOutposts()

    expect(emitted).toHaveLength(count)
    expect(tables().sort()).toEqual([
      'select cell',
      'select cell_improvement',
      'select occupation',
      'select outpost',
      'select player',
      'select player',
      'select resource_stock',
      'select technology',
      'select troop',
      'update resource_stock',
    ].sort())
  })

  it('writes every stock in one `update … from (values …)`', async () => {
    install(cityWorld(3))

    await progressGatherAllCities()

    const updates = queries.filter(sql => /^\s*update resource_stock/.test(sql))
    expect(updates).toHaveLength(1)
    expect(updates[0]).toContain('from (values (')
    expect(updates[0].match(/::uuid/g)).toHaveLength(3)
  })
})

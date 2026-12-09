import type { PlayerUpkeepState } from '#core/troop/upkeep'
import { Factory } from '#app/factory'
import type { JobQueue } from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import {
  collectSystemPlayerStatsSnapshot,
  listOngoingMovementsForPlayer,
  listSystemPlayerStatsSnapshots,
} from '#app/query/admin/system-player-stats'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingEntity } from '#core/building/entity'
import { CityEntity } from '#core/city/entity'
import { DefenseCode } from '#core/defense/constant/code'
import { DefenseEntity } from '#core/defense/entity'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { EMPTY_SYSTEM_PLAYER_MEMORY, type SystemPlayerMemory } from '#core/player/system/memory'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyEntity } from '#core/technology/entity'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { MovementAction } from '#core/troop/constant/movement-action'

const NOW = 1_700_000_000_000
const AI = 'ai-1'

const resources = (plastic: number, mushroom: number, plasma = 0, water = 0) => ({
  plastic,
  mushroom,
  plasma,
  water,
})

const stockAt = (cell_id: string, amounts: ReturnType<typeof resources>) => ResourceStockEntity.create({
  id: `stock-${cell_id}`,
  cell_id,
  ...amounts,
  last_plastic_gather: NOW,
  last_mushroom_gather: NOW,
  last_plasma_gather: NOW,
  last_water_gather: NOW,
})

const troop = (id: string, code: TroopCode, count: number, extra: Partial<{ cell_id: string, movement_id: string }> = {}) => TroopEntity.create({
  id,
  code,
  count,
  player_id: AI,
  cell_id: extra.cell_id ?? null,
  movement_id: extra.movement_id ?? null,
})

/** One AI with a city, a permanent and a temporary outpost, two movements (one already arrived) and a memory. */
class StatsWorld {
  memory: SystemPlayerMemory = EMPTY_SYSTEM_PLAYER_MEMORY
  upkeep_row: PlayerUpkeepState | null = null
  pending_recruit: { troop_id: string, finish_at: number, remaining_count: number } | null = null
  city = CityEntity.create({
    id: 'city-1',
    player_id: AI,
    name: 'Core',
    cell_id: 'cell-city',
  })
  outposts = [
    OutpostEntity.create({
      id: 'outpost-temp',
      player_id: AI,
      cell_id: 'cell-temp',
      type: OutpostType.TEMPORARY,
    }),
    OutpostEntity.create({
      id: 'outpost-perm',
      player_id: AI,
      cell_id: 'cell-perm',
      type: OutpostType.PERMANENT,
    }),
  ]

  install(): this {
    const cells: Record<string, { id: string, coordinates: { x: number, y: number } }> = {
      'cell-city': {
        id: 'cell-city',
        coordinates: {
          x: 10,
          y: 10,
        },
      },
      'cell-temp': {
        id: 'cell-temp',
        coordinates: {
          x: 12,
          y: 9,
        },
      },
      'cell-perm': {
        id: 'cell-perm',
        coordinates: {
          x: 12,
          y: 3,
        },
      },
    }
    const stocks: Record<string, ResourceStockEntity> = {
      'cell-city': stockAt('cell-city', resources(900, 100, 5, 6)),
      'cell-temp': stockAt('cell-temp', resources(40, 30)),
      'cell-perm': stockAt('cell-perm', resources(2_500, 10)),
    }
    const troops_in: Record<string, TroopEntity[]> = {
      'cell-city': [
        troop('t-legion', TroopCode.LEGIONNAIRE, 5, { cell_id: 'cell-city' }),
        troop('t-explorer', TroopCode.EXPLORER, 2, { cell_id: 'cell-city' }),
      ],
      'cell-perm': [ troop('t-farmer', TroopCode.FARMER, 3, { cell_id: 'cell-perm' }) ],
    }
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      city: { list: async () => [ this.city ] },
      outpost: { list: async () => this.outposts },
      technology: {
        list: async () => [
          TechnologyEntity.create({
            id: 'tech-1',
            code: TechnologyCode.FORTIFICATION,
            player_id: AI,
            level: 1,
          }),
          TechnologyEntity.create({
            id: 'tech-2',
            code: TechnologyCode.ARCHITECTURE,
            player_id: AI,
            level: 4,
          }),
        ],
      },
      building: {
        list: async () => [
          BuildingEntity.create({
            id: 'b1',
            city_id: 'city-1',
            code: BuildingCode.MUSHROOM_FARM,
            level: 3,
          }),
          BuildingEntity.create({
            id: 'b2',
            city_id: 'city-1',
            code: BuildingCode.RECYCLING_PLANT,
            level: 5,
          }),
        ],
      },
      troop: {
        listInCell: async ({ cell_id }: { cell_id: string }) => [ ...(troops_in[cell_id] ?? []) ],
        listByMovement: async ({ movement_id }: { movement_id: string }) => movement_id === 'move-out'
          ? [ troop('t-move', TroopCode.HAULER, 4, { movement_id }) ]
          : [],
      },
      defense: {
        listByCity: async () => [
          DefenseEntity.create({
            id: 'd1',
            player_id: AI,
            city_id: 'city-1',
            code: DefenseCode.TURRET,
            count: 2,
          }),
          DefenseEntity.create({
            id: 'd2',
            player_id: AI,
            city_id: 'city-1',
            code: DefenseCode.RAMPART,
            count: 0,
          }),
        ],
      },
      resource_stock: { getByCellId: async ({ cell_id }: { cell_id: string }) => stocks[cell_id] },
      cell: { getById: async (id: string) => cells[id] },
      movement: {
        list: async () => [
          {
            id: 'move-out',
            action: MovementAction.TRANSPORT,
            origin: {
              x: 10,
              y: 10,
            },
            destination: {
              x: 12,
              y: 3,
            },
            resources: resources(50, 0),
          },
          {
            id: 'move-arrived',
            action: MovementAction.ATTACK,
            origin: {
              x: 10,
              y: 10,
            },
            destination: {
              x: 1,
              y: 1,
            },
            resources: resources(0, 0),
          },
        ],
      },
      system_player_memory: { get: async () => this.memory },
      player_upkeep: { get: async () => this.upkeep_row },
      player: {
        listSystemControlled: async () => [
          {
            id: AI,
            name: 'Alpha',
            faction_code: 'x',
          },
        ],
      },
    } as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      getPendingTroopRecruitProgress: async () => this.pending_recruit,
      getPendingTroopMovementFinish: async ({ movement_id }: { movement_id: string }) => movement_id === 'move-out' ? { execute_at: NOW + 60_000 } : null,
    } as unknown as JobQueue)
    vi.spyOn(ProductionService, 'getCityProduction').mockResolvedValue({
      cell: cells['cell-city'],
      breakdown: { earnings_per_second: resources(1, 2) },
      warehouses_capacity: {
        plastic: 1_000,
        mushroom: 50,
      },
      energy_consumption: {
        energy_consumption: 30,
        production_energy_ratio: 0.5,
      },
      energy: { energy: 60 },
    } as never)
    vi.spyOn(ProductionService, 'getOutpostProductionBreakdown').mockResolvedValue({ earnings_per_second: resources(3, 0) } as never)
    vi.spyOn(ProductionService, 'getOutpostWarehousesCapacity').mockResolvedValue({
      plastic: 2_000,
      mushroom: 500,
    } as never)
    vi.spyOn(AppService, 'assertResourceStockMatchesCityCell').mockReturnValue(undefined)
    vi.spyOn(AppService, 'getMovementCapacity').mockResolvedValue({
      used: 1,
      limit: 6,
    } as never)
    return this
  }
}

describe('system player stats (slice 058 §9 admin page)', () => {
  let world: StatsWorld

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    world = new StatsWorld()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('summarises each city: stock, capped space left, energy, troops, armed defenses and no recruitment', async () => {
    world.install()
    const snapshot = await collectSystemPlayerStatsSnapshot({
      player_id: AI,
      player_name: 'Alpha',
    })

    expect(snapshot.player_id).toBe(AI)
    expect(snapshot.player_name).toBe('Alpha')
    expect(snapshot.updated_at).toBe(NOW)
    expect(snapshot.cities).toEqual([
      {
        id: 'city-1',
        name: 'Core',
        coordinates: {
          x: 10,
          y: 10,
        },
        resources: resources(900, 100, 5, 6),
        earnings_per_second: resources(1, 2),
        energy: 60,
        energy_consumption: 30,
        production_energy_ratio: 0.5,
        warehouses_capacity: {
          plastic: 1_000,
          mushroom: 50,
        },
        // The mushroom stock is above its warehouse: no space, never negative.
        warehouse_space_remaining: {
          plastic: 100,
          mushroom: 0,
        },
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 2,
          },
          {
            code: TroopCode.LEGIONNAIRE,
            count: 5,
          },
        ],
        pending_recruitment: null,
        defenses: [
          {
            code: DefenseCode.TURRET,
            count: 2,
          },
        ],
      },
    ])
    expect(snapshot.technologies).toEqual([
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 4,
      },
      {
        code: TechnologyCode.FORTIFICATION,
        level: 1,
      },
    ])
    expect(snapshot.buildings_by_city).toEqual([
      {
        city_id: 'city-1',
        city_name: 'Core',
        buildings: expect.arrayContaining([
          {
            code: BuildingCode.MUSHROOM_FARM,
            level: 3,
          },
          {
            code: BuildingCode.RECYCLING_PLANT,
            level: 5,
          },
        ]),
      },
    ])
    expect(snapshot.movement_used).toBe(1)
    expect(snapshot.movement_limit).toBe(6)
    expect(snapshot.brain).toBeUndefined()
  })

  it('shows the running recruitment batch, and none when its stack is gone', async () => {
    world.pending_recruit = {
      troop_id: 't-legion',
      finish_at: NOW + 5_000,
      remaining_count: 3,
    }
    world.install()
    const snapshot = await collectSystemPlayerStatsSnapshot({
      player_id: AI,
      player_name: 'Alpha',
    })
    expect(snapshot.cities[0].pending_recruitment).toEqual({
      troop_code: TroopCode.LEGIONNAIRE,
      finish_at: NOW + 5_000,
      remaining_count: 3,
    })

    world.pending_recruit = {
      troop_id: 'gone',
      finish_at: NOW,
      remaining_count: 1,
    }
    const again = await collectSystemPlayerStatsSnapshot({
      player_id: AI,
      player_name: 'Alpha',
    })
    expect(again.cities[0].pending_recruitment).toBeNull()
  })

  it('sorts the outposts by coordinates; only a permanent one produces and has warehouses', async () => {
    world.install()
    const { outposts } = await collectSystemPlayerStatsSnapshot({
      player_id: AI,
      player_name: 'Alpha',
    })

    expect(outposts).toEqual([
      {
        id: 'outpost-perm',
        type: OutpostType.PERMANENT,
        coordinates: {
          x: 12,
          y: 3,
        },
        // Over its warehouse (stored before a capacity loss): kept as is, no space left.
        resources: resources(2_500, 10),
        earnings_per_second: resources(3, 0),
        warehouses_capacity: {
          plastic: 2_000,
          mushroom: 500,
        },
        warehouse_space_remaining: {
          plastic: 0,
          mushroom: 490,
        },
        troops: [
          {
            code: TroopCode.FARMER,
            count: 3,
          },
        ],
      },
      {
        id: 'outpost-temp',
        type: OutpostType.TEMPORARY,
        coordinates: {
          x: 12,
          y: 9,
        },
        resources: resources(40, 30),
        earnings_per_second: resources(0, 0),
        warehouses_capacity: {
          plastic: 0,
          mushroom: 0,
        },
        warehouse_space_remaining: {
          plastic: 0,
          mushroom: 0,
        },
        troops: [],
      },
    ])
  })

  it('lists only the movements still travelling, with their troops and cargo', async () => {
    world.install()
    expect(await listOngoingMovementsForPlayer({ player_id: AI })).toEqual([
      {
        id: 'move-out',
        action: MovementAction.TRANSPORT,
        origin: {
          x: 10,
          y: 10,
        },
        destination: {
          x: 12,
          y: 3,
        },
        arrive_at: NOW + 60_000,
        resources: resources(50, 0),
        troops: [
          {
            code: TroopCode.HAULER,
            count: 4,
          },
        ],
      },
    ])
  })

  it('shows the planner\'s brain once it has goals: pacing against the current empire, threats, attackers, abandons', async () => {
    world.memory = {
      ...EMPTY_SYSTEM_PLAYER_MEMORY,
      goals: [ { code: 'grow_city' } ] as never,
      pacing: {
        reference: null,
        cities: 2,
        outposts: 5,
        building_levels: 40,
        army_power: 10,
        computed_at: NOW - 1,
      },
      decisions: [ { at: 1 } ] as never,
      reserved_city_site: {
        x: 30,
        y: 31,
        reserved_at: 5,
      } as never,
      threats: Array.from({ length: 25 }, (_, index) => ({
        attacker_name: `Raider ${index}`,
        target: 'city',
        strength: index,
        seen_at: index,
        is_horde: false,
        extra: 'dropped',
      })) as never,
      attackers: [
        {
          name: 'Raider 0',
          attacks: 3,
          last_at: 9,
          captured: false,
          extra: 'dropped',
        },
      ] as never,
      abandoned: [
        {
          x: 4,
          y: 5,
          reason: 'lost',
          at: 8,
        },
      ] as never,
    }
    world.install()
    const { brain } = await collectSystemPlayerStatsSnapshot({
      player_id: AI,
      player_name: 'Alpha',
    })

    expect(brain?.goals).toEqual([ { code: 'grow_city' } ])
    expect(brain?.pacing).toEqual({
      reference: null,
      targets: {
        cities: 2,
        outposts: 5,
        building_levels: 40,
        army_power: 10,
      },
      current: {
        cities: 1,
        outposts: 2,
        building_levels: 8,
        army_power: expect.any(Number),
      },
      computed_at: NOW - 1,
    })
    expect(brain?.pacing?.current.army_power).toBeGreaterThan(0)
    expect(brain?.reserved_city_site).toEqual({
      x: 30,
      y: 31,
    })
    expect(brain?.threats).toHaveLength(20)
    expect(brain?.threats[0]).toEqual({
      attacker_name: 'Raider 0',
      target: 'city',
      strength: 0,
      seen_at: 0,
      is_horde: false,
    })
    expect(brain?.attackers).toEqual([
      {
        name: 'Raider 0',
        attacks: 3,
        last_at: 9,
        captured: false,
      },
    ])
    expect(brain?.abandoned).toEqual([
      {
        coordinates: {
          x: 4,
          y: 5,
        },
        reason: 'lost',
        at: 8,
      },
    ])
  })

  it('shows no pacing nor reserved site before the planner computed them', async () => {
    world.memory = {
      ...EMPTY_SYSTEM_PLAYER_MEMORY,
      goals: [ { code: 'defend' } ] as never,
    }
    world.install()
    const { brain } = await collectSystemPlayerStatsSnapshot({
      player_id: AI,
      player_name: 'Alpha',
    })
    expect(brain).toMatchObject({
      pacing: null,
      reserved_city_site: null,
      threats: [],
    })
  })

  it('snapshots every system-controlled player', async () => {
    world.install()
    const snapshots = await listSystemPlayerStatsSnapshots()
    expect(snapshots.map(snapshot => [ snapshot.player_id, snapshot.player_name ])).toEqual([ [ AI, 'Alpha' ] ])
  })
})

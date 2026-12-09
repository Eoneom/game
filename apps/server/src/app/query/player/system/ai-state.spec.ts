import type { PlayerUpkeepState } from '#core/troop/upkeep'
import { Factory } from '#app/factory'
import type { Repository } from '#app/port/repository/generic'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import * as timeline from '#app/command/troop/movement/timeline'
import {
  collectAiState,
  loadHumanRanking,
  type HumanRanking,
} from '#app/query/player/system/ai-state'
import { WorldCellCache } from '#app/query/world/world-cells'
import { BuildingListQuery } from '#query/building/list'
import { CityGetQuery } from '#query/city/get'
import { DefenseListQuery } from '#query/defense/list'
import { OutpostListQuery } from '#query/outpost/list'
import { TechnologyListQuery } from '#query/technology/list'
import { TroopListQuery } from '#query/troop/list'
import { TroopMovementIncomingQuery } from '#query/troop/movement/incoming'
import { BuildingCode } from '#core/building/constant/code'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { DefenseCode } from '#core/defense/constant/code'
import { ExchangeResource } from '#core/exchange/value/resource'
import { ExchangeSide } from '#core/exchange/value/side'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import {
  EMPTY_SYSTEM_PLAYER_MEMORY,
  type SystemPlayerMemory,
} from '#core/player/system/memory'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { CellEntity } from '#core/world/cell/entity'
import { MapKnowledge, cellIndexOf } from '#core/world/fog/knowledge'
import {
  FEATURE_BITS,
  Feature,
} from '#core/world/value/feature'
import type { Coordinates } from '#core/world/value/coordinates'
import { Terrain } from '#core/world/value/terrain'

const AI = 'ai-1'
const HUMAN = 'human-1'
const OTHER_AI = 'ai-2'
const NOW = 10_000_000
const SIDE = 40

const resources = (plastic: number, mushroom = 0, plasma = 0, water = 0) => ({
  plastic,
  mushroom,
  plasma,
  water,
})

function buildCells(): CellEntity[] {
  const cells: CellEntity[] = []
  for (let y = 1; y <= SIDE; y += 1) {
    for (let x = 1; x <= SIDE; x += 1) {
      const road = x === 11 && y === 10
      const river = x === 30 && y === 30
      cells.push(CellEntity.create({
        id: `cell-${x}-${y}`,
        coordinates: {
          x,
          y,
        },
        terrain: x === 5 && y === 5 ? Terrain.LAKE : Terrain.PLAIN,
        features: (road ? FEATURE_BITS[Feature.ROAD] : 0) | (river ? FEATURE_BITS[Feature.RIVER] : 0),
        resource_coefficient: {
          plastic: 1,
          mushroom: 2,
          plasma: 0,
          water: 1,
        },
        solar_coefficient: 1,
      }))
    }
  }
  return cells
}

/** Everything the snapshot reads, with knobs for the branches the specs exercise. */
class AiWorld {
  cells = buildCells()
  memory: SystemPlayerMemory = { ...EMPTY_SYSTEM_PLAYER_MEMORY }
  upkeep_row: PlayerUpkeepState | null = null
  cities = [
    {
      id: 'city-a',
      name: 'Core',
      coordinates: {
        x: 10,
        y: 10,
      },
    },
    {
      id: 'city-b',
      name: 'Annex',
      coordinates: {
        x: 20,
        y: 10,
      },
    },
  ]
  movements: Record<string, unknown>[] = []
  explored: Coordinates[] = [
    {
      x: 12,
      y: 12,
    },
    {
      x: 14,
      y: 10,
    },
  ]
  foreign_cities = [
    {
      city: {
        id: 'enemy-city',
        player_id: HUMAN,
      },
      coordinates: {
        x: 12,
        y: 12,
      },
    },
    {
      city: {
        id: 'hidden-city',
        player_id: HUMAN,
      },
      coordinates: {
        x: 30,
        y: 30,
      },
    },
  ]
  foreign_outposts = [
    {
      outpost: {
        id: 'ai-outpost',
        player_id: OTHER_AI,
      },
      coordinates: {
        x: 14,
        y: 10,
      },
    },
  ]
  world_events: Record<string, unknown>[] = []
  claims: { x: number, y: number, player_id: string }[] = []
  incoming: Record<string, unknown>[] = []
  player_created_at: number | null = 1_000

  repository(): Repository {
    const cellAt = (coordinates: Coordinates) => this.cells.find(cell => cell.coordinates.x === coordinates.x && cell.coordinates.y === coordinates.y)
    return {
      cell: { getByBounds: async () => this.cells },
      world: { get: async () => null },
      player: {
        get: async () => ({
          id: AI,
          name: 'Alpha',
          faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
          created_at: this.player_created_at,
        }),
        listByIds: async (ids: string[]) => ids.filter(id => id === HUMAN || id === OTHER_AI).map(id => ({
          id,
          name: id === HUMAN ? 'Human' : 'Beta',
          faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
          system_controlled: id !== HUMAN,
          created_at: id === HUMAN ? 500 : 0,
        })),
        getByName: async (name: string) => {
          if (name !== 'Human') {
            throw new Error('player:not-found')
          }
          return {
            id: HUMAN,
            name,
          }
        },
      },
      system_player_memory: { get: async () => this.memory },
      player_upkeep: { get: async () => this.upkeep_row },
      city: {
        list: async () => this.cities.map(city => ({
          id: city.id,
          name: city.name,
        })),
        listInBounds: async () => [
          ...this.cities.map(city => ({
            city: {
              id: city.id,
              player_id: AI,
            },
            coordinates: city.coordinates,
          })),
          ...this.foreign_cities,
        ],
        listAll: async () => [
          {
            id: 'h1',
            player_id: HUMAN,
          },
          {
            id: 'h2',
            player_id: HUMAN,
          },
        ],
      },
      outpost: { listInBounds: async () => this.foreign_outposts },
      movement: { list: async () => this.movements },
      map_knowledge: { get: async () => ({ knowledge: MapKnowledge.fromIndices(this.explored.map(cellIndexOf)) }) },
      exchange: {
        listOpenByPlayer: async () => [
          {
            id: 'order-1',
            city_id: 'city-a',
            side: ExchangeSide.SELL,
            resource: ExchangeResource.PLASTIC,
            lots: 4,
            filled_lots: 1,
            price: 30,
            created_at: 5,
          },
        ],
        bestLevels: async () => [
          {
            side: ExchangeSide.BUY,
            resource: ExchangeResource.PLASTIC,
            price: 20,
          },
          {
            side: ExchangeSide.SELL,
            resource: ExchangeResource.MUSHROOM,
            price: 40,
          },
        ],
        lastTrade: async ({ resource }: { resource: ExchangeResource }) => resource === ExchangeResource.PLASMA ? { price: 90 } : null,
      },
      troop: {
        listByMovementIds: async () => [
          {
            movement_id: 'move-attack',
            code: TroopCode.LEGIONNAIRE,
            count: 6,
          },
          {
            movement_id: 'move-reinforce',
            code: TroopCode.LEGIONNAIRE,
            count: 3,
          },
        ],
        listInCell: async ({ cell_id }: { cell_id: string }) => cell_id === 'cell-16-16'
          ? [
            {
              code: TroopCode.LEGIONNAIRE,
              count: 2,
              movement_id: null,
            },
            {
              code: TroopCode.HAULER,
              count: 1,
              movement_id: 'm',
            },
          ]
          : [
            {
              code: TroopCode.SEEKER,
              count: 4,
              movement_id: null,
            },
          ],
      },
      field_post: {
        listByPlayers: async () => [
          {
            id: 'post-1',
            stance: 'watch',
            coordinates: {
              x: 25,
              y: 25,
            },
            cell_id: 'cell-25-25',
          },
        ],
      },
      site: {
        listActivePublic: async () => [
          {
            coordinates: {
              x: 11,
              y: 11,
            },
          },
        ],
      },
      world_event: { listByStatuses: async () => this.world_events },
      wreckage_knowledge: {
        listByPlayer: async () => [
          {
            cell_id: 'cell-13-10',
            coordinates: {
              x: 13,
              y: 10,
            },
            plastic: 50,
            mushroom: 0,
            plasma: 0,
          },
          {
            cell_id: 'cell-14-14',
            coordinates: {
              x: 14,
              y: 14,
            },
            plastic: 0,
            mushroom: 0,
            plasma: 0,
          },
        ],
      },
      report: {
        listLatestSpyIntel: async () => [
          {
            coordinates: {
              x: 12,
              y: 12,
            },
            recorded_at: 77,
            metadata: {
              troops: [
                {
                  code: TroopCode.LEGIONNAIRE,
                  count: 9,
                },
              ],
              resources: resources(100),
            },
          },
        ],
      },
      ranking: {
        listHumanPlayers: async () => [
          {
            id: HUMAN,
            name: 'Human',
            military_value: 0,
          },
          {
            id: 'human-2',
            name: 'Small',
            military_value: 0,
          },
        ],
        listHumanBuildingLevels: async () => [
          {
            player_id: HUMAN,
            code: BuildingCode.RECYCLING_PLANT,
            level: 20,
          },
          {
            player_id: 'human-2',
            code: BuildingCode.RECYCLING_PLANT,
            level: 2,
          },
        ],
        listHumanTechnologyLevels: async () => [],
        listHumanTroopCounts: async () => [
          {
            player_id: HUMAN,
            code: TroopCode.LEGIONNAIRE,
            count: 10,
          },
        ],
        listHumanDefenseCounts: async () => [],
      },
      cellAt,
    } as unknown as Repository
  }

  install(): this {
    WorldCellCache.reset()
    vi.spyOn(Factory, 'getRepository').mockReturnValue(this.repository())
    vi.spyOn(Factory, 'getTerritoryPort').mockReturnValue({ claimsInBounds: async () => this.claims } as never)
    vi.spyOn(Factory, 'getOccupationPort').mockReturnValue({ fullMilitiaFor: async ({ id }: { id: string }) => id === 'enemy-city' ? 12 : 0 } as never)
    vi.spyOn(CityGetQuery.prototype, 'run').mockImplementation(async ({ city_id }) => {
      const city = this.cities.find(entry => entry.id === city_id)!
      return {
        maximum_building_levels: 150,
        building_levels_used: 30,
        cell: this.cells.find(cell => cell.coordinates.x === city.coordinates.x && cell.coordinates.y === city.coordinates.y),
        resource_stock: resources(1_000, 2_000, 3, 4),
        warehouses_capacity: {
          plastic: 10_000,
          mushroom: 8_000,
        },
        earnings_per_second: resources(1, 2),
        energy: 500,
        energy_consumption: 100,
        production_energy_ratio: 1,
      } as never
    })
    vi.spyOn(BuildingListQuery.prototype, 'run').mockImplementation(async ({ city_id }) => (city_id === 'city-a'
      ? {
        buildings: [
          {
            code: BuildingCode.RECYCLING_PLANT,
            level: 5,
            upgrade_at: NOW + 1,
          },
          {
            code: BuildingCode.UNDERGROUND_SHELTER,
            level: 2,
          },
        ],
        upgrade_queue: [
          { building_code: BuildingCode.RECYCLING_PLANT },
          { building_code: BuildingCode.MUSHROOM_FARM },
        ],
      }
      : {
        buildings: [
          {
            code: BuildingCode.RECYCLING_PLANT,
            level: 1,
          },
        ],
        upgrade_queue: [],
      }) as never)
    vi.spyOn(TroopListQuery.prototype, 'run').mockImplementation(async ({ location }) => {
      const first = location.type === 'city' && location.city_id === 'city-a'
      return {
        troops: [
          {
            id: 't1',
            code: TroopCode.HAULER,
            count: 10,
            movement_id: null,
          },
          {
            id: 't2',
            code: TroopCode.LEGIONNAIRE,
            count: 5,
            movement_id: null,
          },
          {
            id: 't3',
            code: TroopCode.SEEKER,
            count: 7,
            movement_id: 'elsewhere',
          },
        ],
        exchange_reservations: [
          {
            troop_code: TroopCode.HAULER,
            count: 4,
          },
        ],
        route_reservations: [
          {
            troop_code: TroopCode.HAULER,
            count: 6,
          },
        ],
        pending_recruitment: first
          ? {
            troop_id: 't2',
            remaining_count: 3,
          }
          : null,
        recruit_queue_limit: 3,
        recruit_queue: first
          ? [
            {
              troop_code: TroopCode.LEGIONNAIRE,
              count: 2,
            },
          ]
          : [],
      } as never
    })
    vi.spyOn(DefenseListQuery.prototype, 'run').mockImplementation(async ({ city_id }) => ({
      capacity: {
        total: 40,
        used: 8,
        queued: 2,
      },
      pending_build: null,
      build_queue: city_id === 'city-a' ? [ { id: 'q' } ] : [],
      defenses: [
        {
          code: DefenseCode.TURRET,
          count: 4,
        },
        {
          code: DefenseCode.RAMPART,
          count: 0,
        },
      ],
      costs: {
        [DefenseCode.TURRET]: {
          resource: resources(10),
        },
      },
    }) as never)
    vi.spyOn(TechnologyListQuery.prototype, 'run').mockResolvedValue({
      technologies: [
        {
          code: TechnologyCode.ARCHITECTURE,
          level: 3,
          research_at: NOW + 5,
        },
        {
          code: TechnologyCode.FORTIFICATION,
          level: 1,
        },
      ],
      research_queue: [ { technology_code: TechnologyCode.ARCHITECTURE } ],
    } as never)
    vi.spyOn(OutpostListQuery.prototype, 'run').mockResolvedValue({
      outposts: [
        {
          id: 'outpost-1',
          type: OutpostType.PERMANENT,
        },
        {
          id: 'outpost-far',
          type: OutpostType.TEMPORARY,
        },
        {
          id: 'outpost-broken',
          type: OutpostType.TEMPORARY,
        },
      ],
      cells: [
        this.cells.find(cell => cell.id === 'cell-16-16'),
        this.cells.find(cell => cell.id === 'cell-40-40'),
      ],
      resource_stocks: [
        resources(5, 6, 7, 8),
        resources(0),
        resources(0),
      ],
      count_limit: 9,
    } as never)
    vi.spyOn(ProductionService, 'getOutpostWarehousesCapacity').mockResolvedValue({
      plastic: 2_000,
      mushroom: 1_500,
      water: 0,
    } as never)
    vi.spyOn(AppService, 'getMovementCapacity').mockResolvedValue({
      used: 2,
      limit: 8,
    } as never)
    vi.spyOn(TroopMovementIncomingQuery.prototype, 'run').mockImplementation(async () => ({ movements: this.incoming }) as never)
    vi.spyOn(timeline, 'loadMovementTimeline').mockResolvedValue({
      positionAt: () => ({
        cell: {
          x: 11,
          y: 11,
        },
      }),
    } as never)
    return this
  }
}

const ranking = (overrides: Partial<HumanRanking> = {}): HumanRanking => ({
  scores: new Map([ [ HUMAN, 400 ] ]),
  created_at: new Map([ [ HUMAN, 500 ] ]),
  top: null,
  ...overrides,
})

describe('loadHumanRanking (slice 058)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('scores every human and keeps the strongest as the pacing reference', async () => {
    new AiWorld().install()
    const result = await loadHumanRanking()

    expect(result.scores.get(HUMAN)).toBeGreaterThan(result.scores.get('human-2') ?? Infinity)
    expect(result.created_at.get(HUMAN)).toBe(500)
    expect(result.created_at.get('human-2')).toBeNull()
    expect(result.top).toMatchObject({
      player_id: HUMAN,
      name: 'Human',
      cities: 2,
      building_levels: 20,
    })
    expect(result.top?.army_power).toBeGreaterThan(0)
  })
})

describe('collectAiState (slice 058 snapshot)', () => {
  let world: AiWorld

  beforeEach(() => {
    world = new AiWorld()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    WorldCellCache.reset()
  })

  const collect = (overrides: Partial<HumanRanking> = {}) => collectAiState({
    player_id: AI,
    now: NOW,
    tick_interval_ms: 60_000,
    ranking: ranking(overrides),
  })

  it('answers null for an empire without city', async () => {
    world.cities = []
    world.install()
    expect(await collect()).toBeNull()
  })

  it('reads each city: levels, projected levels, room, free garrison, recruitment and defenses', async () => {
    world.memory = {
      ...EMPTY_SYSTEM_PLAYER_MEMORY,
      city_seen_at: { 'city-b': 4_242 },
    }
    world.install()
    const state = (await collect())!

    expect(state.player).toEqual({
      id: AI,
      name: 'Alpha',
      faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
      created_at: 1_000,
    })
    const [ capital, annex ] = state.cities
    expect(capital).toMatchObject({
      id: 'city-a',
      is_capital: true,
      founded_at: 1_000,
      cell: {
        x: 10,
        y: 10,
        mushroom: 2,
      },
      levels: {
        [BuildingCode.RECYCLING_PLANT]: 5,
        [BuildingCode.UNDERGROUND_SHELTER]: 2,
      },
      projected: {
        [BuildingCode.RECYCLING_PLANT]: 7,
        [BuildingCode.UNDERGROUND_SHELTER]: 2,
        [BuildingCode.MUSHROOM_FARM]: 1,
      },
      stock: resources(1_000, 2_000, 3, 4),
      capacity: {
        plastic: 10_000,
        mushroom: 8_000,
      },
      // 10 haulers − 4 on the Bourse − 6 on a route; the seekers are away.
      garrison: {
        [TroopCode.LEGIONNAIRE]: 5,
      },
      // A running batch: 0 + min(2, 3 − 1 queued).
      recruit_slots: 2,
      recruiting: {
        [TroopCode.LEGIONNAIRE]: 5,
      },
      defense: {
        capacity: 40,
        used_points: 8,
        queued_points: 2,
        building: true,
        counts: { [DefenseCode.TURRET]: 4 },
        unit_costs: { [DefenseCode.TURRET]: resources(10) },
      },
      open_orders: 1,
      shelter_level: 2,
    })
    expect(annex).toMatchObject({
      id: 'city-b',
      is_capital: false,
      founded_at: 4_242,
      recruit_slots: 3,
      recruiting: {},
      open_orders: 0,
      shelter_level: 0,
      defense: { building: false },
    })
  })

  it('reads technologies, research slots, movement capacity, posts, the Bourse and the pacing', async () => {
    world.install()
    const state = (await collect())!

    expect(state.technologies).toEqual({
      [TechnologyCode.ARCHITECTURE]: 3,
      [TechnologyCode.FORTIFICATION]: 1,
    })
    expect(state.projected_technologies).toEqual({
      [TechnologyCode.ARCHITECTURE]: 5,
      [TechnologyCode.FORTIFICATION]: 1,
    })
    expect(state.research_slots).toBeLessThanOrEqual(2)
    expect(state.movement_used).toBe(2)
    expect(state.movement_limit).toBe(8)
    expect(state.outpost_limit).toBe(9)
    expect(state.posts).toEqual([
      {
        id: 'post-1',
        stance: 'watch',
        coordinates: {
          x: 25,
          y: 25,
        },
        troops: { [TroopCode.SEEKER]: 4 },
      },
    ])
    expect(state.market).toEqual({
      last_price: { [ExchangeResource.PLASMA]: 90 },
      best_bid: { [ExchangeResource.PLASTIC]: 20 },
      best_ask: { [ExchangeResource.MUSHROOM]: 40 },
      orders: [
        {
          id: 'order-1',
          city_id: 'city-a',
          side: ExchangeSide.SELL,
          resource: ExchangeResource.PLASTIC,
          lots: 4,
          filled_lots: 1,
          price: 30,
          created_at: 5,
        },
      ],
    })
    expect(state.pacing.reference).toBeNull()
    expect(state.pacing.computed_at).toBe(NOW)
    expect(state.own_score).toBeGreaterThan(0)
    expect(state.army_power).toBeGreaterThan(0)
    expect(state.tick_interval_ms).toBe(60_000)
  })

  it('keeps fresh pacing from memory and only refreshes the outpost target', async () => {
    world.memory = {
      ...EMPTY_SYSTEM_PLAYER_MEMORY,
      pacing: {
        reference: null,
        cities: 4,
        outposts: 1,
        building_levels: 999,
        army_power: 33,
        computed_at: NOW - 1,
      },
    }
    world.install()
    const state = (await collect())!

    expect(state.pacing).toEqual({
      reference: null,
      cities: 4,
      outposts: 9,
      building_levels: 999,
      army_power: 33,
      computed_at: NOW - 1,
    })
  })

  it('recomputes the pacing when the strongest human changed', async () => {
    world.memory = {
      ...EMPTY_SYSTEM_PLAYER_MEMORY,
      pacing: {
        reference: null,
        cities: 4,
        outposts: 1,
        building_levels: 999,
        army_power: 33,
        computed_at: NOW - 1,
      },
    }
    world.install()
    const state = (await collect({
      top: {
        player_id: HUMAN,
        name: 'Human',
        score: 400,
        cities: 3,
        building_levels: 200,
        army_power: 10,
      },
    }))!

    expect(state.pacing.reference?.player_id).toBe(HUMAN)
    expect(state.pacing.computed_at).toBe(NOW)
  })

  it('describes the cells within reach: exploration, occupation, roads, water, sites, enemies and territory', async () => {
    world.claims = [
      {
        x: 12,
        y: 11,
        player_id: HUMAN,
      },
      {
        x: 10,
        y: 11,
        player_id: AI,
      },
    ]
    world.install()
    const state = (await collect())!
    const cell = (x: number, y: number) => state.known_cells.find(entry => entry.x === x && entry.y === y)

    expect(cell(10, 10)).toMatchObject({
      steps: 0,
      nearest_city_id: 'city-a',
      occupied: true,
      road_near: true,
      claimed_by_other: false,
    })
    expect(cell(20, 10)).toMatchObject({
      steps: 0,
      nearest_city_id: 'city-b',
    })
    expect(cell(12, 12)).toMatchObject({
      explored: true,
      occupied: true,
      enemy_steps: 0,
    })
    expect(cell(11, 11)).toMatchObject({
      explored: false,
      public_site: true,
      adjacent_to_settlement: true,
    })
    expect(cell(12, 11)?.claimed_by_other).toBe(true)
    expect(cell(12, 11)?.territory_share).toBeLessThan(1)
    expect(cell(6, 6)?.water_near).toBe(true)
    expect(cell(10, 20)?.water_near).toBe(false)
    expect(cell(5, 5)).toBeUndefined()
  })

  it('counts every cell whole when no territory is claimed', async () => {
    world.install()
    const state = (await collect())!
    expect(state.known_cells.every(cell => cell.territory_share === 1 && cell.claimed_by_other === false)).toBe(true)
  })

  it('reads the outposts with their free troops, stock and the troops heading there', async () => {
    world.memory = {
      ...EMPTY_SYSTEM_PLAYER_MEMORY,
      outpost_seen_at: { 'outpost-1': 123 },
    }
    world.movements = [
      {
        id: 'move-reinforce',
        action: MovementAction.BASE,
        origin: {
          x: 10,
          y: 10,
        },
        destination: {
          x: 16,
          y: 16,
        },
        resources: resources(0),
        is_return: false,
        started_at: NOW - 10,
        arrive_at: NOW + 10,
        combat_strategy: null,
      },
    ]
    world.install()
    const state = (await collect())!

    expect(state.outposts).toHaveLength(2)
    const [ near, far ] = state.outposts
    expect(near).toMatchObject({
      id: 'outpost-1',
      type: OutpostType.PERMANENT,
      cell: {
        x: 16,
        y: 16,
      },
      troops: { [TroopCode.LEGIONNAIRE]: 2 },
      stock: resources(5, 6, 7, 8),
      capacity: {
        plastic: 2_000,
        mushroom: 1_500,
      },
      incoming: { [TroopCode.LEGIONNAIRE]: 3 },
      seen_at: 123,
      road_near: false,
      claimed_by_other: false,
    })
    expect(near.steps).toBeGreaterThan(0)
    expect(far).toMatchObject({
      id: 'outpost-far',
      seen_at: NOW,
      incoming: {},
    })
    // Out of reach: 1.25 × the octile distance to the nearest city.
    expect(far.steps).toBeCloseTo(1.25 * (30 + 0.414 * 20))
  })

  it('places the AI\'s own attacks on their current cell, and only those', async () => {
    world.movements = [
      {
        id: 'move-attack',
        action: MovementAction.ATTACK,
        origin: {
          x: 10,
          y: 10,
        },
        destination: {
          x: 12,
          y: 12,
        },
        resources: resources(0),
        is_return: false,
        started_at: NOW - 10,
        arrive_at: NOW + 10,
        combat_strategy: 'balanced',
      },
      {
        id: 'move-back',
        action: MovementAction.ATTACK,
        origin: {
          x: 12,
          y: 12,
        },
        destination: {
          x: 10,
          y: 10,
        },
        resources: resources(5),
        is_return: true,
        started_at: NOW - 10,
        arrive_at: NOW + 10,
        combat_strategy: null,
      },
    ]
    world.install()
    const state = (await collect())!

    expect(state.movements).toEqual([
      expect.objectContaining({
        id: 'move-attack',
        troops: { [TroopCode.LEGIONNAIRE]: 6 },
        current: {
          x: 11,
          y: 11,
        },
        combat_strategy: 'balanced',
      }),
      expect.objectContaining({
        id: 'move-back',
        troops: {},
        current: null,
        resources: resources(5),
      }),
    ])
  })

  it('knows the explored foreign settlements with their owner, spy intel and full militia', async () => {
    world.install()
    const state = (await collect())!

    expect(state.settlements).toHaveLength(2)
    const human_city = state.settlements.find(entry => entry.id === 'enemy-city')!
    expect(human_city).toMatchObject({
      kind: 'city',
      player_id: HUMAN,
      player_name: 'Human',
      is_human: true,
      owner_score: 400,
      owner_created_at: 500,
      full_militia: 12,
      intel: {
        recorded_at: 77,
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 9,
          },
        ],
        defenses: null,
        resources: resources(100),
        shelter_hidden: null,
        militia: null,
      },
    })
    expect(human_city.distance).toBeCloseTo(2 + 0.414 * 2)
    const ai_outpost = state.settlements.find(entry => entry.id === 'ai-outpost')!
    expect(ai_outpost).toMatchObject({
      kind: 'outpost',
      is_human: false,
      owner_score: state.own_score,
      owner_created_at: null,
      intel: null,
      full_militia: 0,
    })
  })

  it('announces every human city during a « Nuit des cendres », explored or not', async () => {
    world.world_events = [
      {
        id: 'ash',
        code: 'ash_night',
        status: 'active',
        point: null,
        params: {},
        state: {},
      },
    ]
    world.install()
    const state = (await collect())!

    expect(state.ash_night_active).toBe(true)
    expect(state.settlements.map(entry => entry.id).sort()).toEqual([
      'ai-outpost',
      'enemy-city',
      'hidden-city',
    ])
  })

  it('reads no owner nor intel when no foreign settlement is known', async () => {
    world.foreign_cities = []
    world.foreign_outposts = []
    world.install()
    const state = (await collect())!

    expect(state.settlements).toEqual([])
    expect(state.known_cells.every(cell => cell.enemy_steps === null)).toBe(true)
  })

  it('maps incoming attacks with their target, attacker and path, and skips interceptions', async () => {
    world.incoming = [
      {
        id: 'in-1',
        kind: 'attack',
        target: {
          kind: BattleTargetKind.CITY,
          id: 'city-a',
          coordinates: {
            x: 10,
            y: 10,
          },
        },
        arrive_at: NOW + 50,
        origin: {
          x: 1,
          y: 1,
        },
        attacker: { name: 'Human' },
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 3,
          },
        ],
        unit_count: 3,
        world_event_id: null,
        path: [
          [ 1, 1 ],
          [ 3, 1 ],
        ],
      },
      {
        id: 'in-2',
        kind: 'attack',
        target: {
          kind: BattleTargetKind.OUTPOST,
          id: 'outpost-1',
          coordinates: {
            x: 16,
            y: 16,
          },
        },
        arrive_at: NOW + 60,
        attacker: { name: 'Ghost' },
        world_event_id: 'horde-1',
      },
      {
        id: 'in-3',
        kind: 'attack',
        target: {
          kind: BattleTargetKind.FIELD,
          id: 'post-1',
          coordinates: {
            x: 25,
            y: 25,
          },
        },
        arrive_at: NOW + 70,
        attacker: null,
        world_event_id: null,
      },
      {
        id: 'in-4',
        kind: 'interception',
        target: {
          kind: BattleTargetKind.MOVEMENT,
          id: 'm',
          coordinates: {
            x: 9,
            y: 9,
          },
        },
        arrive_at: NOW + 80,
        attacker: { name: 'Human' },
        world_event_id: null,
      },
    ]
    world.install()
    const state = (await collect())!

    expect(state.incoming).toEqual([
      {
        id: 'in-1',
        target_kind: 'city',
        target_id: 'city-a',
        coordinates: {
          x: 10,
          y: 10,
        },
        arrive_at: NOW + 50,
        origin: {
          x: 1,
          y: 1,
        },
        attacker_player_id: HUMAN,
        attacker_name: 'Human',
        troops: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 3,
          },
        ],
        unit_count: 3,
        is_horde: false,
        path: [
          {
            x: 1,
            y: 1,
          },
          {
            x: 2,
            y: 1,
          },
          {
            x: 3,
            y: 1,
          },
        ],
      },
      {
        id: 'in-2',
        target_kind: 'outpost',
        target_id: 'outpost-1',
        coordinates: {
          x: 16,
          y: 16,
        },
        arrive_at: NOW + 60,
        origin: null,
        attacker_player_id: null,
        attacker_name: 'Ghost',
        troops: null,
        unit_count: null,
        is_horde: true,
        path: null,
      },
      expect.objectContaining({
        id: 'in-3',
        target_kind: 'field',
        attacker_name: null,
        attacker_player_id: null,
      }),
    ])
  })

  it('keeps the active caravans with lots and a price for the faction, and the non-empty wreckage', async () => {
    world.world_events = [
      {
        id: 'caravan-1',
        code: 'merchant_caravan',
        status: 'active',
        point: {
          x: 15,
          y: 15,
        },
        params: {
          resource: ExchangeResource.PLASTIC,
          prices: { [FactionCode.THE_TECHNOLOGICAL_SINGULARITY]: 7 },
          total_lots: 10,
        },
        state: { sold_lots: 4 },
      },
      {
        id: 'caravan-sold-out',
        code: 'merchant_caravan',
        status: 'active',
        point: {
          x: 15,
          y: 16,
        },
        params: {
          resource: ExchangeResource.PLASTIC,
          prices: { [FactionCode.THE_TECHNOLOGICAL_SINGULARITY]: 7 },
          total_lots: 2,
        },
        state: { sold_lots: 2 },
      },
      {
        id: 'caravan-no-price',
        code: 'merchant_caravan',
        status: 'active',
        point: {
          x: 15,
          y: 17,
        },
        params: { resource: ExchangeResource.MUSHROOM },
        state: {},
      },
      {
        id: 'caravan-no-point',
        code: 'merchant_caravan',
        status: 'active',
        point: null,
        params: { resource: ExchangeResource.MUSHROOM },
        state: {},
      },
    ]
    world.install()
    const state = (await collect())!

    expect(state.ash_night_active).toBe(false)
    expect(state.caravans).toEqual([
      {
        world_event_id: 'caravan-1',
        coordinates: {
          x: 15,
          y: 15,
        },
        resource: ExchangeResource.PLASTIC,
        price: 7,
        lots_left: 6,
      },
    ])
    expect(state.wreckage).toEqual([
      {
        cell_id: 'cell-13-10',
        coordinates: {
          x: 13,
          y: 10,
        },
        plastic: 50,
        mushroom: 0,
        plasma: 0,
        distance: 3,
      },
    ])
  })

  it('falls back to now for an empire without creation date', async () => {
    world.player_created_at = null
    world.install()
    const state = (await collect())!
    expect(state.player.created_at).toBe(NOW)
    expect(state.cities[0].founded_at).toBe(NOW)
  })
})

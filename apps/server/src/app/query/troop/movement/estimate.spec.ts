import { TroopMovementEstimateQuery } from '#app/query/troop/movement/estimate'
import * as shared from '#app/command/troop/movement/shared'
import { Factory } from '#app/factory'
import { AppService } from '#app/service'
import { Repository } from '#app/port/repository/generic'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import { TroopCode } from '#core/troop/constant/code'
import { WorldService } from '#core/world/service'
import { TroopService } from '#core/troop/service'
import { id } from '#shared/identification'
import { MovementAction } from '#core/troop/constant/movement-action'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { emptyExplorationRepositories } from '#app/test-support/exploration'
import type { TerritoryPort } from '#app/port/territory'
import { FactionCode } from '#core/faction/constant/code'
import { MapKnowledge } from '#core/world/fog/knowledge'

describe('TroopMovementEstimateQuery', () => {
  const origin = {
    x: 0,
    y: 0 
  }
  const destination = {
    x: 1,
    y: 0 
  }
  const player_id = 'player-1'
  const destination_cell_id = id()
  let repository: Pick<Repository, 'cell' | 'resource_stock'>
  let destination_cell: CellEntity

  beforeEach(() => {
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1
    })
    const origin_cell = CellEntity.create({
      id: id(),
      coordinates: origin,
      terrain: Terrain.FOREST,
      resource_coefficient: {
        plastic: 1,
        mushroom: 1,
        plasma: 0
      },
      solar_coefficient: 1
    })
    destination_cell = CellEntity.create({
      id: destination_cell_id,
      coordinates: destination,
      terrain: Terrain.FOREST,
      resource_coefficient: {
        plastic: 1,
        mushroom: 1,
        plasma: 0
      },
      solar_coefficient: 1
    })
    repository = {
      ...emptyExplorationRepositories(),
      cell: {
        getCell: vi.fn().mockImplementation(async ({ coordinates }) => {
          if (coordinates.x === destination.x && coordinates.y === destination.y) {
            return destination_cell
          }
          return origin_cell
        })
      } as unknown as Repository['cell'],
      resource_stock: { getByCellId: vi.fn() } as unknown as Repository['resource_stock'] 
    }
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('gives a local collect the fixed 300 s pickup duration, and carriers their capacity (slice 048)', async () => {
    const estimate = await new TroopMovementEstimateQuery().run({
      origin,
      destination: origin,
      troop_codes: [ TroopCode.LIGHT_TRANSPORTER ],
      troops: [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2
        } 
      ],
      player_id,
      action: MovementAction.COLLECT,
    })

    expect(estimate.duration).toBe(scaleGameDurationMs(300_000) / 1000)
    expect(estimate.transport_capacity).toBe(20_000)
  })

  it('returns the planned path, its route summary and a duration from its cost (slice 055)', async () => {
    Factory.setRoutePort({
      plan: vi.fn().mockResolvedValue({
        distance: 30_000,
        cells: [
          origin,
          {
            x: origin.x + 1,
            y: origin.y,
          },
          {
            x: origin.x + 2,
            y: origin.y + 1,
          },
        ],
        road_steps: 1,
      }),
      isPassable: vi.fn().mockResolvedValue(true),
      cumulativeCosts: vi.fn().mockResolvedValue([]),
    })
    const troop_codes = [ TroopCode.EXPLORER ]

    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes,
      player_id
    })

    expect(result.distance).toBe(30_000)
    expect(result.duration).toBe(TroopService.getMovementDuration({
      distance: 30_000,
      troop_codes
    }) / 1000)
    expect(result.route).toEqual({
      steps: 2,
      road_steps: 1,
    })
    expect(result.path).toEqual([
      [
        origin.x,
        origin.y,
      ],
      [
        origin.x + 1,
        origin.y,
      ],
      [
        origin.x + 2,
        origin.y + 1,
      ],
    ])
  })

  it('plans the preview with the player\'s known cells, so its duration hides unmapped roads (slice 064)', async () => {
    const known = MapKnowledge.fromIndices([ 3 ])
    const knownCells = vi.spyOn(Factory.getFogPort(), 'knownCells').mockResolvedValue(known)
    const plan = vi.fn().mockResolvedValue({
      distance: 30_000,
      cells: [
        origin,
        destination,
      ],
      road_steps: 0,
    })
    Factory.setRoutePort({
      plan,
      isPassable: vi.fn().mockResolvedValue(true),
      cumulativeCosts: vi.fn().mockResolvedValue([]),
      reach: vi.fn(),
    })

    await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.EXPLORER ],
      player_id
    })

    expect(knownCells).toHaveBeenCalledWith(player_id)
    expect(plan).toHaveBeenCalledWith({
      origin,
      destination,
      known,
    })
  })

  it('refuses an unreachable destination (slice 055)', async () => {
    Factory.setRoutePort({
      plan: vi.fn().mockResolvedValue(null),
      isPassable: vi.fn().mockResolvedValue(false),
      cumulativeCosts: vi.fn().mockResolvedValue([]),
    })

    await expect(new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.EXPLORER ],
      player_id
    })).rejects.toThrow('movement:unreachable')
  })

  it('returns distance, duration in seconds, and speed', async () => {
    const troop_codes = [ TroopCode.EXPLORER ]
    const distance = WorldService.getDistance({
      origin: destination,
      destination: origin
    })
    const duration_ms = TroopService.getMovementDuration({
      distance,
      troop_codes
    })
    const speed = TroopService.getSlowestSpeed({ troop_codes })

    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes,
      player_id 
    })

    expect(result.distance).toBe(distance)
    expect(result.speed).toBe(speed)
    expect(result.duration).toBe(duration_ms / 1000)
    expect(result.transport_capacity).toBe(TroopService.getTransportCapacity(TroopCode.EXPLORER))
    expect(result.destination_capacity_exceeded).toBe(false)
    // Neutral faction, no Propulsion tactique (slice 045 summary).
    expect(result.modifiers).toEqual({
      propulsion_level: 0,
      non_combat_speed_multiplier: 1,
      carrier_capacity_multiplier: 1,
      relic_speed_multiplier: 1,
    })
    expect(repository.cell.getCell).toHaveBeenCalledWith({ coordinates: origin })
    expect(repository.cell.getCell).toHaveBeenCalledWith({ coordinates: destination })
  })

  it('lists the world event lines and multiplies the duration by them: storm and wind (slices 053, 076)', async () => {
    const troop_codes = [ TroopCode.EXPLORER ]
    const lines = [
      {
        code: 'radioactive_storm' as const,
        multiplier: 1.25,
      },
      {
        code: 'tailwind' as const,
        multiplier: 0.8,
      },
    ]
    const getMovementWorldEvent = vi.spyOn(Factory.getWorldEventService(), 'getMovementWorldEvent').mockReturnValue(lines)
    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes,
      player_id,
    })
    expect(getMovementWorldEvent).toHaveBeenCalledWith(origin, destination, expect.any(Number))
    expect(result.world_events).toEqual(lines)
    expect(result.duration).toBe(TroopService.getMovementDuration({
      distance: WorldService.getDistance({
        origin,
        destination,
      }),
      troop_codes,
      duration_multiplier: 1.25 * 0.8,
    }) / 1000)
    getMovementWorldEvent.mockRestore()
  })

  it('shows the Confederation logistics bonus on non-combat movements and carriers (slice 039)', async () => {
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1.1,
      non_combat_speed: 1.05
    })
    const distance = WorldService.getDistance({
      origin: destination,
      destination: origin
    })

    const transport = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.LIGHT_TRANSPORTER ],
      troops: [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2
        }
      ],
      player_id
    })
    expect(AppService.getLogisticsModifier).toHaveBeenCalledWith({ player_id })
    expect(transport.speed).toBe(TroopService.getSpeed(TroopCode.LIGHT_TRANSPORTER) * 1.05)
    expect(transport.transport_capacity).toBe(2 * 11000)
    expect(transport.duration).toBe(TroopService.getMovementDuration({
      distance,
      troop_codes: [ TroopCode.LIGHT_TRANSPORTER ],
      non_combat_speed_multiplier: 1.05
    }) / 1000)

    // A combat unit in the movement: normal speed, carriers still carry more.
    const attack = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [
        TroopCode.LEGIONNAIRE,
        TroopCode.LIGHT_TRANSPORTER
      ],
      player_id
    })
    expect(attack.speed).toBe(TroopService.getSpeed(TroopCode.LIGHT_TRANSPORTER))
    expect(attack.transport_capacity).toBe(11000)
    expect(attack.modifiers).toEqual({
      propulsion_level: 0,
      non_combat_speed_multiplier: 1.05,
      carrier_capacity_multiplier: 1.1,
      relic_speed_multiplier: 1,
    })
  })

  it('applies the player tactical_propulsion level to combat troops', async () => {
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(5)
    const troop_codes = [ TroopCode.LEGIONNAIRE ]
    const distance = WorldService.getDistance({
      origin: destination,
      destination: origin
    })

    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes,
      player_id
    })

    expect(AppService.getTacticalPropulsionLevel).toHaveBeenCalledWith({ player_id })
    expect(result.modifiers.propulsion_level).toBe(5)
    expect(result.speed).toBe(TroopService.getSpeed(TroopCode.LEGIONNAIRE) * 1.2)
    expect(result.duration).toBe(TroopService.getMovementDuration({
      distance,
      troop_codes,
      propulsion_level: 5
    }) / 1000)
    expect(result.duration).toBeLessThan(TroopService.getMovementDuration({
      distance,
      troop_codes
    }) / 1000)
  })

  it('returns transport capacity from troop counts when provided', async () => {
    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.LIGHT_TRANSPORTER ],
      troops: [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2
        }
      ],
      player_id 
    })

    expect(result.transport_capacity).toBe(TroopService.getTotalTransportCapacity({
      troops: [
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2
        }
      ]
    }))
    expect(result.destination_capacity_exceeded).toBe(false)
  })

  it('returns destination_capacity_exceeded false when resources are empty', async () => {
    const resolve = vi.spyOn(shared, 'resolveOwnedDepositTarget')

    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.EXPLORER ],
      player_id,
      resources: {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0
      } 
    })

    expect(result.destination_capacity_exceeded).toBe(false)
    expect(resolve).not.toHaveBeenCalled()
  })

  it('returns destination_capacity_exceeded false when destination is not owned', async () => {
    vi.spyOn(shared, 'resolveOwnedDepositTarget').mockResolvedValue(null)

    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.EXPLORER ],
      player_id,
      resources: {
        plastic: 100,
        mushroom: 0,
        plasma: 0
      } 
    })

    expect(result.destination_capacity_exceeded).toBe(false)
    expect(repository.resource_stock.getByCellId).not.toHaveBeenCalled()
  })

  it('returns destination_capacity_exceeded false when cargo fits remaining space', async () => {
    vi.spyOn(shared, 'resolveOwnedDepositTarget').mockResolvedValue({
      cell_id: destination_cell_id,
      warehouses_capacity: {
        plastic: 1000,
        mushroom: 1000,
        plasma: 0
      } 
    })
    vi.mocked(repository.resource_stock.getByCellId).mockResolvedValue({
      plastic: 400,
      mushroom: 200,
      plasma: 0 
    } as never)

    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.EXPLORER ],
      player_id,
      resources: {
        plastic: 100,
        mushroom: 50,
        plasma: 0
      } 
    })

    expect(result.destination_capacity_exceeded).toBe(false)
    expect(repository.resource_stock.getByCellId).toHaveBeenCalledWith({ cell_id: destination_cell_id })
  })

  it('returns destination_capacity_exceeded true when cargo overflows remaining space', async () => {
    vi.spyOn(shared, 'resolveOwnedDepositTarget').mockResolvedValue({
      cell_id: destination_cell_id,
      warehouses_capacity: {
        plastic: 1000,
        mushroom: 1000,
        plasma: 0
      } 
    })
    vi.mocked(repository.resource_stock.getByCellId).mockResolvedValue({
      plastic: 950,
      mushroom: 0,
      plasma: 0 
    } as never)

    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.EXPLORER ],
      player_id,
      resources: {
        plastic: 100,
        mushroom: 0,
        plasma: 0
      } 
    })

    expect(result.destination_capacity_exceeded).toBe(true)
  })

  it('returns destination_capacity_exceeded true when water goes to an outpost, which stores none (slice 035)', async () => {
    vi.spyOn(shared, 'resolveOwnedDepositTarget').mockResolvedValue({
      cell_id: destination_cell_id,
      warehouses_capacity: {
        plastic: 1000,
        mushroom: 1000,
        water: 0,
      },
    })
    vi.mocked(repository.resource_stock.getByCellId).mockResolvedValue({
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    } as never)

    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.EXPLORER ],
      player_id,
      resources: {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 10,
      },
    })

    expect(result.destination_capacity_exceeded).toBe(true)
  })

  it('returns destination_capacity_exceeded false for water to a city (unlimited storage, slice 035)', async () => {
    vi.spyOn(shared, 'resolveOwnedDepositTarget').mockResolvedValue({
      cell_id: destination_cell_id,
      warehouses_capacity: {
        plastic: 1000,
        mushroom: 1000,
      },
    })
    vi.mocked(repository.resource_stock.getByCellId).mockResolvedValue({
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 1_000_000,
    } as never)

    const result = await new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.EXPLORER ],
      player_id,
      resources: {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 10,
      },
    })

    expect(result.destination_capacity_exceeded).toBe(false)
  })

  describe('crosses_foreign_territory (slice 065)', () => {
    const claimedBy = (owner: string) => {
      vi.spyOn(Factory, 'getTerritoryPort').mockReturnValue({
        claimsAt: vi.fn().mockResolvedValue(new Map([
          [
            `${destination.x}:${destination.y}`,
            {
              ...destination,
              player_id: owner,
              location_kind: 'city',
              location_id: 'city',
              claimed_at: 1,
              seat: destination,
            },
          ],
        ])),
      } as unknown as TerritoryPort)
      Object.assign(repository, {
        player: {
          get: vi.fn().mockResolvedValue({
            id: player_id,
            faction_code: FactionCode.THE_CONFEDERATION,
          }),
          listByIds: vi.fn().mockResolvedValue([
            {
              id: player_id,
              name: 'Me',
              faction_code: FactionCode.THE_CONFEDERATION,
              system_controlled: false,
            },
            {
              id: 'other',
              name: 'Voisin secret',
              faction_code: FactionCode.THE_ASH_LITURGY,
              system_controlled: false,
            },
          ]),
        },
        alliance: {
          listTagsByPlayerIds: vi.fn().mockResolvedValue([]),
        },
      })
    }

    const estimate = () => new TroopMovementEstimateQuery().run({
      origin,
      destination,
      troop_codes: [ TroopCode.EXPLORER ],
      player_id,
    })

    it('flags a path through the visible land of another player, without naming them', async () => {
      claimedBy('other')
      const result = await estimate()
      expect(result.crosses_foreign_territory).toBe(true)
      expect(JSON.stringify(result)).not.toContain('Voisin secret')
    })

    it('ignores the sender own land and a path without territory', async () => {
      claimedBy(player_id)
      expect((await estimate()).crosses_foreign_territory).toBe(false)
      vi.restoreAllMocks()
      vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
      vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
      vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
        transport_capacity: 1,
        non_combat_speed: 1
      })
      expect((await estimate()).crosses_foreign_territory).toBe(false)
    })
  })
})

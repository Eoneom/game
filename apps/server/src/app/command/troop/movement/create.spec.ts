import type { MockInstance } from 'vitest'
import { MapKnowledge } from '#core/world/fog/knowledge'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { Factory } from '#app/factory'
import { AppService } from '#app/service'
import { JobQueue } from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { TroopRepository } from '#app/port/repository/troop'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostError } from '#core/outpost/error'
import { encodePath } from '#core/world/path/encoding'
import { AppEvent } from '#core/events'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MovementKind } from '#core/troop/constant/movement-kind'
import { TroopEntity } from '#core/troop/entity'
import { CombatError } from '#core/combat/error'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { FactionCode } from '#core/faction/constant/code'
import { TroopError } from '#core/troop/error'
import { TroopService } from '#core/troop/service'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import { id } from '#shared/identification'
import assert from 'assert'
import type { TerritoryPort } from '#app/port/territory'
import { TerritoryError } from '#core/territory/error'
import { emptyExplorationRepositories } from '#app/test-support/exploration'

describe('createTroopMovement', () => {
  const player_id = id()
  const cell_id = id()
  const origin = {
    x: 1,
    y: 2 }
  const destination = {
    x: 4,
    y: 5 }

  let origin_troop: TroopEntity
  let cell: CellEntity
  let troopCreate: MockInstance
  let troopUpdateOne: MockInstance
  let troopDelete: MockInstance
  let movementCreate: MockInstance
  let outpostDelete: MockInstance
  let searchByCell: MockInstance
  let listInCell: MockInstance
  let scheduleTroopMovementFinish: MockInstance
  let repository: Pick<Repository, 'cell' | 'city' | 'troop' | 'outpost' | 'movement' | 'exchange'>
  let listReservedInCell: MockInstance

  let getMovementCapacity: MockInstance

  beforeEach(() => {
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1
    })
    getMovementCapacity = vi.spyOn(AppService, 'getMovementCapacity').mockResolvedValue({
      used: 0,
      limit: 5
    })
    origin_troop = TroopEntity.create({
      id: id(),
      code: TroopCode.EXPLORER,
      count: 10,
      player_id,
      cell_id,
      movement_id: null
    })

    cell = CellEntity.create({
      id: cell_id,
      coordinates: origin,
      terrain: Terrain.FOREST,
      resource_coefficient: {
        plastic: 0.1,
        mushroom: 0.1,
        plasma: 0
      },
      solar_coefficient: 1 })

    troopCreate = vi.fn().mockResolvedValue(undefined)
    troopUpdateOne = vi.fn().mockResolvedValue(undefined)
    troopDelete = vi.fn().mockResolvedValue(undefined)
    movementCreate = vi.fn().mockResolvedValue(undefined)
    outpostDelete = vi.fn().mockResolvedValue(undefined)
    searchByCell = vi.fn().mockResolvedValue(null)
    listInCell = vi.fn().mockResolvedValue([ origin_troop ])
    scheduleTroopMovementFinish = vi.fn().mockResolvedValue('job-id')
    listReservedInCell = vi.fn().mockResolvedValue([])

    repository = {
      ...emptyExplorationRepositories(),
      player: { get: vi.fn().mockResolvedValue({ system_controlled: false }) } as unknown as Repository['player'],
      cell: { getCell: vi.fn().mockResolvedValue(cell) } as unknown as Repository['cell'],
      city: { searchByCell: vi.fn().mockResolvedValue(null) } as unknown as Repository['city'],
      troop: {
        listInCell,
        create: troopCreate,
        updateOne: troopUpdateOne,
        delete: troopDelete } as unknown as Repository['troop'],
      outpost: {
        searchByCell,
        delete: outpostDelete } as unknown as Repository['outpost'],
      movement: { create: movementCreate } as unknown as Repository['movement'],
      exchange: { listReservedInCell } as unknown as Repository['exchange'] }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleTroopMovementFinish } as unknown as JobQueue)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit: vi.fn() } as any)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function callCreate(move_troops: { code: TroopCode; count: number }[]) {
    return createTroopMovement({
      player_id,
      origin,
      destination,
      action: MovementAction.EXPLORE,
      move_troops })
  }

  describe('terrain routes (slice 055)', () => {
    const route_cells = [
      origin,
      {
        x: 2,
        y: 3,
      },
      {
        x: 3,
        y: 4,
      },
      destination,
    ]

    it('stores the planned path and uses its cost as the distance', async () => {
      Factory.setRoutePort({
        plan: vi.fn().mockResolvedValue({
          distance: 42_000,
          cells: route_cells,
          road_steps: 1,
        }),
        isPassable: vi.fn().mockResolvedValue(true),
        cumulativeCosts: vi.fn().mockResolvedValue([]),
      })
      const created = vi.spyOn(TroopService, 'createMovement')

      await callCreate([
        {
          code: TroopCode.EXPLORER,
          count: 1,
        },
      ])

      expect(created).toHaveBeenCalledWith(expect.objectContaining({
        distance: 42_000,
        path: encodePath(route_cells),
      }))
      expect(movementCreate.mock.calls[0][0].path).toBe('1,2:b3')
    })

    it('plans the path with the player\'s known cells, read once (slice 064)', async () => {
      const known = MapKnowledge.fromIndices([ 5 ])
      const knownCells = vi.spyOn(Factory.getFogPort(), 'knownCells').mockResolvedValue(known)
      const plan = vi.fn().mockResolvedValue({
        distance: 42_000,
        cells: route_cells,
        road_steps: 0,
      })
      Factory.setRoutePort({
        plan,
        isPassable: vi.fn().mockResolvedValue(true),
        cumulativeCosts: vi.fn().mockResolvedValue([]),
        reach: vi.fn(),
      })

      await callCreate([
        {
          code: TroopCode.EXPLORER,
          count: 1,
        },
      ])

      expect(knownCells).toHaveBeenCalledTimes(1)
      expect(knownCells).toHaveBeenCalledWith(player_id)
      expect(plan).toHaveBeenCalledWith({
        origin,
        destination,
        known,
      })
    })

    it('refuses a destination without any path: movement:unreachable', async () => {
      Factory.setRoutePort({
        plan: vi.fn().mockResolvedValue(null),
        isPassable: vi.fn().mockResolvedValue(false),
        cumulativeCosts: vi.fn().mockResolvedValue([]),
      })

      await assert.rejects(() => callCreate([
        {
          code: TroopCode.EXPLORER,
          count: 1,
        },
      ]), new RegExp(TroopError.MOVEMENT_UNREACHABLE))
      expect(movementCreate).not.toHaveBeenCalled()
    })

    it('refuses a camp on sea, lake or peaks: outpost:terrain-not-allowed', async () => {
      for (const terrain of [
        Terrain.SEA,
        Terrain.LAKE,
        Terrain.PEAK,
      ]) {
        repository.cell.getCell = vi.fn().mockResolvedValue(CellEntity.create({
          id: id(),
          coordinates: destination,
          terrain,
          resource_coefficient: {
            plastic: 1,
            mushroom: 1,
            plasma: 1,
            water: 1,
          },
          solar_coefficient: 1,
        }))
        await assert.rejects(() => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.BASE,
          move_troops: [
            {
              code: TroopCode.EXPLORER,
              count: 1,
            },
          ],
        }), new RegExp(OutpostError.TERRAIN_NOT_ALLOWED))
      }
    })
  })

  describe('movement cap', () => {
    it('should reject explore and base when the player is at the movement limit', async () => {
      getMovementCapacity.mockResolvedValue({
        used: 5,
        limit: 5
      })

      for (const action of [
        MovementAction.EXPLORE,
        MovementAction.BASE,
      ]) {
        await assert.rejects(
          () => createTroopMovement({
            player_id,
            origin,
            destination,
            action,
            move_troops: [
              {
                code: TroopCode.EXPLORER,
                count: 1
              }
            ],
          }),
          new RegExp(TroopError.MOVEMENT_LIMIT_REACHED)
        )
      }

      assert.strictEqual(movementCreate.mock.calls.length, 0)
      assert.strictEqual(scheduleTroopMovementFinish.mock.calls.length, 0)
    })

    it('should reject when the player is over the limit after losing a city', async () => {
      getMovementCapacity.mockResolvedValue({
        used: 6,
        limit: 5
      })

      await assert.rejects(
        () => callCreate([
          {
            code: TroopCode.EXPLORER,
            count: 1
          }
        ]),
        new RegExp(TroopError.MOVEMENT_LIMIT_REACHED)
      )
      assert.strictEqual(movementCreate.mock.calls.length, 0)
    })

    it('should create the movement while a slot is left', async () => {
      getMovementCapacity.mockResolvedValue({
        used: 5,
        limit: 6
      })

      await callCreate([
        {
          code: TroopCode.EXPLORER,
          count: 1
        }
      ])

      assert.strictEqual(movementCreate.mock.calls.length, 1)
      expect(getMovementCapacity).toHaveBeenCalledWith({ player_id })
    })
  })

  describe('exchange (slice 035)', () => {
    it('should not let carriers reserved for the exchange leave the city', async () => {
      const carriers = TroopEntity.create({
        id: id(),
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 5,
        player_id,
        cell_id,
        movement_id: null
      })
      listInCell.mockResolvedValue([ carriers ])
      listReservedInCell.mockResolvedValue([
        {
          troop_code: TroopCode.LIGHT_TRANSPORTER,
          count: 3
        }
      ])

      await assert.rejects(
        () => callCreate([
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 3
          }
        ]),
        new RegExp(TroopError.NOT_ENOUGH_TROOPS)
      )
      expect(listReservedInCell).toHaveBeenCalledWith({
        cell_id,
        player_id
      })

      await callCreate([
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 2
        }
      ])
      expect(movementCreate).toHaveBeenCalledTimes(1)
      // The whole stack row keeps the reserved carriers on the cell.
      expect(troopUpdateOne).toHaveBeenCalledWith(expect.objectContaining({
        id: carriers.id,
        count: 3
      }))
    })

    it('should refuse exchange convoys from players', async () => {
      await assert.rejects(
        () => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.EXCHANGE,
          move_troops: [
            {
              code: TroopCode.EXPLORER,
              count: 1
            }
          ],
        }),
        new RegExp(TroopError.MOVEMENT_ACTION_NOT_IMPLEMENTED)
      )
      expect(movementCreate).not.toHaveBeenCalled()
    })
  })

  it('should reject when origin does not have enough troops', async () => {
    listInCell = vi.fn().mockResolvedValue([
      TroopEntity.create({
        ...origin_troop,
        count: 3 }) ])
    repository.troop = {
      ...repository.troop,
      listInCell } as unknown as Repository['troop']

    await assert.rejects(
      () => callCreate([
        {
          code: TroopCode.EXPLORER,
          count: 5
        }
      ]),
      new RegExp(TroopError.NOT_ENOUGH_TROOPS)
    )

    assert.strictEqual(movementCreate.mock.calls.length, 0)
    assert.strictEqual(troopCreate.mock.calls.length, 0)
    assert.strictEqual(scheduleTroopMovementFinish.mock.calls.length, 0)
  })

  it('should create movement and update origin troops on partial move without outpost', async () => {
    const before = Date.now()
    const result = await callCreate([
      {
        code: TroopCode.EXPLORER,
        count: 5
      }
    ])

    assert.strictEqual(result.deleted_outpost_id, undefined)
    assert.strictEqual(movementCreate.mock.calls.length, 1)

    const movement = movementCreate.mock.calls[0][0]
    assert.strictEqual(result.movement_id, movement.id)
    // A player order is an outgoing movement (slice 045).
    assert.strictEqual(movement.is_return, false)
    assert.strictEqual(movement.getKind(), MovementKind.OUTGOING)
    // Departure is the creation time (slice 044 `departure_at`).
    assert.ok(movement.started_at >= before && movement.started_at <= Date.now())
    assert.strictEqual(movement.player_id, player_id)
    assert.strictEqual(movement.action, MovementAction.EXPLORE)
    assert.deepStrictEqual(movement.origin, origin)
    assert.deepStrictEqual(movement.destination, destination)

    assert.strictEqual(troopCreate.mock.calls.length, 1)
    const created_troop = troopCreate.mock.calls[0][0]
    assert.strictEqual(created_troop.movement_id, movement.id)
    assert.strictEqual(created_troop.code, TroopCode.EXPLORER)
    assert.strictEqual(created_troop.count, 5)

    assert.strictEqual(troopUpdateOne.mock.calls.length, 1)
    const [ updated_origin ] = troopUpdateOne.mock.calls[0]
    assert.strictEqual(updated_origin.id, origin_troop.id)
    assert.strictEqual(updated_origin.count, 5)

    assert.strictEqual(outpostDelete.mock.calls.length, 0)
    assert.strictEqual(troopDelete.mock.calls.length, 0)

    assert.strictEqual(scheduleTroopMovementFinish.mock.calls.length, 1)
    const scheduled = scheduleTroopMovementFinish.mock.calls[0][0]
    assert.strictEqual(scheduled.player_id, player_id)
    assert.strictEqual(scheduled.movement_id, movement.id)
    assert.ok(typeof scheduled.execute_at === 'number')
  })

  it('should delete temporary outpost and origin troops when cell is fully emptied', async () => {
    const outpost_id = id()
    const temporary_outpost = OutpostEntity.create({
      id: outpost_id,
      player_id,
      cell_id,
      type: OutpostType.TEMPORARY })
    searchByCell = vi.fn().mockResolvedValue(temporary_outpost)
    repository.outpost = {
      searchByCell,
      delete: outpostDelete } as unknown as Repository['outpost']

    const result = await callCreate([
      {
        code: TroopCode.EXPLORER,
        count: 10
      }
    ])

    assert.strictEqual(result.deleted_outpost_id, outpost_id)
    assert.strictEqual(outpostDelete.mock.calls[0][0], outpost_id)
    assert.strictEqual(troopDelete.mock.calls[0][0], origin_troop.id)
    assert.strictEqual(troopUpdateOne.mock.calls.length, 0)
  })

  it('should emit OutpostDeleted event when temporary outpost is deleted', async () => {
    const outpost_id = id()
    const mockEmit = vi.fn()
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit: mockEmit } as any)

    const temporary_outpost = OutpostEntity.create({
      id: outpost_id,
      player_id,
      cell_id,
      type: OutpostType.TEMPORARY })
    searchByCell = vi.fn().mockResolvedValue(temporary_outpost)
    repository.outpost = {
      searchByCell,
      delete: outpostDelete } as unknown as Repository['outpost']

    await callCreate([
      {
        code: TroopCode.EXPLORER,
        count: 10
      }
    ])

    assert.strictEqual(mockEmit.mock.calls.length, 1)
    assert.strictEqual(mockEmit.mock.calls[0][0], AppEvent.OutpostDeleted)
    assert.deepStrictEqual(mockEmit.mock.calls[0][1], {
      player_id,
      outpost_id
    })
  })

  it('should not emit OutpostDeleted event when no outpost is deleted', async () => {
    const mockEmit = vi.fn()
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit: mockEmit } as any)

    await callCreate([
      {
        code: TroopCode.EXPLORER,
        count: 5
      }
    ])

    assert.strictEqual(mockEmit.mock.calls.length, 0)
  })

  it('should not delete outpost when temporary outpost remains garrisoned after partial move', async () => {
    const temporary_outpost = OutpostEntity.create({
      id: id(),
      player_id,
      cell_id,
      type: OutpostType.TEMPORARY })
    searchByCell = vi.fn().mockResolvedValue(temporary_outpost)
    repository.outpost = {
      searchByCell,
      delete: outpostDelete } as unknown as Repository['outpost']

    await callCreate([
      {
        code: TroopCode.EXPLORER,
        count: 5
      }
    ])

    assert.strictEqual(outpostDelete.mock.calls.length, 0)
    assert.strictEqual(troopDelete.mock.calls.length, 0)
    assert.strictEqual(troopUpdateOne.mock.calls.length, 1)
  })

  it('should not delete permanent outpost when cell is fully emptied', async () => {
    const permanent_outpost = OutpostEntity.create({
      id: id(),
      player_id,
      cell_id,
      type: OutpostType.PERMANENT })
    searchByCell = vi.fn().mockResolvedValue(permanent_outpost)
    repository.outpost = {
      searchByCell,
      delete: outpostDelete } as unknown as Repository['outpost']

    const result = await callCreate([
      {
        code: TroopCode.EXPLORER,
        count: 10
      }
    ])

    assert.strictEqual(result.deleted_outpost_id, undefined)
    assert.strictEqual(outpostDelete.mock.calls.length, 0)
    assert.strictEqual(troopDelete.mock.calls.length, 0)
    assert.strictEqual(troopUpdateOne.mock.calls.length, 1)
  })

  describe('transport', () => {
    let stockUpdateOne: MockInstance
    let stock: ReturnType<typeof import('#core/resources/resource-stock/entity').ResourceStockEntity.create>

    beforeEach(async () => {
      const { ResourceStockEntity } = await import('#core/resources/resource-stock/entity')
      const { now } = await import('#shared/time')
      stock = ResourceStockEntity.create({
        id: id(),
        cell_id,
        plastic: 5000,
        mushroom: 5000,
        plasma: 10,
        water: 40,
        last_plastic_gather: now(),
        last_mushroom_gather: now(),
        last_plasma_gather: now(),
        last_water_gather: now(),
      })
      stockUpdateOne = vi.fn().mockResolvedValue(undefined)
      repository = {
        ...emptyExplorationRepositories(),
        player: { get: vi.fn().mockResolvedValue({ system_controlled: false }) } as unknown as Repository['player'],
        ...repository,
        resource_stock: {
          getByCellId: vi.fn().mockResolvedValue(stock),
          updateOne: stockUpdateOne } } as unknown as typeof repository
      vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    })

    it('should reject transport without resources', async () => {
      await assert.rejects(
        () => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.TRANSPORT,
          move_troops: [
            {
              code: TroopCode.LIGHT_TRANSPORTER,
              count: 1
            }
          ],
          resources: {
            plastic: 0,
            mushroom: 0,
            plasma: 0,
            water: 0
          } }),
        new RegExp(TroopError.TRANSPORT_RESOURCES_REQUIRED)
      )
    })

    it('should reject when cargo exceeds transport capacity', async () => {
      await assert.rejects(
        () => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.TRANSPORT,
          move_troops: [
            {
              code: TroopCode.EXPLORER,
              count: 1
            }
          ],
          resources: {
            plastic: 201,
            mushroom: 0,
            plasma: 0,
            water: 0
          } }),
        new RegExp(TroopError.TRANSPORT_CAPACITY_EXCEEDED)
      )
    })

    it('carries 10 % more with Confederation carriers and snapshots the non-combat speed bonus (slice 039)', async () => {
      listInCell.mockResolvedValue([
        TroopEntity.create({
          id: id(),
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 1,
          player_id,
          cell_id,
          movement_id: null
        })
      ])
      // 5 000 + 5 000 + 40 water × 2 = 10 080: above one light transporter (10 000), within 11 000.
      const params = {
        player_id,
        origin,
        destination,
        action: MovementAction.TRANSPORT,
        move_troops: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 1
          }
        ],
        resources: {
          plastic: 5000,
          mushroom: 5000,
          plasma: 0,
          water: 40
        }
      }
      await assert.rejects(() => createTroopMovement(params), new RegExp(TroopError.TRANSPORT_CAPACITY_EXCEEDED))

      vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
        transport_capacity: 1.1,
        non_combat_speed: 1.05
      })
      const createMovement = vi.spyOn(TroopService, 'createMovement')
      await createTroopMovement(params)

      assert.strictEqual(movementCreate.mock.calls.length, 1)
      assert.strictEqual(createMovement.mock.calls[0][0].non_combat_speed_multiplier, 1.05)
      assert.strictEqual(createMovement.mock.calls[0][0].propulsion_level, 0)
    })

    it('should reject when weighted plasma load exceeds transport capacity', async () => {
      await assert.rejects(
        () => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.TRANSPORT,
          move_troops: [
            {
              code: TroopCode.EXPLORER,
              count: 1
            }
          ],
          resources: {
            plastic: 0,
            mushroom: 0,
            plasma: 3,
            water: 0
          } }),
        new RegExp(TroopError.TRANSPORT_CAPACITY_EXCEEDED)
      )
    })

    it('should allow plasma that fits within weighted transport capacity', async () => {
      await createTroopMovement({
        player_id,
        origin,
        destination,
        action: MovementAction.TRANSPORT,
        move_troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1
          }
        ],
        resources: {
          plastic: 0,
          mushroom: 0,
          plasma: 2,
          water: 0
        } })

      assert.strictEqual(movementCreate.mock.calls.length, 1)
      const movement = movementCreate.mock.calls[0][0]
      assert.deepStrictEqual(movement.resources, {
        plastic: 0,
        mushroom: 0,
        plasma: 2,
        water: 0
      })
      assert.strictEqual(stockUpdateOne.mock.calls.length, 1)
      const updated = stockUpdateOne.mock.calls[0][0]
      assert.strictEqual(updated.plasma, 8)
    })

    it('should carry water, deduct it from the origin stock and store it as cargo (slice 035)', async () => {
      await createTroopMovement({
        player_id,
        origin,
        destination,
        action: MovementAction.TRANSPORT,
        move_troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1
          }
        ],
        resources: {
          plastic: 0,
          mushroom: 0,
          plasma: 0,
          water: 30,
        },
      })

      const movement = movementCreate.mock.calls[0][0]
      assert.strictEqual(movement.resources.water, 30)
      const updated = stockUpdateOne.mock.calls[0][0]
      assert.strictEqual(updated.water, 10)
    })

    it('should reject water beyond the origin stock (slice 035)', async () => {
      const { CityError } = await import('#core/city/error')
      await assert.rejects(
        createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.TRANSPORT,
          move_troops: [
            {
              code: TroopCode.EXPLORER,
              count: 1
            }
          ],
          resources: {
            plastic: 0,
            mushroom: 0,
            plasma: 0,
            water: 41,
          },
        }),
        new RegExp(CityError.NOT_ENOUGH_RESOURCES)
      )
    })

    it('should reject resources on non-transport actions', async () => {
      await assert.rejects(
        () => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.EXPLORE,
          move_troops: [
            {
              code: TroopCode.EXPLORER,
              count: 1
            }
          ],
          resources: {
            plastic: 10,
            mushroom: 0,
            plasma: 0,
            water: 0
          } }),
        new RegExp(TroopError.TRANSPORT_RESOURCES_NOT_ALLOWED)
      )
    })

    it('should reject transport when the player is at the movement limit', async () => {
      getMovementCapacity.mockResolvedValue({
        used: 5,
        limit: 5
      })
      origin_troop = TroopEntity.create({
        ...origin_troop,
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 1
      })
      listInCell = vi.fn().mockResolvedValue([ origin_troop ])
      repository.troop = {
        ...repository.troop,
        listInCell
      } as unknown as Repository['troop']

      await assert.rejects(
        () => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.TRANSPORT,
          move_troops: [
            {
              code: TroopCode.LIGHT_TRANSPORTER,
              count: 1
            }
          ],
          resources: {
            plastic: 100,
            mushroom: 0,
            plasma: 0,
            water: 0
          }
        }),
        new RegExp(TroopError.MOVEMENT_LIMIT_REACHED)
      )
      assert.strictEqual(movementCreate.mock.calls.length, 0)
      assert.strictEqual(stockUpdateOne.mock.calls.length, 0)
    })

    it('should deduct stock and store cargo on transport create', async () => {
      origin_troop = TroopEntity.create({
        ...origin_troop,
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 1 })
      listInCell = vi.fn().mockResolvedValue([ origin_troop ])
      repository.troop = {
        ...repository.troop,
        listInCell } as unknown as Repository['troop']

      await createTroopMovement({
        player_id,
        origin,
        destination,
        action: MovementAction.TRANSPORT,
        move_troops: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 1
          }
        ],
        resources: {
          plastic: 1000,
          mushroom: 500,
          plasma: 0,
          water: 0
        } })

      assert.strictEqual(movementCreate.mock.calls.length, 1)
      const movement = movementCreate.mock.calls[0][0]
      assert.strictEqual(movement.action, MovementAction.TRANSPORT)
      assert.deepStrictEqual(movement.resources, {
        plastic: 1000,
        mushroom: 500,
        plasma: 0,
        water: 0
      })
      assert.strictEqual(stockUpdateOne.mock.calls.length, 1)
      const updated = stockUpdateOne.mock.calls[0][0]
      assert.strictEqual(updated.plastic, 4000)
      assert.strictEqual(updated.mushroom, 4500)
    })

    it('should reject when origin stock is insufficient', async () => {
      const { ResourceStockEntity } = await import('#core/resources/resource-stock/entity')
      const { now } = await import('#shared/time')
      const { CityError } = await import('#core/city/error')
      stock = ResourceStockEntity.create({
        id: id(),
        cell_id,
        plastic: 10,
        mushroom: 10,
        plasma: 0,
        last_plastic_gather: now(),
        last_mushroom_gather: now() })
      repository = {
        ...emptyExplorationRepositories(),
        player: { get: vi.fn().mockResolvedValue({ system_controlled: false }) } as unknown as Repository['player'],
        ...repository,
        resource_stock: {
          getByCellId: vi.fn().mockResolvedValue(stock),
          updateOne: stockUpdateOne } } as unknown as typeof repository
      vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)

      origin_troop = TroopEntity.create({
        ...origin_troop,
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 1 })
      listInCell = vi.fn().mockResolvedValue([ origin_troop ])
      repository.troop = {
        ...repository.troop,
        listInCell } as unknown as Repository['troop']

      await assert.rejects(
        () => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.TRANSPORT,
          move_troops: [
            {
              code: TroopCode.LIGHT_TRANSPORTER,
              count: 1
            }
          ],
          resources: {
            plastic: 100,
            mushroom: 0,
            plasma: 0,
            water: 0
          } }),
        new RegExp(CityError.NOT_ENOUGH_RESOURCES)
      )
    })
  })

  describe('attack movement', () => {
    beforeEach(() => {
      const legionnaire = TroopEntity.create({
        id: id(),
        code: TroopCode.LEGIONNAIRE,
        count: 5,
        player_id,
        cell_id,
        movement_id: null,
      })
      listInCell = vi.fn().mockResolvedValue([ legionnaire ])
      repository.troop = {
        ...repository.troop,
        listInCell,
      } as unknown as Repository['troop']
      ;(repository as Repository).player = {
        get: vi.fn().mockResolvedValue({ faction_code: FactionCode.THE_CONFEDERATION }),
      } as Repository['player']
      ;(repository as Repository).city = {
        searchByCell: vi.fn().mockResolvedValue(null),
      } as Repository['city']
      ;(repository as Repository).outpost = {
        ...repository.outpost,
        searchByCell: vi.fn().mockResolvedValue(null),
      } as Repository['outpost']
      ;(repository.troop as TroopRepository).listAllInCell = vi.fn().mockResolvedValue([
        TroopEntity.create({
          id: id(),
          player_id: id(),
          cell_id,
          code: TroopCode.WAR_MACHINE,
          count: 2,
          movement_id: null,
        }),
      ])
      vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    })

    it('rejects attack when the player is at the movement limit', async () => {
      getMovementCapacity.mockResolvedValue({
        used: 5,
        limit: 5
      })
      ;(repository as Repository).player = {
        get: vi.fn().mockImplementation(async (requested_id: string) => ({
          faction_code: requested_id === player_id
            ? FactionCode.THE_CONFEDERATION
            : FactionCode.THE_ASH_LITURGY,
        })),
      } as unknown as Repository['player']

      await assert.rejects(
        () => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.ATTACK,
          combat_strategy: CombatStrategy.BALANCED,
          move_troops: [
            {
              code: TroopCode.LEGIONNAIRE,
              count: 1
            }
          ],
        }),
        new RegExp(TroopError.MOVEMENT_LIMIT_REACHED),
      )
      assert.strictEqual(movementCreate.mock.calls.length, 0)
    })

    it('rejects attack without combat_strategy', async () => {
      await assert.rejects(
        () => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.ATTACK,
          move_troops: [ { code: TroopCode.LEGIONNAIRE, count: 1 } ],
        }),
        new RegExp(CombatError.STRATEGY_REQUIRED),
      )
    })

    it('rejects scouts on attack payload', async () => {
      listInCell = vi.fn().mockResolvedValue([
        TroopEntity.create({
          id: id(),
          code: TroopCode.LEGIONNAIRE,
          count: 2,
          player_id,
          cell_id,
          movement_id: null,
        }),
        TroopEntity.create({
          id: id(),
          code: TroopCode.EXPLORER,
          count: 1,
          player_id,
          cell_id,
          movement_id: null,
        }),
      ])
      repository.troop = {
        ...repository.troop,
        listInCell,
      } as unknown as Repository['troop']

      await assert.rejects(
        () => createTroopMovement({
          player_id,
          origin,
          destination,
          action: MovementAction.ATTACK,
          combat_strategy: CombatStrategy.BALANCED,
          move_troops: [
            { code: TroopCode.LEGIONNAIRE, count: 1 },
            { code: TroopCode.EXPLORER, count: 1 },
          ],
        }),
        new RegExp(CombatError.SCOUT_NOT_ALLOWED_ON_ATTACK),
      )
    })
  })

  describe('territory (slice 065)', () => {
    const base = () => createTroopMovement({
      player_id,
      origin,
      destination,
      action: MovementAction.BASE,
      move_troops: [
        {
          code: TroopCode.EXPLORER,
          count: 1,
        },
      ],
    })

    it('refuses a base on another player territory at creation', async () => {
      const assertMaySettle = vi.fn().mockRejectedValue(new Error(TerritoryError.CELL_CLAIMED))
      vi.spyOn(Factory, 'getTerritoryPort').mockReturnValue({
        assertMaySettle,
        onHostileMovementCreated: vi.fn(),
      } as unknown as TerritoryPort)

      await assert.rejects(base, new RegExp(TerritoryError.CELL_CLAIMED))
      expect(assertMaySettle).toHaveBeenCalledWith({
        player_id,
        cell: { coordinates: destination },
        allow_own_settlement: true,
      })
      expect(movementCreate).not.toHaveBeenCalled()
    })

    it('lets a base onto free or own land through', async () => {
      vi.spyOn(Factory, 'getTerritoryPort').mockReturnValue({
        assertMaySettle: vi.fn().mockResolvedValue(undefined),
        onHostileMovementCreated: vi.fn(),
      } as unknown as TerritoryPort)

      await base()
      expect(movementCreate).toHaveBeenCalledTimes(1)
    })

    it('never blocks an exploration on foreign land', async () => {
      const assertMaySettle = vi.fn().mockRejectedValue(new Error(TerritoryError.CELL_CLAIMED))
      const onHostileMovementCreated = vi.fn()
      vi.spyOn(Factory, 'getTerritoryPort').mockReturnValue({
        assertMaySettle,
        onHostileMovementCreated,
      } as unknown as TerritoryPort)

      await callCreate([
        {
          code: TroopCode.EXPLORER,
          count: 1,
        },
      ])
      expect(assertMaySettle).not.toHaveBeenCalled()
      expect(onHostileMovementCreated).not.toHaveBeenCalled()
      expect(movementCreate).toHaveBeenCalledTimes(1)
    })
  })
})

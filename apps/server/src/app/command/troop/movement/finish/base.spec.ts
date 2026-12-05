import type { MockInstance } from 'vitest'
import assert from 'assert'
import { finishTroopBaseMovement } from '#app/command/troop/movement/finish/base'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { CityEntity } from '#core/city/entity'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { TroopService } from '#core/troop/service'
import { MovementEntity } from '#core/troop/movement/entity'
import { now } from '#shared/time'
import { TroopEntity } from '#core/troop/entity'
import { Coordinates } from '#core/world/value/coordinates'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostError } from '#core/outpost/error'
import { OUTPOST_COUNT_LIMIT } from '#core/outpost/constant/limit'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import { id } from '#shared/identification'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'
import { emptyExplorationRepositories } from '#app/test-support/exploration'

describe('finishTroopBaseMovement', () => {
  const player_id = id()
  const other_player_id = id()
  const movement_id = id()
  const movement_troop_id = id()
  const city_troop_id = id()
  const city_id = id()
  const arrived_at = now() - 5000
  const origin: Coordinates = {
    x: 2,
    y: 3 
  }
  const destination_cell_id = id()
  const destination: Coordinates = {
    x: 5,
    y: 6 
  }
  let movement: MovementEntity
  let movement_troop_explorer: TroopEntity
  let movement_troop_settler: TroopEntity
  let destination_troop_explorer: TroopEntity

  let movementDelete: MockInstance
  let troopUpdateOne: MockInstance
  let troopDelete: MockInstance
  let reportCreate: MockInstance
  let outpostCreate: MockInstance
  let ensureWorldStockForCell: MockInstance
  let repository: Pick<
    Repository,
    'troop' | 'movement' | 'cell' | 'city' | 'outpost' | 'report' | 'resource_stock' | 'player'
  >

  function mountRepository({
    city_exists,
    outpost_exists,
    existing_outposts_count,
    expansion_level = 0,
  }: {
    city_exists: boolean
    outpost_exists: boolean
    existing_outposts_count: number
    expansion_level?: number
  }) {
    movementDelete = vi.fn().mockResolvedValue(undefined)
    troopUpdateOne = vi.fn().mockResolvedValue(undefined)
    troopDelete = vi.fn().mockResolvedValue(undefined)
    reportCreate = vi.fn().mockResolvedValue(undefined)
    outpostCreate = vi.fn().mockResolvedValue(undefined)
    ensureWorldStockForCell = vi.fn().mockResolvedValue(undefined)

    repository = {
      ...emptyExplorationRepositories(),
      troop: {
        listByMovement: vi.fn().mockResolvedValue([
          movement_troop_explorer,
          movement_troop_settler 
        ]),
        listInCell: vi.fn().mockResolvedValue([ destination_troop_explorer ]),
        updateOne: troopUpdateOne,
        delete: troopDelete 
      } as unknown as Repository['troop'],
      movement: {
        getById: vi.fn().mockResolvedValue(movement),
        delete: movementDelete 
      } as unknown as Repository['movement'],
      cell: {
        getCell: vi.fn().mockResolvedValue({
          id: destination_cell_id,
          coordinates: destination,
          allowsOutpost: () => true,
        }) 
      } as unknown as Repository['cell'],
      city: {
        searchByCell: vi.fn().mockResolvedValue(city_exists
          ? CityEntity.create({
            id: city_id,
            player_id,
            name: 'Home',
            cell_id: destination_cell_id
          })
          : null) 
      } as unknown as Repository['city'],
      outpost: {
        existsOnCell: vi.fn().mockResolvedValue(outpost_exists),
        countForPlayer: vi.fn().mockResolvedValue(existing_outposts_count),
        searchByCell: vi.fn().mockResolvedValue(null),
        create: outpostCreate 
      } as unknown as Repository['outpost'],
      report: { create: reportCreate } as unknown as Repository['report'],
      resource_stock: { ensureWorldStockForCell } as unknown as Repository['resource_stock'],
      player: {
        get: vi.fn().mockResolvedValue(PlayerEntity.create({
          id: player_id,
          name: 'dummy',
          faction_code: FactionCode.THE_CONFEDERATION,
          system_controlled: false
        }))
      } as unknown as Repository['player'] 
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(AppService, 'getOutpostExpansionLevel').mockResolvedValue(expansion_level)
  }

  beforeEach(() => {
    movement = MovementEntity.create({
      id: movement_id,
      player_id,
      action: MovementAction.BASE,
      origin,
      destination 
    })

    movement_troop_settler = TroopEntity.create({
      id: movement_troop_id,
      code: TroopCode.SETTLER,
      player_id,
      cell_id: null,
      count: 1,
      movement_id: movement.id 
    })

    movement_troop_explorer = TroopEntity.create({
      id: movement_troop_id,
      code: TroopCode.EXPLORER,
      player_id,
      cell_id: null,
      count: 2,
      movement_id: movement.id 
    })

    destination_troop_explorer = TroopEntity.create({
      id: city_troop_id,
      code: TroopCode.EXPLORER,
      player_id,
      cell_id: destination_cell_id,
      count: 1,
      movement_id: null 
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should prevent a player for finishing a movement of another player', async () => {
    mountRepository({
      city_exists: false,
      outpost_exists: false,
      existing_outposts_count: 0 
    })
    repository.movement.getById = vi.fn().mockResolvedValue(MovementEntity.create({
      ...movement,
      player_id: other_player_id 
    }))

    await assert.rejects(
      () => finishTroopBaseMovement({
        player_id,
        movement_id,
        arrived_at 
      }),
      new RegExp(TroopError.MOVEMENT_NOT_OWNER)
    )
  })

  it('should not create a temporary outpost if there is an existing city', async () => {
    mountRepository({
      city_exists: true,
      outpost_exists: false,
      existing_outposts_count: 0 
    })

    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    assert.strictEqual(outpostCreate.mock.calls.length, 0)
  })

  it('should not create a temporary outpost if there is an existing outpost', async () => {
    mountRepository({
      city_exists: false,
      outpost_exists: true,
      existing_outposts_count: 0 
    })

    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    assert.strictEqual(outpostCreate.mock.calls.length, 0)
  })

  it('should throw an error when we should create temporary outpost and limit is reached', async () => {
    mountRepository({
      city_exists: false,
      outpost_exists: false,
      existing_outposts_count: OUTPOST_COUNT_LIMIT,
    })

    await assert.rejects(
      () => finishTroopBaseMovement({
        player_id,
        movement_id,
        arrived_at 
      }),
      new RegExp(OutpostError.LIMIT_REACHED)
    )
  })

  it('allows a temporary outpost when expansion raises the cap', async () => {
    mountRepository({
      city_exists: false,
      outpost_exists: false,
      existing_outposts_count: OUTPOST_COUNT_LIMIT,
      expansion_level: 1,
    })

    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at,
    })

    assert.strictEqual(outpostCreate.mock.calls.length, 1)
  })

  it('should create a temporary outpost if there is no city or outpost', async () => {
    mountRepository({
      city_exists: false,
      outpost_exists: false,
      existing_outposts_count: 0 
    })

    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    assert.strictEqual(outpostCreate.mock.calls.length, 1)
    const outpost = outpostCreate.mock.calls[0][0]
    assert.strictEqual(outpost.type, OutpostType.TEMPORARY)
    assert.strictEqual(outpost.player_id, player_id)
    assert.strictEqual(outpost.cell_id, destination_cell_id)
  })

  it('should create all troops of the temporary outpost if there is not city or outpost', async () => {
    mountRepository({
      city_exists: false,
      outpost_exists: false,
      existing_outposts_count: 0 
    })

    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    const delete_ids = troopDelete.mock.calls.map(([ idArg ]) => idArg)
    assert.strictEqual(delete_ids.length, 2)
    assert.strictEqual(delete_ids[0], movement_troop_id)

    assert.strictEqual(
      troopUpdateOne.mock.calls.length,
      TroopService.rosterFor(FactionCode.THE_CONFEDERATION).length
    )

    const updated_troops = troopUpdateOne.mock.calls.map(([ t ]) => t)
    const updated_explorer = updated_troops.find(t => t.code === TroopCode.EXPLORER)
    const updated_settler = updated_troops.find(t => t.code === TroopCode.SETTLER)
    assert.ok(updated_explorer)
    assert.ok(updated_settler)

    assert.strictEqual(updated_explorer.count, movement_troop_explorer.count)
    assert.strictEqual(updated_settler.count, movement_troop_settler.count)
    updated_troops.forEach(troop => {
      assert.strictEqual(troop.cell_id, destination_cell_id)
    })

    assert.strictEqual(movementDelete.mock.calls[0][0], movement.id)
  })

  it('should move troops to the destination when there is a city', async () => {
    mountRepository({
      city_exists: true,
      outpost_exists: false,
      existing_outposts_count: 0 
    })

    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    const delete_ids = troopDelete.mock.calls.map(([ idArg ]) => idArg)
    assert.strictEqual(delete_ids.length, 2)
    assert.strictEqual(delete_ids[0], movement_troop_id)

    const updated_troops = troopUpdateOne.mock.calls.map(([ t ]) => t)
    assert.strictEqual(updated_troops.length, 2)

    const updated_explorer = updated_troops.find(t => t.code === TroopCode.EXPLORER)
    const updated_settler = updated_troops.find(t => t.code === TroopCode.SETTLER)
    assert.ok(updated_explorer)
    assert.ok(updated_settler)

    assert.strictEqual(
      updated_explorer.count,
      destination_troop_explorer.count + movement_troop_explorer.count
    )
    assert.strictEqual(updated_settler.count, movement_troop_settler.count)
    updated_troops.forEach(troop => {
      assert.strictEqual(troop.cell_id, destination_cell_id)
    })

    assert.strictEqual(movementDelete.mock.calls[0][0], movement.id)
  })

  it('should move troops to the destination when there is an outpost', async () => {
    mountRepository({
      city_exists: false,
      outpost_exists: true,
      existing_outposts_count: 0 
    })

    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    const delete_ids = troopDelete.mock.calls.map(([ idArg ]) => idArg)
    assert.strictEqual(delete_ids.length, 2)

    const updated_troops = troopUpdateOne.mock.calls.map(([ t ]) => t)
    assert.strictEqual(updated_troops.length, 2)

    const updated_explorer = updated_troops.find(t => t.code === TroopCode.EXPLORER)
    const updated_settler = updated_troops.find(t => t.code === TroopCode.SETTLER)
    assert.ok(updated_explorer)
    assert.ok(updated_settler)

    assert.strictEqual(
      updated_explorer.count,
      destination_troop_explorer.count + movement_troop_explorer.count
    )
    assert.strictEqual(updated_settler.count, movement_troop_settler.count)
    updated_troops.forEach(troop => {
      assert.strictEqual(troop.cell_id, destination_cell_id)
    })

    assert.strictEqual(movementDelete.mock.calls[0][0], movement.id)
  })

  it('should create a report describing the explored cell', async () => {
    mountRepository({
      city_exists: false,
      outpost_exists: false,
      existing_outposts_count: 0 
    })

    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    const report = reportCreate.mock.calls[0][0]
    assert.strictEqual(report.troops.length, 2)
    assert.strictEqual(report.was_read, false)
    assert.strictEqual(report.recorded_at, arrived_at)

    const report_explorer = report.troops.find((t: { code: TroopCode }) => t.code === TroopCode.EXPLORER)
    const report_settler = report.troops.find((t: { code: TroopCode }) => t.code === TroopCode.SETTLER)
    assert.ok(report_explorer)
    assert.ok(report_settler)

    assert.strictEqual(report_explorer.count, movement_troop_explorer.count)
    assert.strictEqual(report_settler.count, movement_troop_settler.count)
  })

  it('should unload remaining cargo into owned city stock', async () => {
    const { ResourceStockEntity } = await import('#core/resources/resource-stock/entity')
    const { AppService } = await import('#app/service')

    movement = MovementEntity.create({
      ...movement,
      resources: {
        plastic: 400,
        mushroom: 100,
        plasma: 0,
        water: 25
      } 
    })

    mountRepository({
      city_exists: true,
      outpost_exists: false,
      existing_outposts_count: 0 
    })

    const stock = ResourceStockEntity.create({
      id: id(),
      cell_id: destination_cell_id,
      plastic: 100,
      mushroom: 50,
      plasma: 0,
      water: 5,
      last_plastic_gather: now(),
      last_mushroom_gather: now(),
      last_water_gather: now()
    })
    const stockUpdateOne = vi.fn().mockResolvedValue(undefined)

    repository.resource_stock = {
      ensureWorldStockForCell,
      getByCellId: vi.fn().mockResolvedValue(stock),
      updateOne: stockUpdateOne 
    } as unknown as Repository['resource_stock']
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(ProductionService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: 3000,
      mushroom: 4000,
      plasma: 0 
    })

    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    assert.strictEqual(stockUpdateOne.mock.calls.length, 1)
    const updated = stockUpdateOne.mock.calls[0][0]
    assert.strictEqual(updated.plastic, 500)
    assert.strictEqual(updated.mushroom, 150)
    assert.strictEqual(updated.water, 30)

    const report = reportCreate.mock.calls[0][0]
    assert.deepStrictEqual(report.resources, {
      plastic: 400,
      mushroom: 100,
      plasma: 0,
      water: 25
    })
    assert.deepStrictEqual(report.remaining_resources, {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0
    })
  })

  it('counts outposts_founded only when the arrival creates an outpost, never on a return trip (slice 052)', async () => {
    const recorder = spyObjectiveRecorder()
    mountRepository({
      city_exists: true,
      outpost_exists: false,
      existing_outposts_count: 0
    })
    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at
    })
    expect(recorder.count).not.toHaveBeenCalled()

    mountRepository({
      city_exists: false,
      outpost_exists: false,
      existing_outposts_count: 0
    })
    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at
    })
    expect(recorder.count.mock.calls).toEqual([
      [
        {
          player_id,
          counter: 'outposts_founded'
        }
      ]
    ])
    expect(recorder.notify).not.toHaveBeenCalled()
  })

  it('asks for an objective evaluation when troops join an existing outpost, not a city (slice 052 Guide)', async () => {
    const recorder = spyObjectiveRecorder()
    mountRepository({
      city_exists: true,
      outpost_exists: false,
      existing_outposts_count: 0
    })
    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at
    })
    expect(recorder.notify).not.toHaveBeenCalled()

    mountRepository({
      city_exists: false,
      outpost_exists: true,
      existing_outposts_count: 1
    })
    await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at
    })
    expect(recorder.count).not.toHaveBeenCalled()
    expect(recorder.notify.mock.calls).toEqual([
      [
        {
          player_id,
          deltas: []
        }
      ]
    ])
  })
})

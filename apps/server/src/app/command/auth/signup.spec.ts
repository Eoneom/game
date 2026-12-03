import type { MockInstance } from 'vitest'
import { signupAuth } from './signup'
import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import { Repository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { CityError } from '#core/city/error'
import { FactionCode } from '#core/faction/constant/code'
import { FactionError } from '#core/faction/error'
import { PlayerError } from '#core/player/error'
import { TechnologyCode } from '#core/technology/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { TroopService } from '#core/troop/service'
import {
  STARTING_MUSHROOM,
  STARTING_PLASTIC
} from '#core/city/constant'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import { id } from '#shared/identification'
import { AuthError } from '#core/auth/error'
import { verifyPassword } from '#shared/password'
import assert from 'assert'
import { testResourceStock } from '../../test-support/resource-stock'
import { emptyExplorationRepositories } from '#app/test-support/exploration'

describe('signupAuth', () => {
  const player_name = 'player_name'
  const city_name = 'city_name'
  const password = 'a strong password'
  const faction_code = FactionCode.THE_CONFEDERATION
  const cell_id_1 = id()
  const cell_id_2 = id()
  const cell_id_3 = id()
  const cell_id_4 = id()
  const default_cell_params = {
    terrain: Terrain.FOREST,
    resource_coefficient: {
      plastic: 1,
      mushroom: 1,
      plasma: 0
    },
    solar_coefficient: 1
  }
  const city_first_cell = CellEntity.create({
    ...default_cell_params,
    id: id(),
    coordinates: {
      x: 1,
      y: 1 
    }
  })

  const cells_around_city = [
    CellEntity.create({
      ...default_cell_params,
      id: cell_id_1,
      coordinates: {
        x: 0,
        y: 1
      }
    }),
    CellEntity.create({
      ...default_cell_params,
      id: cell_id_2,
      coordinates: {
        x: 1,
        y: 0
      }
    }),
    CellEntity.create({
      ...default_cell_params,
      id: cell_id_3,
      coordinates: {
        x: 2,
        y: 1
      }
    }),
    CellEntity.create({
      ...default_cell_params,
      id: cell_id_4,
      coordinates: {
        x: 1,
        y: 2
      }
    })
  ]

  let playerExist: MockInstance
  let cityExist: MockInstance
  let playerCreate: MockInstance
  let cityCreate: MockInstance
  let buildingCreate: MockInstance
  let technologyCreate: MockInstance
  let defenseCreate: MockInstance
  let resourceStockGetByCellId: MockInstance
  let resourceStockUpdateOne: MockInstance
  let troopCreate: MockInstance
  let explorationCreate: MockInstance
  let objectiveCreate: MockInstance
  let counterRaiseTo: MockInstance
  let setPasswordHash: MockInstance
  let repository: Pick<Repository, 'player' | 'city' | 'building' | 'technology' | 'resource_stock' | 'troop' | 'exploration' | 'player_objective' | 'player_counter'>

  beforeEach(() => {
    playerExist = vi.fn().mockResolvedValue(false)
    cityExist = vi.fn().mockResolvedValue(false)
    playerCreate = vi.fn().mockResolvedValue(undefined)
    cityCreate = vi.fn().mockResolvedValue(undefined)
    buildingCreate = vi.fn().mockResolvedValue(undefined)
    technologyCreate = vi.fn().mockResolvedValue(undefined)
    defenseCreate = vi.fn().mockResolvedValue(undefined)
    troopCreate = vi.fn().mockResolvedValue(undefined)
    explorationCreate = vi.fn().mockResolvedValue(undefined)
    objectiveCreate = vi.fn().mockResolvedValue('objective-id')
    counterRaiseTo = vi.fn().mockResolvedValue(undefined)
    setPasswordHash = vi.fn().mockResolvedValue(undefined)
    resourceStockGetByCellId = vi.fn().mockImplementation(({ cell_id }: { cell_id: string }) => Promise.resolve(testResourceStock({
      cell_id,
      plastic: 123,
      mushroom: 456,
      plasma: 0
    })))
    resourceStockUpdateOne = vi.fn().mockResolvedValue(undefined)

    repository = {
      ...emptyExplorationRepositories(),
      player: {
        exist: playerExist,
        create: playerCreate,
        setPasswordHash
      } as unknown as Repository['player'],
      city: {
        exist: cityExist,
        create: cityCreate
      } as unknown as Repository['city'],
      building: { create: buildingCreate } as unknown as Repository['building'],
      technology: { create: technologyCreate } as unknown as Repository['technology'],
      defense: { create: defenseCreate } as unknown as Repository['defense'],
      resource_stock: {
        getByCellId: resourceStockGetByCellId,
        updateOne: resourceStockUpdateOne
      } as unknown as Repository['resource_stock'],
      troop: { create: troopCreate } as unknown as Repository['troop'],
      exploration: { create: explorationCreate } as unknown as Repository['exploration'],
      player_objective: { create: objectiveCreate } as unknown as Repository['player_objective'],
      player_counter: { raiseTo: counterRaiseTo } as unknown as Repository['player_counter']
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(AppService, 'selectCityFirstCell').mockResolvedValue(city_first_cell)
    vi.spyOn(AppService, 'getCellsAround').mockResolvedValue(cells_around_city)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should prevent user from signup with an existing name', async () => {
    playerExist.mockResolvedValue(true)

    await assert.rejects(
      () => signupAuth({
        player_name,
        password,
        city_name,
        faction_code
      }),
      new RegExp(PlayerError.ALREADY_EXISTS)
    )

    assert.strictEqual(playerCreate.mock.calls.length, 0)
  })

  it('should prevent user from signup with an unknown faction', async () => {
    await assert.rejects(
      () => signupAuth({
        player_name,
        password,
        city_name,
        faction_code: 'unknown_faction'
      }),
      new RegExp(FactionError.NOT_FOUND)
    )

    assert.strictEqual(playerCreate.mock.calls.length, 0)
  })

  it('should prevent user from signup with a non-playable faction', async () => {
    await assert.rejects(
      () => signupAuth({
        player_name,
        password,
        city_name,
        faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY
      }),
      new RegExp(FactionError.NOT_PLAYABLE)
    )

    assert.strictEqual(playerCreate.mock.calls.length, 0)
  })

  it('should prevent user from signup with the ash liturgy (system-only faction)', async () => {
    await assert.rejects(
      () => signupAuth({
        player_name,
        password,
        city_name,
        faction_code: FactionCode.THE_ASH_LITURGY
      }),
      new RegExp(FactionError.NOT_PLAYABLE)
    )

    assert.strictEqual(playerCreate.mock.calls.length, 0)
  })

  it('should accept la Symbiose and bootstrap its own roster (slice 036)', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code: FactionCode.THE_SYMBIOSIS
    })

    const created_player = playerCreate.mock.calls[0][0]
    assert.strictEqual(created_player.faction_code, FactionCode.THE_SYMBIOSIS)
    const symbiosis_codes = TroopService.rosterFor(FactionCode.THE_SYMBIOSIS)
    // 9 own units + 8 guild exclusives (slice 056).
    assert.strictEqual(symbiosis_codes.length, 17)
    assert.deepStrictEqual(
      troopCreate.mock.calls.map(([ troop ]) => troop.code).sort(),
      [ ...symbiosis_codes ].sort()
    )
    assert.strictEqual(defenseCreate.mock.calls.length, Object.keys(DefenseCode).length)
  })

  it('should accept l\'Ordre du Bastion and bootstrap its own roster (slice 037)', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code: FactionCode.THE_BASTION_ORDER
    })

    const created_player = playerCreate.mock.calls[0][0]
    assert.strictEqual(created_player.faction_code, FactionCode.THE_BASTION_ORDER)
    const bastion_codes = TroopService.rosterFor(FactionCode.THE_BASTION_ORDER)
    assert.strictEqual(bastion_codes.length, 17)
    assert.deepStrictEqual(
      troopCreate.mock.calls.map(([ troop ]) => troop.code).sort(),
      [ ...bastion_codes ].sort()
    )
    assert.strictEqual(defenseCreate.mock.calls.length, Object.keys(DefenseCode).length)
  })

  it('should prevent user from settling a city with an existing name', async () => {
    cityExist.mockResolvedValue(true)

    await assert.rejects(
      () => signupAuth({
        player_name,
        password,
        city_name,
        faction_code
      }),
      new RegExp(CityError.ALREADY_EXISTS)
    )

    assert.strictEqual(playerCreate.mock.calls.length, 0)
  })

  it('should pass names to exist checks and load surrounding cells from the first city cell', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    assert.strictEqual(playerExist.mock.calls.length, 1)
    assert.strictEqual(playerExist.mock.calls[0][0], player_name)
    assert.strictEqual(cityExist.mock.calls.length, 1)
    assert.strictEqual(cityExist.mock.calls[0][0], city_name)

    const select_first_cell = AppService.selectCityFirstCell as unknown as MockInstance
    assert.strictEqual(select_first_cell.mock.calls.length, 1)

    const get_cells_around = AppService.getCellsAround as unknown as MockInstance
    assert.strictEqual(get_cells_around.mock.calls.length, 1)
    assert.deepStrictEqual(get_cells_around.mock.calls[0][0], { coordinates: city_first_cell.coordinates })
  })

  it('should return player_id and city_id of the created entities', async () => {
    const result = await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    const created_player = playerCreate.mock.calls[0][0]
    const created_city = cityCreate.mock.calls[0][0]
    assert.strictEqual(result.player_id, created_player.id)
    assert.strictEqual(result.city_id, created_city.id)
  })

  it('should create player and city with the given names and link the city to the player', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    const created_player = playerCreate.mock.calls[0][0]
    const created_city = cityCreate.mock.calls[0][0]
    assert.strictEqual(created_player.name, player_name)
    assert.strictEqual(created_player.faction_code, faction_code)
    assert.strictEqual(created_player.system_controlled, false)
    assert.strictEqual(created_city.name, city_name)
    assert.strictEqual(created_city.player_id, created_player.id)
    assert.strictEqual(created_city.cell_id, city_first_cell.id)
  })

  it('should init all city buildings', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    assert.strictEqual(buildingCreate.mock.calls.length, Object.keys(BuildingCode).length)
    const created_city = cityCreate.mock.calls[0][0]
    buildingCreate.mock.calls.forEach(([ building ]) => {
      assert.strictEqual(building.city_id, created_city.id)
    })
  })

  it('should start core production and solar panel at level 1', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    const level_one_codes = new Set([
      BuildingCode.MUSHROOM_FARM,
      BuildingCode.RECYCLING_PLANT,
      BuildingCode.SOLAR_PANEL
    ])
    buildingCreate.mock.calls.forEach(([ building ]) => {
      if (level_one_codes.has(building.code)) {
        assert.strictEqual(building.level, 1)
      } else {
        assert.strictEqual(building.level, 0)
      }
    })
  })

  it('should init all technologies', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    assert.strictEqual(technologyCreate.mock.calls.length, Object.keys(TechnologyCode).length)
    const created_player = playerCreate.mock.calls[0][0]
    technologyCreate.mock.calls.forEach(([ technology ]) => {
      assert.strictEqual(technology.player_id, created_player.id)
    })
  })

  it('should init every city defense at count 0', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    assert.strictEqual(defenseCreate.mock.calls.length, Object.keys(DefenseCode).length)
    const created_city = cityCreate.mock.calls[0][0]
    defenseCreate.mock.calls.forEach(([ defense ]) => {
      assert.strictEqual(defense.city_id, created_city.id)
      assert.strictEqual(defense.count, 0)
    })
  })

  it('should init all city troops', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    assert.strictEqual(troopCreate.mock.calls.length, TroopService.rosterFor(faction_code).length)
    const created_player = playerCreate.mock.calls[0][0]
    troopCreate.mock.calls.forEach(([ troop ]) => {
      assert.strictEqual(troop.count, 0)
      assert.strictEqual(troop.player_id, created_player.id)
      assert.strictEqual(troop.cell_id, city_first_cell.id)
      assert.strictEqual(troop.movement_id, null)
    })
  })

  it('should place the city in the world and apply first-city canonical stock', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    const created_city = cityCreate.mock.calls[0][0]
    assert.strictEqual(created_city.cell_id, city_first_cell.id)

    assert.strictEqual(resourceStockUpdateOne.mock.calls.length, 1)
    const saved_stock = resourceStockUpdateOne.mock.calls[0][0]
    assert.strictEqual(saved_stock.plastic, STARTING_PLASTIC)
    assert.strictEqual(saved_stock.mushroom, STARTING_MUSHROOM)
  })

  it('should init the exploration cells in the world next to the initial city', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    assert.strictEqual(explorationCreate.mock.calls.length, 1)
    const exploration = explorationCreate.mock.calls[0][0]
    const created_player = playerCreate.mock.calls[0][0]
    const expected_cell_ids = [
      ...cells_around_city.map(cell => cell.id),
      city_first_cell.id
    ]
    assert.deepStrictEqual(exploration.cell_ids, expected_cell_ids)
    assert.strictEqual(exploration.player_id, created_player.id)
  })

  it('should start the Guide at step 1 and mark the player as not needing the objective and dock backfills (slices 052, 066)', async () => {
    await signupAuth({
      player_name,
      password,
      city_name,
      faction_code
    })

    const created_player = playerCreate.mock.calls[0][0]
    assert.strictEqual(objectiveCreate.mock.calls.length, 1)
    const step = objectiveCreate.mock.calls[0][0]
    assert.strictEqual(step.player_id, created_player.id)
    assert.strictEqual(step.kind, 'guide')
    assert.strictEqual(step.code, 'guide_recycling')
    assert.strictEqual(step.status, 'active')
    assert.deepStrictEqual(step.reward, {
      plastic: 300,
      mushroom: 200
    })
    assert.deepStrictEqual(counterRaiseTo.mock.calls[0][0], {
      player_id: created_player.id,
      values: {
        'meta:backfill_version': 1,
        'meta:dock_backfill_version': 1
      }
    })
  })

  describe('password (slice 062)', () => {
    it('stores a scrypt hash of the password, never the password', async () => {
      const result = await signupAuth({
        player_name,
        password,
        city_name,
        faction_code
      })

      assert.strictEqual(setPasswordHash.mock.calls.length, 1)
      const {
        player_id, password_hash 
      } = setPasswordHash.mock.calls[0][0]
      assert.strictEqual(player_id, result.player_id)
      assert.ok(password_hash.startsWith('scrypt$16384$8$1$'))
      assert.strictEqual(password_hash.includes(password), false)
      assert.strictEqual(await verifyPassword(password, password_hash), true)
    })

    it('refuses a password shorter than 8 characters', async () => {
      await assert.rejects(
        () => signupAuth({
          player_name,
          password: '1234567',
          city_name,
          faction_code
        }),
        new RegExp(AuthError.PASSWORD_TOO_SHORT)
      )
      assert.strictEqual(playerCreate.mock.calls.length, 0)
    })

    it('refuses a password longer than 128 characters', async () => {
      await assert.rejects(
        () => signupAuth({
          player_name,
          password: 'x'.repeat(129),
          city_name,
          faction_code
        }),
        new RegExp(AuthError.PASSWORD_TOO_LONG)
      )
      assert.strictEqual(playerCreate.mock.calls.length, 0)
    })
  })
})

import assert from 'node:assert/strict'
import type { MockInstance } from 'vitest'
import { Factory } from '#adapter/factory'
import { applyBattleOutcomes } from '#app/command/combat/apply-battle-outcomes'
import { createBattleReports } from '#app/command/communication/report/create-battle'
import { afterSettlementBattle } from '#app/command/occupation/battle'
import type { AttackMode } from '#core/occupation/constant'
import { Repository } from '#app/port/repository/generic'
import {
  testCityCell, testResourceStock
} from '#app/test-support/resource-stock'
import { CityEntity } from '#core/city/entity'
import { BattleEntity } from '#core/combat/entity/battle'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import {
  BattleCasualtyLine, BattleStack 
} from '#core/combat/type/battle-stack'
import { DefenseCode } from '#core/defense/constant/code'
import { JobQueue } from '#app/port/job-queue'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import { testWreckageRepositories } from '#app/test-support/wreckage'
import { testBattleRecordRepository } from '#app/test-support/battle-record'
import { MovementAction } from '#core/troop/constant/movement-action'
import { OutpostType } from '#core/outpost/constant/type'

vi.mock('#app/command/occupation/battle', () => ({ afterSettlementBattle: vi.fn().mockResolvedValue({}) }))

vi.mock('#app/command/communication/report/create-battle', () => ({
  createBattleReports: vi.fn().mockResolvedValue({
    attacker_report_id: 'attacker-report-id',
    defender_report_id: 'defender-report-id',
  }),
}))

describe('applyBattleOutcomes loot', () => {
  const attacker_player_id = 'attacker-id'
  const defender_player_id = 'defender-id'
  const destination_cell = testCityCell({ cell_id: 'destination-cell-id' })
  const origin_cell = testCityCell({ cell_id: 'origin-cell-id' })
  let stockUpdateOne: MockInstance
  let queueDeleteByCity: MockInstance
  let exchangeListOpenByCity: MockInstance
  let buildingGetLevel: MockInstance
  let defenseDeleteByCity: MockInstance
  let defenseRemoveCount: MockInstance
  let defenseQueueDeleteByCity: MockInstance
  let cancelDefenseBuildProgress: MockInstance
  let cancelTroopRecruitProgress: MockInstance
  let cityUpdateOne: MockInstance
  let troopUpdateOne: MockInstance
  let troopDelete: MockInstance
  let troopCreate: MockInstance
  let movementCreate: MockInstance
  let scheduleTroopMovementFinish: MockInstance
  let city_id: string

  function setup({
    stock,
    transporters,
    shelter_level = 0,
    // Loot is taken from field stacks and temporary outposts only (slice 048).
    target_kind = BattleTargetKind.FIELD,
    outpost_type = OutpostType.TEMPORARY,
    defender_stacks = [],
    cumulative_defender_losses = [],
    // A faction without logistics bonus by default (slice 039).
    attacker_faction_code = FactionCode.THE_SYMBIOSIS,
    attack_mode = null,
    cell_troops = [],
  }: {
    stock: ResourceStockEntity
    transporters: number
    attacker_faction_code?: FactionCode
    shelter_level?: number
    target_kind?: BattleTargetKind
    outpost_type?: OutpostType
    defender_stacks?: BattleStack[]
    cumulative_defender_losses?: BattleCasualtyLine[]
    attack_mode?: AttackMode | null
    cell_troops?: TroopEntity[]
  }): void {
    const city = CityEntity.initCity({
      name: 'defender city',
      player_id: defender_player_id,
      cell_id: destination_cell.id,
    })
    city_id = city.id
    const battle = BattleEntity.create({
      id: 'battle-id',
      movement_id: 'movement-id',
      attacker_player_id,
      defender_player_id,
      cell_id: destination_cell.id,
      target_kind,
      target_id: target_kind === BattleTargetKind.FIELD ? null : city.id,
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
      current_round: 1,
      status: 'in_progress',
      winner: null,
      state_json: {
        attacker_stacks: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 10
          },
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: transporters
          },
        ],
        defender_stacks,
        attacker_origin: {
          x: 0,
          y: 0
        },
        cumulative_attacker_losses: [],
        cumulative_defender_losses,
      },
      round_summaries: [],
      started_at: 1_000,
      finished_at: null,
    })

    stockUpdateOne = vi.fn().mockResolvedValue(undefined)
    queueDeleteByCity = vi.fn().mockResolvedValue(undefined)
    exchangeListOpenByCity = vi.fn().mockResolvedValue([])
    buildingGetLevel = vi.fn().mockResolvedValue(shelter_level)
    defenseDeleteByCity = vi.fn().mockResolvedValue(undefined)
    defenseRemoveCount = vi.fn().mockResolvedValue(undefined)
    defenseQueueDeleteByCity = vi.fn().mockResolvedValue(undefined)
    cancelDefenseBuildProgress = vi.fn().mockResolvedValue(undefined)
    cancelTroopRecruitProgress = vi.fn().mockResolvedValue(undefined)
    cityUpdateOne = vi.fn().mockResolvedValue(undefined)
    troopUpdateOne = vi.fn().mockResolvedValue(undefined)
    troopDelete = vi.fn().mockResolvedValue(undefined)
    troopCreate = vi.fn().mockResolvedValue(undefined)
    movementCreate = vi.fn().mockResolvedValue(undefined)
    scheduleTroopMovementFinish = vi.fn().mockResolvedValue('job-id')

    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      cancelDefenseBuildProgress,
      cancelTroopRecruitProgress,
      scheduleTroopMovementFinish,
    } as unknown as JobQueue)
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(ProductionService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: 1_000_000,
      mushroom: 1_000_000,
    })
    vi.spyOn(ProductionService, 'getOutpostWarehousesCapacity').mockResolvedValue({
      plastic: 1_000_000,
      mushroom: 1_000_000,
      water: 0,
    })

    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      battle: {
        getById: vi.fn().mockResolvedValue(battle),
        update: vi.fn().mockResolvedValue(undefined),
      },
      movement: {
        getById: vi.fn().mockResolvedValue({
          origin: {
            x: 0,
            y: 0
          },
          destination: {
            x: 1,
            y: 1
          },
          attack_mode,
        }),
        delete: vi.fn().mockResolvedValue(undefined),
        create: movementCreate,
      },
      cell: { getCell: vi.fn().mockImplementation(async ({ coordinates }: { coordinates: { x: number } }) => coordinates.x === 0 ? origin_cell : destination_cell) },
      troop: {
        listAllInCell: vi.fn().mockResolvedValue(cell_troops),
        listByMovement: vi.fn().mockResolvedValue([]),
        delete: troopDelete,
        updateOne: troopUpdateOne,
        create: troopCreate,
      },
      outpost: {
        getById: vi.fn().mockResolvedValue({
          id: 'outpost-id',
          type: outpost_type,
          player_id: defender_player_id,
          cell_id: destination_cell.id,
        }),
        updateOne: vi.fn().mockResolvedValue(undefined),
        delete: vi.fn().mockResolvedValue(undefined),
      },
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(stock),
        updateOne: stockUpdateOne,
      },
      city: {
        get: vi.fn().mockResolvedValue(city),
        updateOne: cityUpdateOne,
      },
      building: { getLevel: buildingGetLevel },
      troop_recruit_queue: { deleteByCity: queueDeleteByCity },
      defense: {
        deleteByCity: defenseDeleteByCity,
        removeCount: defenseRemoveCount,
      },
      defense_build_queue: { deleteByCity: defenseQueueDeleteByCity },
      exchange: { listOpenByCityForUpdate: exchangeListOpenByCity },
      player: {
        get: vi.fn().mockResolvedValue(PlayerEntity.create({
          id: attacker_player_id,
          name: 'attacker',
          faction_code: attacker_faction_code,
          system_controlled: false,
        })),
        listByIds: vi.fn().mockResolvedValue([]),
        addMilitaryValue: vi.fn().mockResolvedValue(undefined),
      },
      ...testWreckageRepositories().repositories,
      ...testBattleRecordRepository().repositories,
    } as unknown as Repository)
  }

  beforeEach(() => {
    vi.mocked(createBattleReports).mockClear()
    vi.mocked(afterSettlementBattle).mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loots half of plastic and mushroom but only a quarter of plasma and water', async () => {
    setup({
      stock: testResourceStock({
        cell_id: destination_cell.id,
        plastic: 1000,
        mushroom: 1000,
        plasma: 1000,
        water: 1000,
      }),
      transporters: 1,
    })

    await applyBattleOutcomes({
      battle_id: 'battle-id',
      winner: BattleWinner.ATTACKER,
      finished_at: 5_000,
    })

    const {
      loot, outcome
    } = vi.mocked(createBattleReports).mock.calls[0][0]
    assert.deepStrictEqual(loot, {
      plastic: 500,
      mushroom: 500,
      plasma: 250,
      water: 250,
    })
    assert.strictEqual(outcome.loot_applied, true)
    const updated_stock = stockUpdateOne.mock.calls[0][0]
    assert.strictEqual(updated_stock.plastic, 500)
    assert.strictEqual(updated_stock.mushroom, 500)
    assert.strictEqual(updated_stock.plasma, 750)
    assert.strictEqual(updated_stock.water, 750)
  })

  it('loots water alone when it is the only stock (slice 035)', async () => {
    setup({
      stock: testResourceStock({
        cell_id: destination_cell.id,
        plastic: 0,
        mushroom: 0,
        water: 400,
      }),
      transporters: 1,
    })

    await applyBattleOutcomes({
      battle_id: 'battle-id',
      winner: BattleWinner.ATTACKER,
      finished_at: 5_000,
    })

    const {
      loot, outcome
    } = vi.mocked(createBattleReports).mock.calls[0][0]
    assert.deepStrictEqual(loot, {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 100,
    })
    assert.strictEqual(outcome.loot_applied, true)
    assert.strictEqual(stockUpdateOne.mock.calls[0][0].water, 300)
  })

  it('loots no plasma nor water when plastic and mushroom exhaust carrier capacity', async () => {
    setup({
      stock: testResourceStock({
        cell_id: destination_cell.id,
        plastic: 12000,
        mushroom: 8000,
        plasma: 1000,
        water: 1000,
      }),
      transporters: 1,
    })

    await applyBattleOutcomes({
      battle_id: 'battle-id',
      winner: BattleWinner.ATTACKER,
      finished_at: 5_000,
    })

    const { loot } = vi.mocked(createBattleReports).mock.calls[0][0]
    assert.deepStrictEqual(loot, {
      plastic: 6000,
      mushroom: 4000,
      plasma: 0,
      water: 0,
    })
    assert.strictEqual(stockUpdateOne.mock.calls[0][0].plasma, 1000)
    assert.strictEqual(stockUpdateOne.mock.calls[0][0].water, 1000)
  })

  it('hauls 10 % more with Confederation carriers (slice 039)', async () => {
    const lootWith = async (attacker_faction_code: FactionCode) => {
      vi.mocked(createBattleReports).mockClear()
      vi.mocked(afterSettlementBattle).mockClear()
      setup({
        stock: testResourceStock({
          cell_id: destination_cell.id,
          plastic: 30000,
          mushroom: 0,
        }),
        transporters: 1,
        attacker_faction_code,
      })
      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.ATTACKER,
        finished_at: 5_000,
      })
      return vi.mocked(createBattleReports).mock.calls[0][0].loot.plastic
    }

    assert.strictEqual(await lootWith(FactionCode.THE_SYMBIOSIS), 10000)
    assert.strictEqual(await lootWith(FactionCode.THE_CONFEDERATION), 11000)
  })

  it('sends loot home with every surviving carrier after a field win, combat troops stay (slice 048)', async () => {
    setup({
      stock: testResourceStock({
        cell_id: destination_cell.id,
        plastic: 1000,
        mushroom: 1000,
      }),
      transporters: 2,
    })

    await applyBattleOutcomes({
      battle_id: 'battle-id',
      winner: BattleWinner.ATTACKER,
      finished_at: 5_000,
    })

    const trip = movementCreate.mock.calls[0][0]
    assert.strictEqual(trip.action, MovementAction.BASE)
    assert.strictEqual(trip.is_return, true)
    assert.deepStrictEqual(trip.origin, {
      x: 1,
      y: 1
    })
    assert.deepStrictEqual(trip.destination, {
      x: 0,
      y: 0
    })
    assert.deepStrictEqual(trip.resources, {
      plastic: 500,
      mushroom: 500,
      plasma: 0,
      water: 0,
    })
    const carriers = troopCreate.mock.calls.map(([ troop ]) => troop)
    assert.deepStrictEqual(carriers.map(troop => [
      troop.code,
      troop.count,
      troop.movement_id
    ]), [
      [
        TroopCode.LIGHT_TRANSPORTER,
        2,
        trip.id
      ] 
    ])
    const stationed = troopUpdateOne.mock.calls.map(([ troop ]) => troop.code)
    assert.deepStrictEqual(stationed, [ TroopCode.LEGIONNAIRE ])
    expect(scheduleTroopMovementFinish).toHaveBeenCalledWith(expect.objectContaining({
      player_id: attacker_player_id,
      movement_id: trip.id,
    }))
  })

  it('keeps the carriers with the army when there is nothing to carry', async () => {
    setup({
      stock: testResourceStock({
        cell_id: destination_cell.id,
        plastic: 0,
        mushroom: 0,
      }),
      transporters: 2,
    })

    await applyBattleOutcomes({
      battle_id: 'battle-id',
      winner: BattleWinner.ATTACKER,
      finished_at: 5_000,
    })

    expect(movementCreate).not.toHaveBeenCalled()
    const stationed = troopUpdateOne.mock.calls.map(([ troop ]) => troop.code)
    assert.ok(stationed.includes(TroopCode.LIGHT_TRANSPORTER))
  })

  describe('settlements (slice 070)', () => {
    const empty = () => testResourceStock({
      cell_id: destination_cell.id,
      plastic: 0,
      mushroom: 0,
      plasma: 0,
    })

    it('« Occuper » takes no loot from a city, reads no shelter and keeps every survivor on the cell', async () => {
      setup({
        stock: testResourceStock({
          cell_id: destination_cell.id,
          plastic: 3000,
          mushroom: 1000,
          plasma: 1000,
          water: 1000,
        }),
        transporters: 1,
        shelter_level: 1,
        target_kind: BattleTargetKind.CITY,
        attack_mode: 'occupy',
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.ATTACKER,
        finished_at: 5_000,
      })

      const {
        loot,
        outcome,
      } = vi.mocked(createBattleReports).mock.calls[0][0]
      assert.deepStrictEqual(loot, {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      })
      assert.strictEqual(outcome.loot_applied, false)
      assert.strictEqual(outcome.occupied, true)
      expect(buildingGetLevel).not.toHaveBeenCalled()
      expect(stockUpdateOne).not.toHaveBeenCalled()
      expect(movementCreate).not.toHaveBeenCalled()
      const written: TroopEntity[] = troopUpdateOne.mock.calls.map(call => call[0])
      const stayed = written.filter(troop => troop.player_id === attacker_player_id && troop.cell_id === destination_cell.id)
      assert.deepStrictEqual(stayed.map(troop => [
        troop.code,
        troop.count,
        troop.movement_id,
      ]).sort(), [
        [
          TroopCode.LEGIONNAIRE,
          10,
          null,
        ],
        [
          TroopCode.LIGHT_TRANSPORTER,
          1,
          null,
        ],
      ])
      expect(afterSettlementBattle).toHaveBeenCalledWith(expect.objectContaining({
        settlement: {
          kind: 'city',
          id: city_id,
        },
        mode: 'occupy',
        attacker_wins: true,
      }))
    })

    it('« Occuper » a permanent outpost takes no loot either', async () => {
      setup({
        stock: testResourceStock({
          cell_id: destination_cell.id,
          plastic: 3000,
          mushroom: 0,
          plasma: 0,
        }),
        transporters: 1,
        target_kind: BattleTargetKind.OUTPOST,
        outpost_type: OutpostType.PERMANENT,
        attack_mode: 'occupy',
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.ATTACKER,
        finished_at: 5_000,
      })

      const {
        loot,
        outcome,
      } = vi.mocked(createBattleReports).mock.calls[0][0]
      assert.strictEqual(loot.plastic, 0)
      assert.strictEqual(outcome.loot_applied, false)
      assert.strictEqual(outcome.occupied, true)
      expect(stockUpdateOne).not.toHaveBeenCalled()
    })

    it('« Piller » a city loots past the shelter and sends every survivor home, combat troops included', async () => {
      setup({
        stock: testResourceStock({
          cell_id: destination_cell.id,
          plastic: 3000,
          mushroom: 0,
          plasma: 0,
        }),
        transporters: 1,
        target_kind: BattleTargetKind.CITY,
        attack_mode: 'raid',
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.ATTACKER,
        finished_at: 5_000,
      })

      const {
        loot,
        outcome,
      } = vi.mocked(createBattleReports).mock.calls[0][0]
      assert.ok(loot.plastic > 0)
      assert.strictEqual(outcome.loot_applied, true)
      assert.strictEqual(outcome.occupied, false)
      assert.strictEqual(outcome.occupation?.survivors_home, true)
      expect(buildingGetLevel).toHaveBeenCalled()
      assert.strictEqual(movementCreate.mock.calls.length, 1)
      assert.strictEqual(movementCreate.mock.calls[0][0].resources.plastic, loot.plastic)
      const on_trip: TroopEntity[] = [
        ...troopUpdateOne.mock.calls,
        ...troopCreate.mock.calls,
      ].map(call => call[0]).filter((troop: TroopEntity) => troop.movement_id !== null)
      assert.deepStrictEqual(on_trip.map(troop => troop.code).sort(), [
        TroopCode.LEGIONNAIRE,
        TroopCode.LIGHT_TRANSPORTER,
      ].sort())
    })

    it('an attack sent before slice 070 carries no mode and raids', async () => {
      setup({
        stock: empty(),
        transporters: 0,
        target_kind: BattleTargetKind.CITY,
        attack_mode: null,
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.ATTACKER,
        finished_at: 5_000,
      })

      const { outcome } = vi.mocked(createBattleReports).mock.calls[0][0]
      assert.strictEqual(outcome.occupied, false)
      assert.strictEqual(outcome.occupation?.mode, 'raid')
    })

    it('tells terraforming that a permanent outpost lost a battle (slice 060)', async () => {
      const onSettlementBattle = vi.fn().mockResolvedValue(undefined)
      Factory.setTerraformPort({
        cellImprovement: async () => null,
        onSettlementBattle,
      })
      setup({
        stock: empty(),
        transporters: 1,
        target_kind: BattleTargetKind.OUTPOST,
        outpost_type: OutpostType.PERMANENT,
        attack_mode: 'occupy',
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.ATTACKER,
        finished_at: 5_000,
      })

      expect(onSettlementBattle).toHaveBeenCalledWith(expect.objectContaining({
        target: expect.objectContaining({ kind: 'outpost' }),
        defender_held: false,
        at: 5_000,
      }))
    })

    it('loots a temporary outpost without shelter and sends the loot home', async () => {
      setup({
        stock: testResourceStock({
          cell_id: destination_cell.id,
          plastic: 3000,
          mushroom: 0,
          plasma: 0,
        }),
        transporters: 1,
        shelter_level: 5,
        target_kind: BattleTargetKind.OUTPOST,
        outpost_type: OutpostType.TEMPORARY,
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.ATTACKER,
        finished_at: 5_000,
      })

      const {
        loot,
        sheltered,
        outcome,
      } = vi.mocked(createBattleReports).mock.calls[0][0]
      assert.strictEqual(loot.plastic, 1500)
      assert.strictEqual(outcome.destroyed_temp_outpost, true)
      assert.deepStrictEqual(sheltered, {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      })
      expect(buildingGetLevel).not.toHaveBeenCalled()
      assert.strictEqual(movementCreate.mock.calls[0][0].resources.plastic, 1500)
    })

    it('deletes nothing with a lost city: no recruitment queue, no defense row, no exchange order', async () => {
      setup({
        stock: empty(),
        transporters: 0,
        target_kind: BattleTargetKind.CITY,
        attack_mode: 'occupy',
        defender_stacks: [
          {
            kind: 'defense',
            code: DefenseCode.RAMPART,
            count: 4,
          },
        ],
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.ATTACKER,
        finished_at: 5_000,
      })

      expect(queueDeleteByCity).not.toHaveBeenCalled()
      expect(cancelTroopRecruitProgress).not.toHaveBeenCalled()
      expect(defenseDeleteByCity).not.toHaveBeenCalled()
      expect(defenseQueueDeleteByCity).not.toHaveBeenCalled()
      expect(cancelDefenseBuildProgress).not.toHaveBeenCalled()
      expect(defenseRemoveCount).not.toHaveBeenCalled()
      expect(exchangeListOpenByCity).not.toHaveBeenCalled()
      expect(cityUpdateOne).not.toHaveBeenCalled()
    })

    it('keeps the defender\'s non-combat survivors and rewrites only the rows that fought, in place', async () => {
      const civilians = TroopEntity.create({
        id: 'defender-carriers',
        player_id: defender_player_id,
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 3,
        cell_id: destination_cell.id,
        movement_id: null,
        ongoing_recruitment: null,
      })
      const legion = TroopEntity.create({
        id: 'defender-legion',
        player_id: defender_player_id,
        code: TroopCode.LEGIONNAIRE,
        count: 4,
        cell_id: destination_cell.id,
        movement_id: null,
        ongoing_recruitment: null,
      })
      setup({
        stock: empty(),
        transporters: 0,
        target_kind: BattleTargetKind.CITY,
        attack_mode: 'occupy',
        cell_troops: [
          civilians,
          legion,
        ],
        defender_stacks: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 3,
          },
        ],
        cumulative_defender_losses: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 4,
          },
        ],
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.ATTACKER,
        finished_at: 5_000,
      })

      const written: TroopEntity[] = troopUpdateOne.mock.calls.map(call => call[0])
      // The owner's row keeps its id at zero (a recruitment may point at it); the carriers are untouched.
      const legion_after = written.find(troop => troop.id === 'defender-legion')
      assert.strictEqual(legion_after?.count, 0)
      assert.ok(!written.some(troop => troop.id === 'defender-carriers'))
      expect(troopDelete).not.toHaveBeenCalledWith('defender-legion')
      expect(troopDelete).not.toHaveBeenCalledWith('defender-carriers')
    })
  })

  describe('city defenses', () => {
    const empty_stock = () => testResourceStock({
      cell_id: destination_cell.id,
      plastic: 0,
      mushroom: 0,
      plasma: 0,
    })

    it('removes only the defenses lost on an attacker win: unarmed survivors stay (slice 070)', async () => {
      setup({
        stock: empty_stock(),
        transporters: 0,
        target_kind: BattleTargetKind.CITY,
        defender_stacks: [
          {
            kind: 'defense',
            code: DefenseCode.RAMPART,
            count: 4,
          },
        ],
        cumulative_defender_losses: [
          {
            kind: 'defense',
            code: DefenseCode.TURRET,
            count: 2,
          },
        ],
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.ATTACKER,
        finished_at: 5_000,
      })

      expect(defenseDeleteByCity).not.toHaveBeenCalled()
      expect(defenseQueueDeleteByCity).not.toHaveBeenCalled()
      expect(cancelDefenseBuildProgress).not.toHaveBeenCalled()
      expect(defenseRemoveCount).toHaveBeenCalledTimes(1)
      expect(defenseRemoveCount).toHaveBeenCalledWith({
        city_id,
        code: DefenseCode.TURRET,
        count: 2,
      })
    })

    it('keeps surviving defenses on a draw and removes only the lost units', async () => {
      setup({
        stock: empty_stock(),
        transporters: 0,
        target_kind: BattleTargetKind.CITY,
        cell_troops: [
          TroopEntity.create({
            id: 'defender-machines',
            player_id: defender_player_id,
            code: TroopCode.WAR_MACHINE,
            count: 3,
            cell_id: destination_cell.id,
            movement_id: null,
            ongoing_recruitment: null,
          }),
        ],
        defender_stacks: [
          {
            code: TroopCode.WAR_MACHINE,
            count: 2 
          },
          {
            kind: 'defense',
            code: DefenseCode.TURRET,
            count: 3 
          },
        ],
        cumulative_defender_losses: [
          {
            code: TroopCode.WAR_MACHINE,
            count: 1 
          },
          {
            kind: 'defense',
            code: DefenseCode.RAMPART,
            count: 5 
          },
          {
            kind: 'defense',
            code: DefenseCode.MINEFIELD,
            count: 2 
          },
        ],
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.DRAW,
        finished_at: 5_000,
      })

      expect(defenseDeleteByCity).not.toHaveBeenCalled()
      expect(defenseRemoveCount).toHaveBeenCalledTimes(2)
      expect(defenseRemoveCount).toHaveBeenCalledWith({
        city_id,
        code: DefenseCode.RAMPART,
        count: 5 
      })
      expect(defenseRemoveCount).toHaveBeenCalledWith({
        city_id,
        code: DefenseCode.MINEFIELD,
        count: 2 
      })
      // Defense survivors stay in their rows: only troops are written back as troop rows.
      const written_codes = troopUpdateOne.mock.calls.map(([ troop ]) => troop.code)
      assert.ok(written_codes.includes(TroopCode.WAR_MACHINE))
      assert.ok(!written_codes.includes(DefenseCode.TURRET))
    })

    it('persists defense losses when the defender wins', async () => {
      setup({
        stock: empty_stock(),
        transporters: 0,
        target_kind: BattleTargetKind.CITY,
        defender_stacks: [
          {
            kind: 'defense',
            code: DefenseCode.TURRET,
            count: 3 
          } 
        ],
        cumulative_defender_losses: [
          {
            kind: 'defense',
            code: DefenseCode.TURRET,
            count: 1 
          } 
        ],
      })

      await applyBattleOutcomes({
        battle_id: 'battle-id',
        winner: BattleWinner.DEFENDER,
        finished_at: 5_000,
      })

      expect(defenseRemoveCount).toHaveBeenCalledWith({
        city_id,
        code: DefenseCode.TURRET,
        count: 1 
      })
      expect(defenseDeleteByCity).not.toHaveBeenCalled()
    })

    describe('mycelium wall regrowth (slice 036)', () => {
      const setupWalls = () => setup({
        stock: empty_stock(),
        transporters: 0,
        target_kind: BattleTargetKind.CITY,
        defender_stacks: [
          {
            kind: 'defense',
            code: DefenseCode.SPORE_CLOUD,
            count: 4
          },
        ],
        cumulative_defender_losses: [
          {
            kind: 'defense',
            code: DefenseCode.MYCELIUM_WALL,
            count: 10
          },
          {
            kind: 'defense',
            code: DefenseCode.SPORE_CLOUD,
            count: 2
          },
        ],
      })

      for (const winner of [
        BattleWinner.DEFENDER,
        BattleWinner.DRAW
      ]) {
        it(`regrows floor(30 %) of the destroyed walls on a ${winner} result and reports them to the defender`, async () => {
          setupWalls()

          await applyBattleOutcomes({
            battle_id: 'battle-id',
            winner,
            finished_at: 5_000,
          })

          expect(defenseRemoveCount).toHaveBeenCalledWith({
            city_id,
            code: DefenseCode.MYCELIUM_WALL,
            count: 7
          })
          expect(defenseRemoveCount).toHaveBeenCalledWith({
            city_id,
            code: DefenseCode.SPORE_CLOUD,
            count: 2
          })
          expect(vi.mocked(createBattleReports).mock.calls[0][0].regrown_defenses).toEqual([
            {
              code: DefenseCode.MYCELIUM_WALL,
              count: 3
            },
          ])
        })
      }

      it('regrows nothing when the attacker wins', async () => {
        setupWalls()

        await applyBattleOutcomes({
          battle_id: 'battle-id',
          winner: BattleWinner.ATTACKER,
          finished_at: 5_000,
        })

        expect(defenseDeleteByCity).not.toHaveBeenCalled()
        expect(defenseRemoveCount).toHaveBeenCalledWith({
          city_id,
          code: DefenseCode.MYCELIUM_WALL,
          count: 10,
        })
        expect(vi.mocked(createBattleReports).mock.calls[0][0].regrown_defenses).toEqual([])
      })
    })
  })
})

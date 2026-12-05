import type { MockInstance } from 'vitest'
import { Factory } from '#adapter/factory'
import { applyBattleOutcomes } from '#app/command/combat/apply-battle-outcomes'
import { afterSettlementBattle } from '#app/command/occupation/battle'
import { createBattleReports } from '#app/command/communication/report/create-battle'
import { JobQueue } from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { WorldEventPort } from '#app/port/world-event'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import {
  testCityCell,
  testResourceStock
} from '#app/test-support/resource-stock'
import { testWreckageRepositories } from '#app/test-support/wreckage'
import { testBattleRecordRepository } from '#app/test-support/battle-record'
import { CityEntity } from '#core/city/entity'
import { BattleEntity } from '#core/combat/entity/battle'
import {
  BattleCasualtyLine,
  BattleStack
} from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { TroopCode } from '#core/troop/constant/code'
import { CellWreckage } from '#core/wreckage/type'

vi.mock('#app/command/occupation/battle', () => ({ afterSettlementBattle: vi.fn().mockResolvedValue({}) }))

vi.mock('#app/command/communication/report/create-battle', () => ({
  createBattleReports: vi.fn().mockResolvedValue({
    attacker_report_id: 'attacker-report-id',
    defender_report_id: 'defender-report-id',
    reinforcement_reports: [],
  }),
}))

const attacker_player_id = 'attacker'
const host_player_id = 'host'

/** 20 legionnaires destroyed: 7 500 plastic and 3 750 mushroom of wreckage. */
const TWENTY_LEGIONNAIRES: BattleCasualtyLine[] = [
  {
    code: TroopCode.LEGIONNAIRE,
    count: 20
  } 
]

describe('applyBattleOutcomes wreckage (slice 048)', () => {
  const destination_cell = testCityCell({ cell_id: 'battle-cell' })
  const origin_cell = testCityCell({ cell_id: 'origin-cell' })
  const city = CityEntity.create({
    id: 'city-id',
    player_id: host_player_id,
    name: 'Bastion',
    cell_id: destination_cell.id,
  })

  let wreck: ReturnType<typeof testWreckageRepositories>
  let stockUpdateOne: MockInstance
  let movementCreate: MockInstance
  let addMilitaryValue: MockInstance
  let onWreckageEmptied: MockInstance

  function setup({
    target_kind = BattleTargetKind.FIELD,
    attacker_stacks,
    defender_stacks = [],
    attacker_losses = [],
    defender_losses = TWENTY_LEGIONNAIRES,
    stock = testResourceStock({
      cell_id: destination_cell.id,
      plastic: 0,
      mushroom: 0,
    }),
    storage = [],
    attacker_faction_code = FactionCode.THE_SYMBIOSIS,
    warehouse = 1_000_000,
    attack_mode = null,
    system_player_ids = [],
  }: {
    target_kind?: BattleTargetKind
    attacker_stacks: BattleStack[]
    defender_stacks?: BattleStack[]
    attacker_losses?: BattleCasualtyLine[]
    defender_losses?: BattleCasualtyLine[]
    stock?: ResourceStockEntity
    storage?: CellWreckage[]
    attacker_faction_code?: FactionCode
    warehouse?: number
    attack_mode?: 'raid' | 'occupy' | null
    system_player_ids?: string[]
  }): void {
    const battle = BattleEntity.create({
      id: 'battle-id',
      movement_id: 'movement-id',
      attacker_player_id,
      defender_player_id: host_player_id,
      cell_id: destination_cell.id,
      target_kind,
      target_id: target_kind === BattleTargetKind.CITY ? city.id : null,
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
      current_round: 2,
      status: 'in_progress',
      winner: null,
      state_json: {
        attacker_stacks,
        defender_stacks,
        attacker_origin: {
          x: 0,
          y: 0
        },
        cumulative_attacker_losses: attacker_losses,
        cumulative_defender_losses: defender_losses,
      },
      round_summaries: [],
      started_at: 1_000,
      finished_at: null,
    })

    wreck = testWreckageRepositories(storage)
    stockUpdateOne = vi.fn().mockResolvedValue(undefined)
    movementCreate = vi.fn().mockResolvedValue(undefined)
    addMilitaryValue = vi.fn().mockResolvedValue(undefined)
    onWreckageEmptied = vi.fn().mockResolvedValue(undefined)

    const factions: Record<string, FactionCode> = {
      [attacker_player_id]: attacker_faction_code,
      [host_player_id]: FactionCode.THE_SYMBIOSIS,
    }
    const player = (id: string) => PlayerEntity.create({
      id,
      name: id,
      faction_code: factions[id] ?? FactionCode.THE_SYMBIOSIS,
      system_controlled: system_player_ids.includes(id),
    })

    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      cancelDefenseBuildProgress: vi.fn().mockResolvedValue(undefined),
      cancelTroopRecruitProgress: vi.fn().mockResolvedValue(undefined),
      scheduleTroopMovementFinish: vi.fn().mockResolvedValue('job-id'),
    } as unknown as JobQueue)
    vi.spyOn(Factory, 'getWorldEventPort').mockReturnValue({ onWreckageEmptied } as unknown as WorldEventPort)
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(ProductionService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: warehouse,
      mushroom: warehouse,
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
      cell: { getCell: vi.fn(async ({ coordinates }: { coordinates: { x: number } }) => coordinates.x === 0 ? origin_cell : destination_cell) },
      troop: {
        listAllInCell: vi.fn().mockResolvedValue([]),
        listByMovement: vi.fn().mockResolvedValue([]),
        delete: vi.fn().mockResolvedValue(undefined),
        updateOne: vi.fn().mockResolvedValue(undefined),
        create: vi.fn().mockResolvedValue(undefined),
      },
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(stock),
        updateOne: stockUpdateOne,
      },
      city: {
        get: vi.fn().mockResolvedValue(city),
        updateOne: vi.fn().mockResolvedValue(undefined),
      },
      building: { getLevel: vi.fn().mockResolvedValue(0) },
      troop_recruit_queue: { deleteByCity: vi.fn().mockResolvedValue(undefined) },
      defense: {
        deleteByCity: vi.fn().mockResolvedValue(undefined),
        removeCount: vi.fn().mockResolvedValue(undefined),
      },
      defense_build_queue: { deleteByCity: vi.fn().mockResolvedValue(undefined) },
      exchange: { listOpenByCityForUpdate: vi.fn().mockResolvedValue([]) },
      player: {
        get: vi.fn(async (id: string) => player(id)),
        listByIds: vi.fn(async (ids: string[]) => ids.map(player)),
        addMilitaryValue,
      },
      ...wreck.repositories,
      ...testBattleRecordRepository().repositories,
    } as unknown as Repository)
  }

  const run = (winner: BattleWinner) => applyBattleOutcomes({
    battle_id: 'battle-id',
    winner,
    finished_at: 5_000,
  })

  const reportedWreckage = () => vi.mocked(createBattleReports).mock.calls[0][0].wreckage!

  const army = (transporters: number): BattleStack[] => [
    {
      code: TroopCode.LEGIONNAIRE,
      count: 10
    },
    {
      code: TroopCode.LIGHT_TRANSPORTER,
      count: transporters
    },
  ]

  beforeEach(() => {
    vi.mocked(createBattleReports).mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('haul', () => {
    it('hauls after loot, plasma → plastic → mushroom, from the whole storage, and carries both home', async () => {
      setup({
        attacker_stacks: army(1),
        stock: testResourceStock({
          cell_id: destination_cell.id,
          plastic: 4_000,
          mushroom: 0,
        }),
        // An earlier battle left 500 plasma here.
        storage: [
          {
            cell_id: destination_cell.id,
            plastic: 0,
            mushroom: 0,
            plasma: 500,
            visible: false,
            world_event_id: null,
          } 
        ],
      })

      await run(BattleWinner.ATTACKER)

      // Loot reads the stock only: 50 % of 4 000 plastic. Free capacity 10 000 − 2 000 = 8 000.
      expect(vi.mocked(createBattleReports).mock.calls[0][0].loot.plastic).toBe(2_000)
      const wreckage = reportedWreckage()
      expect(wreckage.created).toEqual({
        plastic: 7_500,
        mushroom: 3_750,
        plasma: 0,
      })
      expect(wreckage.hauled).toEqual({
        plastic: 7_500,
        mushroom: 0,
        plasma: 500,
      })
      expect(wreckage.left).toEqual({
        plastic: 0,
        mushroom: 3_750,
        plasma: 0,
      })
      expect(wreckage.hauler?.delivery.kind).toBe('return_trip')
      expect(wreckage.return_movement_id).toBe(movementCreate.mock.calls[0][0].id)
      expect(movementCreate.mock.calls[0][0].resources).toEqual({
        plastic: 9_500,
        mushroom: 0,
        plasma: 500,
        water: 0,
      })
      expect(wreck.storage.get(destination_cell.id)).toMatchObject({
        plastic: 0,
        mushroom: 3_750,
        plasma: 0,
      })
    })

    it('applies the Confederation carrier bonus (slice 039)', async () => {
      setup({
        attacker_stacks: army(1),
        defender_losses: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 40
          } 
        ],
        attacker_faction_code: FactionCode.THE_CONFEDERATION,
      })

      await run(BattleWinner.ATTACKER)

      // 40 legionnaires: 15 000 plastic; one light transporter carries 11 000 with the bonus.
      expect(reportedWreckage().hauled.plastic).toBe(11_000)
    })

    it('hauls nothing on a draw', async () => {
      setup({
        attacker_stacks: army(3),
        defender_stacks: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 5
          } 
        ],
      })

      await run(BattleWinner.DRAW)

      const wreckage = reportedWreckage()
      expect(wreckage.hauled).toEqual({
        plastic: 0,
        mushroom: 0,
        plasma: 0
      })
      expect(wreckage.hauler).toBeNull()
      expect(wreck.storage.get(destination_cell.id)).toMatchObject({
        plastic: 7_500,
        mushroom: 3_750,
      })
      expect(movementCreate).not.toHaveBeenCalled()
    })

    it('hauls nothing for a host that holds a field stack, and the host learns about the wreckage', async () => {
      setup({
        attacker_stacks: [],
        defender_stacks: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 5
          },
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 4
          },
        ],
      })

      await run(BattleWinner.DEFENDER)

      expect(reportedWreckage().hauler).toBeNull()
      expect(wreck.storage.get(destination_cell.id)?.plastic).toBe(7_500)
      expect(wreck.knowledge.get(`${host_player_id}:${destination_cell.id}`)).toMatchObject({
        plastic: 7_500,
        mushroom: 3_750,
        source: 'battle',
      })
    })
  })

  describe('delivery', () => {
    it('« Occuper »: the haul goes into the tribute stock, the place\'s stock untouched, nothing rides home (slice 070)', async () => {
      setup({
        target_kind: BattleTargetKind.CITY,
        attacker_stacks: army(1),
        stock: testResourceStock({
          cell_id: destination_cell.id,
          plastic: 9_000,
          mushroom: 0,
        }),
        attack_mode: 'occupy',
      })

      await run(BattleWinner.ATTACKER)

      const report = vi.mocked(createBattleReports).mock.calls[0][0]
      expect(report.outcome.loot_applied).toBe(false)
      expect(report.wreckage!.hauled).toEqual({
        plastic: 7_500,
        mushroom: 2_500,
        plasma: 0,
      })
      expect(stockUpdateOne).not.toHaveBeenCalled()
      expect(movementCreate).not.toHaveBeenCalled()
      expect(vi.mocked(afterSettlementBattle).mock.calls[0][0].tribute).toEqual({
        plastic: 7_500,
        mushroom: 2_500,
        plasma: 0,
        water: 0,
      })
    })

    it('« Piller »: loot and haul ride home with every survivor (slice 070)', async () => {
      setup({
        target_kind: BattleTargetKind.CITY,
        attacker_stacks: army(1),
        stock: testResourceStock({
          cell_id: destination_cell.id,
          plastic: 0,
          mushroom: 0,
        }),
        attack_mode: 'raid',
      })

      await run(BattleWinner.ATTACKER)

      const report = vi.mocked(createBattleReports).mock.calls[0][0]
      expect(report.wreckage!.hauler?.delivery.kind).toBe('return_trip')
      expect(movementCreate).toHaveBeenCalledTimes(1)
      expect(movementCreate.mock.calls[0][0].resources).toMatchObject({
        plastic: report.wreckage!.hauled.plastic,
        mushroom: report.wreckage!.hauled.mushroom,
      })
    })

    it('deposits into the host city when the host wins with carriers on the cell', async () => {
      setup({
        target_kind: BattleTargetKind.CITY,
        attacker_stacks: [],
        attacker_losses: TWENTY_LEGIONNAIRES,
        defender_losses: [],
        defender_stacks: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 5
          },
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 1
          },
        ],
      })

      await run(BattleWinner.DEFENDER)

      const wreckage = reportedWreckage()
      expect(wreckage.hauler?.side).toBe('defender')
      expect(wreckage.hauled).toEqual({
        plastic: 7_500,
        mushroom: 2_500,
        plasma: 0,
      })
      expect(stockUpdateOne.mock.calls[0][0].plastic).toBe(7_500)
      expect(wreck.storage.get(destination_cell.id)?.mushroom).toBe(1_250)
    })
  })

  describe('storage', () => {
    it('accumulates across two battles', async () => {
      setup({
        attacker_stacks: army(0),
        defender_stacks: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 1
          } 
        ],
      })
      await run(BattleWinner.DRAW)
      const first = wreck.storage.get(destination_cell.id)!

      setup({
        attacker_stacks: army(0),
        defender_stacks: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 1
          } 
        ],
        storage: [ first ],
      })
      await run(BattleWinner.DRAW)

      expect(wreck.storage.get(destination_cell.id)).toMatchObject({
        plastic: 15_000,
        mushroom: 7_500,
      })
    })

    it('deletes an emptied row and tells world events once when it was event wreckage (slice 053)', async () => {
      setup({
        attacker_stacks: army(5),
        defender_losses: [],
        storage: [
          {
            cell_id: destination_cell.id,
            plastic: 3_000,
            mushroom: 0,
            plasma: 0,
            visible: true,
            world_event_id: 'event-1',
          } 
        ],
      })

      await run(BattleWinner.ATTACKER)

      expect(wreck.storage.has(destination_cell.id)).toBe(false)
      expect(onWreckageEmptied).toHaveBeenCalledTimes(1)
      expect(onWreckageEmptied).toHaveBeenCalledWith({
        world_event_id: 'event-1',
        at: 5_000,
      })
    })

    it('stays on the cell through a capture without carriers', async () => {
      setup({
        target_kind: BattleTargetKind.CITY,
        attacker_stacks: army(0),
        storage: [
          {
            cell_id: destination_cell.id,
            plastic: 100,
            mushroom: 0,
            plasma: 0,
            visible: false,
            world_event_id: null,
          } 
        ],
      })

      await run(BattleWinner.ATTACKER)

      expect(wreck.storage.get(destination_cell.id)).toMatchObject({
        plastic: 7_600,
        mushroom: 3_750,
      })
      expect(stockUpdateOne).not.toHaveBeenCalled()
    })
  })

  describe('knowledge', () => {
    it('writes what is left for the human attacker, host and reinforcement owners, not system players', async () => {
      setup({
        target_kind: BattleTargetKind.CITY,
        attacker_stacks: [],
        attacker_losses: TWENTY_LEGIONNAIRES,
        defender_losses: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 4,
            player_id: 'ally'
          } 
        ],
        defender_stacks: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 5
          },
          {
            code: TroopCode.LEGIONNAIRE,
            count: 2,
            player_id: 'system-ally'
          },
        ],
        system_player_ids: [ 'system-ally' ],
      })

      await run(BattleWinner.DEFENDER)

      // 24 legionnaires: 9 000 plastic, 4 500 mushroom; the host had no carriers.
      const expected = {
        plastic: 9_000,
        mushroom: 4_500,
        plasma: 0,
        seen_at: 5_000,
        source: 'battle',
      }
      expect(wreck.knowledge.get(`${attacker_player_id}:${destination_cell.id}`)).toMatchObject(expected)
      expect(wreck.knowledge.get(`${host_player_id}:${destination_cell.id}`)).toMatchObject(expected)
      expect(wreck.knowledge.get(`ally:${destination_cell.id}`)).toMatchObject(expected)
      expect(wreck.knowledge.has(`system-ally:${destination_cell.id}`)).toBe(false)
    })

    it('deletes the participants\' records when the haul empties the cell', async () => {
      setup({ attacker_stacks: army(5) })

      await run(BattleWinner.ATTACKER)

      expect(wreck.storage.has(destination_cell.id)).toBe(false)
      expect(wreck.knowledge.size).toBe(0)
      expect(reportedWreckage().left).toEqual({
        plastic: 0,
        mushroom: 0,
        plasma: 0
      })
    })
  })

  it('credits the same military value with or without wreckage on the cell (slice 034)', async () => {
    const credits = async (storage: CellWreckage[]) => {
      setup({
        attacker_stacks: army(5),
        storage,
      })
      await run(BattleWinner.ATTACKER)
      return addMilitaryValue.mock.calls
    }

    const without = await credits([])
    const with_wreckage = await credits([
      {
        cell_id: destination_cell.id,
        plastic: 50_000,
        mushroom: 0,
        plasma: 2_000,
        visible: false,
        world_event_id: null,
      } 
    ])

    expect(with_wreckage).toEqual(without)
    expect(without.length).toBeGreaterThan(0)
  })
})

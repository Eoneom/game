import assert from 'node:assert/strict'
import type { MockInstance } from 'vitest'
import { Factory } from '#adapter/factory'
import { applyBattleOutcomes } from '#app/command/combat/apply-battle-outcomes'
import { createBattleReports } from '#app/command/communication/report/create-battle'
import { Repository } from '#app/port/repository/generic'
import { JobQueue } from '#app/port/job-queue'
import type { ObjectiveRecorder } from '#app/port/objective-recorder'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import {
  testCityCell,
  testResourceStock,
} from '#app/test-support/resource-stock'
import { testWreckageRepositories } from '#app/test-support/wreckage'
import { testBattleRecordRepository } from '#app/test-support/battle-record'
import { CityEntity } from '#core/city/entity'
import { BattleEntity } from '#core/combat/entity/battle'
import type {
  BattleCasualtyLine,
  BattleStack,
} from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import { TroopCode } from '#core/troop/constant/code'
import type {
  WorldEventParticipantRecord,
  WorldEventRecord,
} from '#core/world-event/type'

vi.mock('#app/command/occupation/battle', () => ({ afterSettlementBattle: vi.fn().mockResolvedValue({}) }))

vi.mock('#app/command/communication/report/create-battle', () => ({
  createBattleReports: vi.fn().mockResolvedValue({
    attacker_report_id: 'attacker-report-id',
    defender_report_id: 'defender-report-id',
    reinforcement_reports: [],
  }),
}))

const HARROW = 'harrow-id'
const HOST = 'host-id'
const ALLY = 'ally-id'
const EVENT_ID = '00000000-0000-4000-8000-000000000053'

/** Horde battles of a « Nuit des cendres » (slice 053): no capture, survivors and loot vanish, scores. */
describe('applyBattleOutcomes horde branch (slice 053)', () => {
  const destination_cell = testCityCell({ cell_id: 'destination-cell-id' })
  const origin_cell = testCityCell({ cell_id: 'origin-cell-id' })
  let city: CityEntity
  let event: WorldEventRecord
  let participants: Map<string, WorldEventParticipantRecord>
  let counted: { player_id: string, counter: string, delta?: number }[]
  let cityUpdateOne: MockInstance
  let defenseDeleteByCity: MockInstance
  let defenseRemoveCount: MockInstance
  let troopUpdateOne: MockInstance
  let stockUpdateOne: MockInstance
  let movementCreate: MockInstance
  let exchangeListOpenByCity: MockInstance
  let addMilitaryValue: MockInstance
  let wreckage: ReturnType<typeof testWreckageRepositories>
  let records: ReturnType<typeof testBattleRecordRepository>

  function setup({
    attacker_stacks,
    defender_stacks,
    cumulative_attacker_losses = [],
    cumulative_defender_losses = [],
  }: {
    attacker_stacks: BattleStack[]
    defender_stacks: BattleStack[]
    cumulative_attacker_losses?: BattleCasualtyLine[]
    cumulative_defender_losses?: BattleCasualtyLine[]
  }) {
    city = CityEntity.initCity({
      name: 'Aube',
      player_id: HOST,
      cell_id: destination_cell.id,
    })
    event = {
      id: EVENT_ID,
      kind: 'horde',
      code: 'ash_night',
      status: 'active',
      source: 'admin',
      announce_at: 0,
      starts_at: 0,
      ends_at: 36 * 3_600_000,
      finished_at: null,
      region: null,
      point: null,
      params: { difficulty: 1 },
      state: {
        waves: [
          {
            wave: 1,
            cities: 1,
            horde_value_sent: 10_000,
            arrive_from: 0,
            arrive_to: 1_000,
          },
        ],
        horde_value_sent: 10_000,
        horde_value_destroyed: 0,
        announced_tier: 0,
      },
      created_by_player_id: null,
      created_at: 0,
    }
    participants = new Map()
    counted = []
    const battle = BattleEntity.create({
      id: 'battle-id',
      movement_id: 'movement-id',
      attacker_player_id: HARROW,
      defender_player_id: HOST,
      cell_id: destination_cell.id,
      target_kind: BattleTargetKind.CITY,
      target_id: city.id,
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
      current_round: 1,
      status: 'in_progress',
      winner: null,
      state_json: {
        attacker_stacks,
        defender_stacks,
        attacker_origin: {
          x: 0,
          y: 0,
        },
        cumulative_attacker_losses,
        cumulative_defender_losses,
      },
      round_summaries: [],
      started_at: 1_000,
      finished_at: null,
      world_event_id: EVENT_ID,
    })
    cityUpdateOne = vi.fn()
    defenseDeleteByCity = vi.fn()
    defenseRemoveCount = vi.fn()
    troopUpdateOne = vi.fn()
    stockUpdateOne = vi.fn()
    movementCreate = vi.fn()
    exchangeListOpenByCity = vi.fn().mockResolvedValue([])
    addMilitaryValue = vi.fn()
    wreckage = testWreckageRepositories()
    records = testBattleRecordRepository()

    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      cancelDefenseBuildProgress: vi.fn(),
      scheduleTroopMovementFinish: vi.fn(),
    } as unknown as JobQueue)
    vi.spyOn(AppService, 'getRelicEffects').mockResolvedValue([])
    vi.spyOn(ProductionService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: 1_000_000,
      mushroom: 1_000_000,
    })
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1,
    } as never)
    Factory.setObjectiveRecorder({
      count: async (args: { player_id: string, counter: string, delta?: number }) => {
        counted.push(args)
      },
      notify: async () => undefined,
    } as unknown as ObjectiveRecorder)

    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      battle: {
        getById: vi.fn().mockResolvedValue(battle),
        update: vi.fn(),
      },
      movement: {
        getById: vi.fn().mockResolvedValue({
          origin: {
            x: 0,
            y: 0,
          },
          destination: {
            x: 1,
            y: 1,
          },
          world_event_id: EVENT_ID,
        }),
        delete: vi.fn(),
        create: movementCreate,
      },
      cell: { getCell: vi.fn().mockImplementation(async ({ coordinates }: { coordinates: { x: number } }) => coordinates.x === 0 ? origin_cell : destination_cell) },
      troop: {
        listAllInCell: vi.fn().mockResolvedValue([]),
        listByMovement: vi.fn().mockResolvedValue([]),
        delete: vi.fn(),
        updateOne: troopUpdateOne,
        create: vi.fn(),
      },
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(testResourceStock({
          cell_id: destination_cell.id,
          plastic: 100_000,
          mushroom: 100_000,
          plasma: 1_000,
          water: 1_000,
        })),
        updateOne: stockUpdateOne,
      },
      city: {
        get: vi.fn().mockResolvedValue(city),
        updateOne: cityUpdateOne,
      },
      building: { getLevel: vi.fn().mockResolvedValue(0) },
      troop_recruit_queue: { deleteByCity: vi.fn() },
      defense: {
        deleteByCity: defenseDeleteByCity,
        removeCount: defenseRemoveCount,
      },
      defense_build_queue: { deleteByCity: vi.fn() },
      exchange: { listOpenByCityForUpdate: exchangeListOpenByCity },
      player: {
        get: vi.fn().mockResolvedValue(PlayerEntity.create({
          id: HARROW,
          name: 'Harrow',
          faction_code: FactionCode.THE_ASH_LITURGY,
          system_controlled: true,
        })),
        listByIds: vi.fn().mockImplementation(async (ids: string[]) => ids.map(id => PlayerEntity.create({
          id,
          name: id,
          faction_code: id === HARROW ? FactionCode.THE_ASH_LITURGY : FactionCode.THE_CONFEDERATION,
          system_controlled: id === HARROW,
        }))),
        addMilitaryValue,
      },
      world_event: {
        getForUpdate: vi.fn(async () => event),
        getById: vi.fn(async () => event),
        update: vi.fn(async (next: WorldEventRecord) => {
          event = next
        }),
        getParticipant: vi.fn(async ({ player_id }: { player_id: string }) => participants.get(player_id) ?? null),
        addToParticipant: vi.fn(async ({
          player_id,
          delta,
        }: { player_id: string, delta: Partial<WorldEventParticipantRecord> }) => {
          const before = participants.get(player_id)
          participants.set(player_id, {
            world_event_id: EVENT_ID,
            player_id,
            score: (before?.score ?? 0) + (delta.score ?? 0),
            horde_value_destroyed: (before?.horde_value_destroyed ?? 0) + (delta.horde_value_destroyed ?? 0),
            waves_held: (before?.waves_held ?? 0) + (delta.waves_held ?? 0),
            waves_lost: (before?.waves_lost ?? 0) + (delta.waves_lost ?? 0),
            lots_sold: 0,
            rewarded_at: null,
          })
          return { created: !before }
        }),
      },
      chat_message: { create: vi.fn() },
      ...wreckage.repositories,
      ...records.repositories,
    } as unknown as Repository)
  }

  beforeEach(() => {
    vi.mocked(createBattleReports).mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('never captures on a horde win: defenses lose only what the combat destroyed, loot vanishes, nothing is hauled', async () => {
    setup({
      attacker_stacks: [
        {
          kind: 'troop',
          code: TroopCode.PENITENT_HORDE,
          count: 50,
        },
        {
          kind: 'troop',
          code: TroopCode.BONE_CART,
          count: 1,
        },
      ],
      defender_stacks: [
        {
          kind: 'defense',
          code: DefenseCode.PLASMA_BATTERY,
          count: 2,
        },
      ],
      cumulative_defender_losses: [
        {
          kind: 'troop',
          code: TroopCode.LEGIONNAIRE,
          count: 20,
        },
        {
          kind: 'defense',
          code: DefenseCode.PLASMA_BATTERY,
          count: 3,
        },
      ],
    })

    await applyBattleOutcomes({
      battle_id: 'battle-id',
      winner: BattleWinner.ATTACKER,
      finished_at: 5_000,
    })

    expect(cityUpdateOne).not.toHaveBeenCalled()
    expect(defenseDeleteByCity).not.toHaveBeenCalled()
    expect(defenseRemoveCount).toHaveBeenCalledWith({
      city_id: city.id,
      code: DefenseCode.PLASMA_BATTERY,
      count: 3,
    })
    expect(exchangeListOpenByCity).not.toHaveBeenCalled()
    // Horde survivors are never stationed and no return trip carries the loot.
    expect(troopUpdateOne.mock.calls.every(([ troop ]) => troop.player_id !== HARROW)).toBe(true)
    expect(movementCreate).not.toHaveBeenCalled()
    // The bone cart took loot from the stock, credited to no one.
    const stock = stockUpdateOne.mock.calls[0][0]
    assert.ok(stock.plastic < 100_000)
    const {
      outcome,
      horde,
    } = vi.mocked(createBattleReports).mock.calls[0][0]
    assert.strictEqual(outcome.occupied, false)
    assert.strictEqual(outcome.loot_applied, true)
    assert.strictEqual(horde?.label, 'Nuit des cendres — vague 1/6')
    // No capture: the battle record and credit count combat losses only, without loot.
    const host_record = records.applied.find(delta => delta.player_id === HOST)
    assert.ok(host_record)
    const harrow_record = records.applied.find(delta => delta.player_id === HARROW)
    assert.strictEqual(harrow_record?.occupations ?? 0, 0)
    assert.strictEqual(harrow_record?.loot_taken ?? 0, 0)
    // A lost wave for the host, scored.
    expect(participants.get(HOST)?.waves_lost).toBe(1)
    expect(counted).toContainEqual({
      player_id: HOST,
      counter: 'world_events_participated',
    })
    expect(counted.some(entry => entry.counter === 'horde_waves_repelled')).toBe(false)
  })

  it('makes horde survivors vanish on a held wave and scores the host and reinforcements', async () => {
    setup({
      attacker_stacks: [
        {
          kind: 'troop',
          code: TroopCode.PENITENT_HORDE,
          count: 5,
        },
      ],
      defender_stacks: [
        {
          kind: 'troop',
          code: TroopCode.LEGIONNAIRE,
          count: 30,
        },
        {
          kind: 'troop',
          code: TroopCode.LEGIONNAIRE,
          count: 30,
          player_id: ALLY,
        },
      ],
      cumulative_attacker_losses: [
        {
          kind: 'troop',
          code: TroopCode.PENITENT_HORDE,
          count: 60,
        },
      ],
    })

    await applyBattleOutcomes({
      battle_id: 'battle-id',
      winner: BattleWinner.DEFENDER,
      finished_at: 5_000,
    })

    expect(troopUpdateOne.mock.calls.every(([ troop ]) => troop.player_id !== HARROW)).toBe(true)
    expect(participants.get(HOST)?.waves_held).toBe(1)
    expect(participants.get(ALLY)?.waves_held).toBe(0)
    const host_value = participants.get(HOST)?.horde_value_destroyed ?? 0
    const ally_value = participants.get(ALLY)?.horde_value_destroyed ?? 0
    expect(host_value).toBeGreaterThan(0)
    expect(ally_value).toBeGreaterThan(0)
    expect(participants.get(HOST)?.score).toBe(Math.floor(host_value / 100) + 25)
    expect(counted).toContainEqual({
      player_id: HOST,
      counter: 'horde_waves_repelled',
      delta: 1,
    })
    expect(event.state.horde_value_destroyed).toBe(host_value + ally_value)
    // Military credit as for any battle against a system player.
    expect(addMilitaryValue).toHaveBeenCalled()
  })
})

import assert from 'node:assert/strict'
import { Factory } from '#adapter/factory'
import { applyBattleOutcomes } from '#app/command/combat/apply-battle-outcomes'
import { startTroopRecruitment } from '#app/command/troop/start-recruit'
import type {
  JobQueue,
  TroopRecruitProgressJobData
} from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { AppService } from '#app/service'
import { testBattleRecordRepository } from '#app/test-support/battle-record'
import {
  testCityCell,
  testResourceStock
} from '#app/test-support/resource-stock'
import { testWreckageRepositories } from '#app/test-support/wreckage'
import { BuildingCode } from '#core/building/constant/code'
import { CityEntity } from '#core/city/entity'
import { BattleEntity } from '#core/combat/entity/battle'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'
import { TroopService } from '#core/troop/service'

vi.mock('#app/command/communication/report/create-battle', () => ({
  createBattleReports: vi.fn().mockResolvedValue({
    attacker_report_id: 'attacker-report-id',
    defender_report_id: 'defender-report-id',
    reinforcement_reports: [],
  }),
}))

/**
 * A captured city must be usable by its new owner: the capture rewrites every troop row of the cell, so the new owner
 * gets its whole roster there (zero-count rows next to the survivors) and the previous owner's running batch is cancelled.
 */
describe('recruiting in a captured city', () => {
  const attacker_player_id = 'attacker-id'
  const defender_player_id = 'defender-id'
  const city_cell = testCityCell({ cell_id: 'city-cell-id' })
  const origin_cell = testCityCell({ cell_id: 'origin-cell-id' })
  let city: CityEntity
  let troops: Map<string, TroopEntity>
  let pending_recruit: (TroopRecruitProgressJobData & { execute_at: number }) | null
  const players = new Map([
    [
      attacker_player_id,
      PlayerEntity.create({
        id: attacker_player_id,
        name: 'attacker',
        faction_code: FactionCode.THE_CONFEDERATION,
        system_controlled: false,
      }),
    ],
    [
      defender_player_id,
      PlayerEntity.create({
        id: defender_player_id,
        name: 'defender',
        faction_code: FactionCode.THE_SYMBIOSIS,
        system_controlled: false,
      }),
    ],
  ])

  beforeEach(() => {
    city = CityEntity.initCity({
      name: 'captured city',
      player_id: defender_player_id,
      cell_id: city_cell.id,
    })
    // The defender's city, founded with its whole roster; its garrison falls in the battle.
    troops = new Map(TroopService.init({
      player_id: defender_player_id,
      cell_id: city_cell.id,
      faction_code: FactionCode.THE_SYMBIOSIS,
    }).map(troop => [
      troop.id,
      troop,
    ]))
    const [ defender_recruiting ] = troops.values()
    // The defender was recruiting when the city fell.
    pending_recruit = {
      player_id: defender_player_id,
      city_id: city.id,
      troop_id: defender_recruiting.id,
      remaining_count: 3,
      finish_at: 9_000,
      started_at: 1_000,
      last_progress: 1_000,
      execute_at: 4_000,
    }

    const battle = BattleEntity.create({
      id: 'battle-id',
      movement_id: 'movement-id',
      attacker_player_id,
      defender_player_id,
      cell_id: city_cell.id,
      target_kind: BattleTargetKind.CITY,
      target_id: city.id,
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
      current_round: 3,
      status: 'in_progress',
      winner: null,
      state_json: {
        // Only legionnaires survive: the new owner has no other stack in the city after the battle.
        attacker_stacks: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 7,
          },
        ],
        defender_stacks: [],
        attacker_origin: {
          x: 0,
          y: 0,
        },
        cumulative_attacker_losses: [],
        cumulative_defender_losses: [],
      },
      round_summaries: [],
      started_at: 1_000,
      finished_at: null,
    })

    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      cancelDefenseBuildProgress: vi.fn().mockResolvedValue(undefined),
      scheduleTroopMovementFinish: vi.fn().mockResolvedValue('job-id'),
      getPendingTroopRecruitProgress: vi.fn(async ({ city_id }: { city_id: string }) => pending_recruit?.city_id === city_id ? pending_recruit : null),
      cancelTroopRecruitProgress: vi.fn(async ({ city_id }: { city_id: string }) => {
        if (pending_recruit?.city_id === city_id) {
          pending_recruit = null
        }
      }),
      scheduleTroopRecruitProgress: vi.fn(async (job: TroopRecruitProgressJobData & { execute_at: number }) => {
        pending_recruit = job
        return 'recruit-job-id'
      }),
    } as unknown as JobQueue)
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: 1_000_000,
      mushroom: 1_000_000,
    })
    vi.spyOn(AppService, 'getTroopRequirementLevels').mockResolvedValue({
      building: { [BuildingCode.CLONING_FACTORY]: 1 },
      technology: {},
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
            y: 0,
          },
          destination: city_cell.coordinates,
        }),
        delete: vi.fn().mockResolvedValue(undefined),
        create: vi.fn().mockResolvedValue(undefined),
      },
      cell: {
        getCell: vi.fn(async ({ coordinates }: { coordinates: { x: number } }) => coordinates.x === 0 ? origin_cell : city_cell),
        getById: vi.fn().mockResolvedValue(city_cell),
      },
      troop: {
        listAllInCell: vi.fn(async ({ cell_id }: { cell_id: string }) => [ ...troops.values() ].filter(troop => troop.cell_id === cell_id)),
        listByMovement: vi.fn().mockResolvedValue([]),
        delete: vi.fn(async (troop_id: string) => {
          troops.delete(troop_id)
        }),
        updateOne: vi.fn(async (troop: TroopEntity) => {
          troops.set(troop.id, troop)
        }),
        getInCell: vi.fn(async ({
          cell_id, player_id, code,
        }: { cell_id: string, player_id: string, code: TroopCode }) => {
          const troop = [ ...troops.values() ].find(candidate => candidate.cell_id === cell_id && candidate.player_id === player_id && candidate.code === code)
          if (!troop) {
            throw new Error(TroopError.NOT_FOUND)
          }
          return troop
        }),
      },
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(testResourceStock({
          cell_id: city_cell.id,
          plastic: 100_000,
          mushroom: 100_000,
          plasma: 100_000,
          water: 100_000,
        })),
        updateOne: vi.fn().mockResolvedValue(undefined),
      },
      city: {
        get: vi.fn(async () => city),
        updateOne: vi.fn(async (updated: CityEntity) => {
          city = updated
        }),
      },
      building: { getLevel: vi.fn().mockResolvedValue(1) },
      technology: { getLevel: vi.fn().mockResolvedValue(0) },
      troop_recruit_queue: { deleteByCity: vi.fn().mockResolvedValue(undefined) },
      defense: {
        deleteByCity: vi.fn().mockResolvedValue(undefined),
        removeCount: vi.fn().mockResolvedValue(undefined),
      },
      defense_build_queue: { deleteByCity: vi.fn().mockResolvedValue(undefined) },
      exchange: { listOpenByCityForUpdate: vi.fn().mockResolvedValue([]) },
      player: {
        get: vi.fn(async (player_id: string) => players.get(player_id)),
        listByIds: vi.fn().mockResolvedValue([]),
        addMilitaryValue: vi.fn().mockResolvedValue(undefined),
      },
      ...testWreckageRepositories().repositories,
      ...testBattleRecordRepository().repositories,
    } as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lets the new owner recruit a unit that did not survive the battle there', async () => {
    await applyBattleOutcomes({
      battle_id: 'battle-id',
      winner: BattleWinner.ATTACKER,
      finished_at: 5_000,
    })

    assert.strictEqual(city.player_id, attacker_player_id)
    assert.strictEqual(pending_recruit, null, 'the previous owner\'s batch is cancelled')

    await startTroopRecruitment({
      player_id: attacker_player_id,
      city_id: city.id,
      troop_code: TroopCode.EXPLORER,
      count: 2,
      started_at: 6_000,
    })

    const explorers = [ ...troops.values() ].find(troop => troop.player_id === attacker_player_id && troop.code === TroopCode.EXPLORER)
    assert.ok(explorers)
    assert.strictEqual(explorers.cell_id, city_cell.id)
    assert.strictEqual(explorers.count, 0)
    assert.ok(pending_recruit)
    assert.strictEqual(pending_recruit.player_id, attacker_player_id)
    assert.strictEqual(pending_recruit.troop_id, explorers.id)
    assert.strictEqual(pending_recruit.remaining_count, 2)
  })

  it('leaves the new owner the whole roster of its faction in the city and none of the old owner rows', async () => {
    await applyBattleOutcomes({
      battle_id: 'battle-id',
      winner: BattleWinner.ATTACKER,
      finished_at: 5_000,
    })

    const in_city = [ ...troops.values() ].filter(troop => troop.cell_id === city_cell.id)
    assert.ok(in_city.every(troop => troop.player_id === attacker_player_id))
    assert.deepStrictEqual(
      in_city.map(troop => troop.code).sort(),
      [ ...TroopService.rosterFor(FactionCode.THE_CONFEDERATION) ].sort()
    )
    const legionnaires = in_city.find(troop => troop.code === TroopCode.LEGIONNAIRE)
    assert.strictEqual(legionnaires?.count, 7)
    assert.ok(in_city.filter(troop => troop.code !== TroopCode.LEGIONNAIRE).every(troop => troop.count === 0))
  })
})

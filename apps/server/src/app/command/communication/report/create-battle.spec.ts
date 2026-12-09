import assert from 'node:assert/strict'
import {
  beforeEach, describe, it, vi 
} from 'vitest'
import { Factory } from '#app/factory'
import { createBattleReports } from '#app/command/communication/report/create-battle'
import { BattleEntity } from '#core/combat/entity/battle'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MovementEntity } from '#core/troop/movement/entity'
import { FactionCode } from '#core/faction/constant/code'
import { Repository } from '#app/port/repository/generic'
import { TroopCode } from '#core/troop/constant/code'

describe('createBattleReports', () => {
  let createBattleReportsRepo: ReturnType<typeof vi.fn>

  beforeEach(() => {
    createBattleReportsRepo = vi.fn().mockResolvedValue(undefined)

    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      player: {
        get: vi.fn().mockImplementation((player_id: string) => Promise.resolve({
          id: player_id,
          faction_code: player_id === 'attacker-id'
            ? FactionCode.THE_CONFEDERATION
            : FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
        })),
      },
      report: { createBattleReports: createBattleReportsRepo },
    } as unknown as Repository)
  })

  it('persists battle reports for attacker and defender', async () => {
    const battle = BattleEntity.create({
      id: 'battle-id',
      movement_id: 'movement-id',
      attacker_player_id: 'attacker-id',
      defender_player_id: 'defender-id',
      cell_id: 'cell-id',
      target_kind: BattleTargetKind.FIELD,
      target_id: null,
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.DEFENSIVE,
      current_round: 2,
      status: 'finished',
      winner: BattleWinner.ATTACKER,
      state_json: {
        attacker_stacks: [
          {
            code: 'legionnaire',
            count: 2 
          } 
        ],
        defender_stacks: [],
        attacker_origin: {
          x: 1,
          y: 1 
        },
        cumulative_attacker_losses: [],
        cumulative_defender_losses: [
          {
            code: 'war_machine',
            count: 3 
          } 
        ],
      },
      round_summaries: [
        {
          round: 1,
          attacker_attack_pool: 1,
          defender_attack_pool: 1,
          attacker_life_pool: 1,
          defender_life_pool: 1,
          attacker_losses: [],
          defender_losses: [] 
        } 
      ],
      started_at: 1_000,
      finished_at: 2_000,
    })

    const movement = MovementEntity.create({
      id: 'movement-id',
      player_id: 'attacker-id',
      action: MovementAction.ATTACK,
      origin: {
        x: 1,
        y: 1 
      },
      destination: {
        x: 2,
        y: 2 
      },
      combat_strategy: CombatStrategy.BALANCED,
    })

    const result = await createBattleReports({
      battle,
      movement,
      outcome: {
        occupied: true,
        destroyed_temp_outpost: false,
        loot_applied: false,
        attacker_retreated: false,
      },
      loot: {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      },
      sheltered: {
        plastic: 2000,
        mushroom: 400,
        plasma: 200,
        water: 100,
      },
      finished_at: 2_000,
    })

    assert.strictEqual(createBattleReportsRepo.mock.calls.length, 1)
    const call = createBattleReportsRepo.mock.calls[0][0]
    assert.deepStrictEqual(result, {
      attacker_report_id: call.attacker_report.id,
      defender_report_id: call.defender_report.id,
      reinforcement_reports: [],
    })
    // Only the defender learns what its shelter protected.
    assert.deepStrictEqual(call.defender_metadata.sheltered, {
      plastic: 2000,
      mushroom: 400,
      plasma: 200,
      water: 100,
    })
    assert.deepStrictEqual(call.attacker_metadata.sheltered, {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    })
  })

  describe('wreckage block (slice 048)', () => {
    const battle = () => BattleEntity.create({
      id: 'battle-id',
      movement_id: 'movement-id',
      attacker_player_id: 'attacker-id',
      defender_player_id: 'defender-id',
      cell_id: 'cell-id',
      target_kind: BattleTargetKind.FIELD,
      target_id: null,
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.HOLD_THE_LINE,
      current_round: 2,
      status: 'finished',
      winner: BattleWinner.ATTACKER,
      state_json: {
        attacker_stacks: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 2 
          } 
        ],
        defender_stacks: [],
        attacker_origin: {
          x: 1,
          y: 1 
        },
        cumulative_attacker_losses: [],
        cumulative_defender_losses: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 3 
          },
          {
            code: TroopCode.LEGIONNAIRE,
            count: 1,
            player_id: 'ally-id' 
          } 
        ],
      },
      round_summaries: [],
      started_at: 1_000,
      finished_at: 2_000,
    })
    const movement = MovementEntity.create({
      id: 'movement-id',
      player_id: 'attacker-id',
      action: MovementAction.ATTACK,
      origin: {
        x: 1,
        y: 1 
      },
      destination: {
        x: 2,
        y: 2 
      },
      combat_strategy: CombatStrategy.BALANCED,
    })
    const outcome = {
      occupied: true,
      destroyed_temp_outpost: false,
      loot_applied: true,
      attacker_retreated: false,
    }
    const loot = {
      plastic: 100,
      mushroom: 0,
      plasma: 0,
      water: 0 
    }

    it('shows the haul to the hauling side only, and the created and left amounts to everyone', async () => {
      await createBattleReports({
        battle: battle(),
        movement,
        outcome,
        loot,
        wreckage: {
          created: {
            plastic: 1500,
            mushroom: 750,
            plasma: 0 
          },
          hauled: {
            plastic: 1500,
            mushroom: 200,
            plasma: 0 
          },
          hauler: {
            side: 'attacker',
            player_id: 'attacker-id',
            free_capacity: 1700,
            delivery: { kind: 'return_trip' } 
          },
          returned_overflow: {
            plastic: 0,
            mushroom: 0,
            plasma: 0 
          },
          left: {
            plastic: 0,
            mushroom: 550,
            plasma: 0 
          },
          return_movement_id: 'trip-id',
        },
        finished_at: 2_000,
      })

      const call = createBattleReportsRepo.mock.calls[0][0]
      assert.deepStrictEqual(call.attacker_metadata.outcome.wreckage, {
        created: {
          plastic: 1500,
          mushroom: 750,
          plasma: 0 
        },
        hauled: {
          plastic: 1500,
          mushroom: 200,
          plasma: 0 
        },
        hauled_to: 'return_trip',
        returned_overflow: {
          plastic: 0,
          mushroom: 0,
          plasma: 0 
        },
        left: {
          plastic: 0,
          mushroom: 550,
          plasma: 0 
        },
        return_movement_id: 'trip-id',
      })
      const zero = {
        plastic: 0,
        mushroom: 0,
        plasma: 0 
      }
      for (const metadata of [
        call.defender_metadata,
        call.reinforcement_reports[0].metadata 
      ]) {
        assert.deepStrictEqual(metadata.outcome.wreckage, {
          created: {
            plastic: 1500,
            mushroom: 750,
            plasma: 0 
          },
          hauled: zero,
          hauled_to: null,
          returned_overflow: zero,
          left: {
            plastic: 0,
            mushroom: 550,
            plasma: 0 
          },
        })
      }
      // The attacker's resources keep meaning « loot gained »: the haul is never added.
      assert.deepStrictEqual(call.attacker_report.resources, loot)
    })

    it('records the loot taken from the defender in its report (slice 075); the attacker row is unchanged', async () => {
      await createBattleReports({
        battle: battle(),
        movement,
        outcome,
        loot,
        finished_at: 2_000,
      })

      const call = createBattleReportsRepo.mock.calls[0][0]
      assert.deepStrictEqual(call.defender_report.resources, loot)
      assert.deepStrictEqual(call.attacker_report.resources, loot)
      // Reinforcements lose nothing of their own.
      assert.deepStrictEqual(call.reinforcement_reports[0].report.resources, {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      })
    })

    it('records no loot for the defender when none was applied (slice 075)', async () => {
      await createBattleReports({
        battle: battle(),
        movement,
        outcome: {
          ...outcome,
          loot_applied: false,
        },
        loot,
        finished_at: 2_000,
      })

      const call = createBattleReportsRepo.mock.calls[0][0]
      const nothing = {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      }
      assert.deepStrictEqual(call.defender_report.resources, nothing)
      assert.deepStrictEqual(call.attacker_report.resources, nothing)
    })

    it('keeps a horde\'s loot on the defender row and writes no attacker report (slice 053)', async () => {
      await createBattleReports({
        battle: battle(),
        movement,
        outcome,
        loot,
        horde: {
          id: 'event-id',
          wave: 2,
          wave_count: 5,
          label: 'Nuit des cendres — vague 2/5',
        },
        finished_at: 2_000,
      })

      const call = createBattleReportsRepo.mock.calls[0][0]
      assert.strictEqual(call.attacker_report, null)
      assert.deepStrictEqual(call.defender_report.resources, loot)
    })

    it('omits the block when no wreckage is given (older reports render without it)', async () => {
      await createBattleReports({
        battle: battle(),
        movement,
        outcome,
        loot,
        finished_at: 2_000,
      })

      const call = createBattleReportsRepo.mock.calls[0][0]
      assert.strictEqual('wreckage' in call.attacker_metadata.outcome, false)
      assert.strictEqual('wreckage' in call.defender_metadata.outcome, false)
    })
  })
})

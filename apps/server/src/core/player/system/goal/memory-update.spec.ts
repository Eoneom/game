import assert from 'assert'
import {
  testAiCity,
  testAiOutpost,
  testAiState,
  testKnownCell,
} from '#app/test-support/ai-state'
import { BuildingCode } from '#core/building/constant/code'
import {
  recordTickInMemory,
  refreshMemoryBeforePlan,
} from '#core/player/system/goal/memory-update'
import { AiGoalCode } from '#core/player/system/goal/type'
import { TroopCode } from '#core/troop/constant/code'

const attack = {
  id: 'attack-1',
  target_kind: 'outpost' as const,
  target_id: 'outpost-lost',
  coordinates: {
    x: 54,
    y: 50,
  },
  arrive_at: 2_000,
  origin: {
    x: 70,
    y: 70,
  },
  attacker_player_id: 'raider',
  attacker_name: 'Pillard',
  troops: [
    {
      code: TroopCode.LEGIONNAIRE,
      count: 10,
    },
  ],
  unit_count: null,
  is_horde: false,
}

describe('AI memory updates (slice 058 §5, §9)', () => {
  it('records attacks with their strength and remembers the attacker', () => {
    const state = testAiState({ incoming: [ attack ] })
    const memory = refreshMemoryBeforePlan({
      state,
      blocking: new Set(),
      city_site: null,
    })

    assert.strictEqual(memory.threats.length, 1)
    assert.strictEqual(memory.threats[0].strength, 25_000)
    assert.deepStrictEqual(memory.attackers.map(attacker => [
      attacker.player_id,
      attacker.attacks,
      attacker.captured,
    ]), [
      [
        'raider',
        1,
        false,
      ] 
    ])
  })

  it('marks the attacker of a lost outpost as a captor', () => {
    const first = refreshMemoryBeforePlan({
      state: testAiState({
        incoming: [ attack ],
        outposts: [ testAiOutpost({ id: 'outpost-lost' }) ],
      }),
      blocking: new Set(),
      city_site: null,
    })
    const after = refreshMemoryBeforePlan({
      state: testAiState({ memory: first }),
      blocking: new Set(),
      city_site: null,
    })

    assert.strictEqual(after.attackers[0].captured, true)
  })

  it('starts the « without gatherer » clock of a permanent outpost once gatherers are unlocked', () => {
    const outpost = testAiOutpost()
    const memory = refreshMemoryBeforePlan({
      state: testAiState({
        cities: [ testAiCity({ levels: { [BuildingCode.CLONING_FACTORY]: 3 } }) ],
        outposts: [ outpost ],
      }),
      blocking: new Set(),
      city_site: null,
    })
    assert.strictEqual(memory.outpost_without_gatherer_since[outpost.id], 1_000_000_000)

    const staffed = refreshMemoryBeforePlan({
      state: testAiState({
        cities: [ testAiCity({ levels: { [BuildingCode.CLONING_FACTORY]: 3 } }) ],
        outposts: [
          {
            ...outpost,
            troops: { [TroopCode.HARVESTER]: 1 },
          } 
        ],
        memory,
      }),
      blocking: new Set(),
      city_site: null,
    })
    assert.deepStrictEqual(staffed.outpost_without_gatherer_since, {})
  })

  it('reserves the chosen city site and counts movement saturation', () => {
    const memory = refreshMemoryBeforePlan({
      state: testAiState({
        movement_used: 9,
        movement_limit: 10,
      }),
      blocking: new Set([ 'plastic' ]),
      city_site: testKnownCell({
        x: 62,
        y: 50,
      }),
    })

    assert.deepStrictEqual([
      memory.reserved_city_site?.x,
      memory.reserved_city_site?.y,
    ], [
      62,
      50,
    ])
    assert.strictEqual(memory.movement_saturated_ticks, 1)
    assert.strictEqual(memory.trade_blocked_since.plastic, 1_000_000_000)
  })

  it('keeps goals, decisions, sent spies, raids, abandons and refused claims after the tick', () => {
    const state = testAiState()
    const memory = recordTickInMemory({
      memory: state.memory,
      goals: [
        {
          code: AiGoalCode.ARMY,
          priority: 60,
          status: 'active',
          reason: 'puissance 0/10',
          chain: [],
          steps: [],
        },
      ],
      outcomes: [
        {
          step: {
            goal: AiGoalCode.RAID,
            step: {
              kind: 'spy',
              origin: {
                x: 1,
                y: 1,
              },
              destination: {
                x: 9,
                y: 9,
              },
              troops: [],
            },
            queue: { kind: 'movement' },
            label: 'espionnage',
          },
          result: 'success',
        },
        {
          step: {
            goal: AiGoalCode.EXPAND_OUTPOSTS,
            step: {
              kind: 'base',
              purpose: 'claim',
              origin: {
                x: 1,
                y: 1,
              },
              destination: {
                x: 4,
                y: 4,
              },
              troops: [],
            },
            queue: { kind: 'movement' },
            label: 'avant-poste',
          },
          result: 'skipped',
          reason: 'movement:unreachable',
        },
      ],
      skipped: [
        {
          goal: AiGoalCode.ARMY,
          label: 'recrutement',
          reason: 'ressources insuffisantes',
        },
      ],
      now: 5,
    })

    assert.strictEqual(memory.goals[0].code, AiGoalCode.ARMY)
    assert.deepStrictEqual(memory.spy_requests, [
      {
        x: 9,
        y: 9,
        at: 5,
      },
    ])
    assert.deepStrictEqual(memory.failed_base_cells, [
      {
        x: 4,
        y: 4,
      },
    ])
    assert.deepStrictEqual(memory.decisions.map(decision => decision.result), [
      'skipped',
      'skipped',
      'success',
    ])
  })
})

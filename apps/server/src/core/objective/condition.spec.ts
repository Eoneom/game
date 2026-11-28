import {
  conditionHolds,
  conditionProgress,
  isConditionValid,
  ObjectiveCondition
} from '#core/objective/condition'
import { battleObjectiveDeltas } from '#core/objective/counter'
import {
  nextTier,
  reachedTiers
} from '#core/objective/constant/achievement'

const values = {
  counters: {
    buildings_finished: 7,
    attacks_won: 0,
    defenses_held: 2,
  },
  metrics: {
    'building_level:research_lab': 1,
    'building_level:plastic_warehouse': 1,
  },
} as const

describe('objective conditions (slice 052)', () => {
  it('reads counters, deltas and state metrics', () => {
    expect(conditionHolds({
      kind: 'counter',
      counter: 'buildings_finished',
      target: 7,
    }, values)).toBe(true)
    expect(conditionHolds({
      kind: 'counter_delta',
      counter: 'buildings_finished',
      target: 3,
    }, values, 5)).toBe(false)
    expect(conditionProgress({
      kind: 'counter_delta',
      counter: 'buildings_finished',
      target: 3,
    }, values, 5)).toEqual({
      current: 2,
      target: 3,
    })
    expect(conditionHolds({
      kind: 'state',
      metric: 'building_level:research_lab',
      target: 1,
    }, values)).toBe(true)
  })

  it('combines with all (satisfied sub-conditions as progress) and any', () => {
    const storage: ObjectiveCondition = {
      kind: 'all',
      conditions: [
        {
          kind: 'state',
          metric: 'building_level:plastic_warehouse',
          target: 1,
        },
        {
          kind: 'state',
          metric: 'building_level:mushroom_warehouse',
          target: 1,
        },
      ],
    }
    expect(conditionHolds(storage, values)).toBe(false)
    expect(conditionProgress(storage, values)).toEqual({
      current: 1,
      target: 2,
    })
    expect(conditionHolds({
      kind: 'any',
      conditions: [
        {
          kind: 'counter',
          counter: 'attacks_won',
          target: 1,
        },
        {
          kind: 'counter',
          counter: 'defenses_held',
          target: 1,
        },
      ],
    }, values)).toBe(true)
  })

  it('validates counters and metrics', () => {
    expect(isConditionValid({
      kind: 'state',
      metric: 'story:fragment_count:before',
      target: 4,
    })).toBe(true)
    expect(isConditionValid({
      kind: 'state',
      metric: 'nope' as 'in_alliance',
      target: 1,
    })).toBe(false)
  })

  it('derives battles_fought and keeps positive battle deltas only', () => {
    expect(battleObjectiveDeltas({
      attacks_won: 1,
      attacks_lost: 0,
      attacks_drawn: 0,
      defenses_held: 0,
      defenses_lost: 0,
      units_destroyed: 40,
      units_lost: 3,
      loot_taken: 0,
      cities_captured: 0,
    })).toEqual([
      {
        counter: 'attacks_won',
        delta: 1,
      },
      {
        counter: 'units_destroyed',
        delta: 40,
      },
      {
        counter: 'units_lost',
        delta: 3,
      },
      {
        counter: 'battles_fought',
        delta: 1,
      },
    ])
  })

  it('reaches several tiers at once and points to the next one', () => {
    expect(reachedTiers('scholar', 80)).toEqual([
      'bronze',
      'silver',
    ])
    expect(nextTier('scholar', [
      'bronze',
      'silver',
    ])).toEqual({
      tier: 'gold',
      threshold: 250,
    })
    expect(reachedTiers('guide_complete', 1)).toEqual([ 'gold' ])
    expect(nextTier('guide_complete', [ 'gold' ])).toBeNull()
  })
})

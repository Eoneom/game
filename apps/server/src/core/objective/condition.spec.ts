import { BuildingCode } from '#core/building/constant/code'
import {
  GUILD_BUILDINGS,
  GUILD_TECHNOLOGIES
} from '#core/guild/constant/exclusive'
import {
  conditionHolds,
  conditionMetrics,
  conditionProgress,
  conditionTargets,
  isConditionValid,
  ObjectiveCondition
} from '#core/objective/condition'
import { GUIDE_STEPS } from '#core/objective/constant/guide'
import { TechnologyCode } from '#core/technology/constant/code'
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
      occupations: 0,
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

describe('objective targets (slice 078)', () => {
  const building = (code: string, target: number): ObjectiveCondition => ({
    kind: 'state',
    metric: `building_level:${code}` as `building_level:${BuildingCode}`,
    target,
  })

  it('names one building', () => {
    expect(conditionTargets(building('recycling_plant', 2))).toEqual([
      {
        kind: 'building',
        code: 'recycling_plant',
        level: 2,
      },
    ])
  })

  it('keeps the order of an all, and reads technologies', () => {
    expect(conditionTargets({
      kind: 'all',
      conditions: [
        building('plastic_warehouse', 1),
        building('mushroom_warehouse', 1),
        {
          kind: 'state',
          metric: 'technology_level:architecture',
          target: 3,
        },
      ],
    })).toEqual([
      {
        kind: 'building',
        code: 'plastic_warehouse',
        level: 1,
      },
      {
        kind: 'building',
        code: 'mushroom_warehouse',
        level: 1,
      },
      {
        kind: 'technology',
        code: 'architecture',
        level: 3,
      },
    ])
  })

  it('walks nested any and ignores counters, troop roles and story metrics', () => {
    expect(conditionTargets({
      kind: 'any',
      conditions: [
        {
          kind: 'counter',
          counter: 'buildings_finished',
          target: 3,
        },
        {
          kind: 'state',
          metric: 'troops_owned:scout',
          target: 3,
        },
        {
          kind: 'state',
          metric: 'story:has_fragment:frag.mother_compass.1',
          target: 1,
        },
        {
          kind: 'all',
          conditions: [
            {
              kind: 'counter_delta',
              counter: 'buildings_finished',
              target: 1,
            },
            building('water_purifier', 1),
          ],
        },
      ],
    })).toEqual([
      {
        kind: 'building',
        code: 'water_purifier',
        level: 1,
      },
    ])
  })

  it('keeps one entry named twice, at its first position, with the highest level', () => {
    expect(conditionTargets({
      kind: 'all',
      conditions: [
        building('solar_panel', 1),
        building('research_lab', 1),
        building('solar_panel', 4),
        building('solar_panel', 2),
      ],
    })).toEqual([
      {
        kind: 'building',
        code: 'solar_panel',
        level: 4,
      },
      {
        kind: 'building',
        code: 'research_lab',
        level: 1,
      },
    ])
  })

  it('skips unknown codes', () => {
    expect(conditionTargets({
      kind: 'all',
      conditions: [
        building('ghost_tower', 1),
        {
          kind: 'state',
          metric: 'technology_level:ghost_science' as `technology_level:${TechnologyCode}`,
          target: 1,
        },
      ],
    })).toEqual([])
  })

  it('gives targets to every Guide step on a building or technology level, never the Reliquaire or a guild entry', () => {
    for (const step of GUIDE_STEPS) {
      const names = conditionMetrics(step.condition)
        .some(metric => metric.startsWith('building_level:') || metric.startsWith('technology_level:'))
      const targets = conditionTargets(step.condition)
      expect(targets.length > 0, step.code).toBe(names)
      for (const target of targets) {
        expect(target.code).not.toBe(BuildingCode.RELIQUARY)
        const guild = target.kind === 'building' ? GUILD_BUILDINGS[target.code] : GUILD_TECHNOLOGIES[target.code]
        expect(guild, `${step.code} ${target.code}`).toBeUndefined()
      }
    }
    expect(GUIDE_STEPS.filter(step => conditionTargets(step.condition).length > 0)).toHaveLength(12)
  })
})

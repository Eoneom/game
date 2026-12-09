import assert from 'node:assert/strict'
import {
  testAiCity,
  testAiState,
} from '#app/test-support/ai-state'
import { BuildingCode } from '#core/building/constant/code'
import { SYSTEM_ARMY_POWER_UNIT_VALUE } from '#core/player/system/constants'
import {
  computeDeficits,
} from '#core/player/system/goal/deficit'
import { SYSTEM_ECONOMY_RESEARCH } from '#core/player/system/goal/economy'
import { generateGoalPlans } from '#core/player/system/goal/generator'
import {
  affordableArmyPower,
  aiResearchOrder,
  aiUpkeepShare,
  disbandSteps,
  recruitBlockedByUpkeep,
  refectoryCity,
  refectoryWeight,
} from '#core/player/system/goal/upkeep'
import {
  AiGoalCode,
  type AiState,
  type AiUpkeep,
} from '#core/player/system/goal/type'
import { RankingService } from '#core/ranking/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'

const upkeep = (overrides: Partial<AiUpkeep> = {}): AiUpkeep => ({
  rate_per_hour: 250,
  raw_rate_per_hour: 250,
  mushroom_production_per_hour: 1_000,
  status: 'fed',
  ...overrides,
})

const plan = (state: AiState, code: AiGoalCode) => {
  const found = generateGoalPlans(state).plans.find(entry => entry.code === code)
  assert.ok(found)
  return found
}

/** Slice 077 §6: the AI under troop upkeep. */
describe('AI troop upkeep', () => {
  it('measures the upkeep against the cities\' mushroom production', () => {
    assert.equal(aiUpkeepShare(undefined), 0)
    assert.equal(aiUpkeepShare(upkeep({ rate_per_hour: 0 })), 0)
    assert.equal(aiUpkeepShare(upkeep()), 0.25)
    assert.equal(aiUpkeepShare(upkeep({ mushroom_production_per_hour: 0 })), Number.POSITIVE_INFINITY)
  })

  it('stops recruiting from deficit on', () => {
    assert.equal(recruitBlockedByUpkeep(undefined), false)
    assert.equal(recruitBlockedByUpkeep(upkeep({ status: 'free' })), false)
    assert.equal(recruitBlockedByUpkeep(upkeep({ status: 'fed' })), false)
    for (const status of [
      'deficit',
      'shortage',
      'desertion',
    ] as const) {
      assert.equal(recruitBlockedByUpkeep(upkeep({ status })), true)
    }
  })

  it('affords the army whose upkeep would reach half the production', () => {
    // 10 power units eat 250/h raw (25 each); half of 1 000 leaves 250/h of room: 10 more.
    assert.equal(affordableArmyPower({
      army_power: 10,
      upkeep: upkeep(),
    }), 20)
    // Reductions make each power unit cheaper: 250 effective for 500 raw, 12.5 per unit.
    assert.equal(affordableArmyPower({
      army_power: 20,
      upkeep: upkeep({ raw_rate_per_hour: 500 }),
    }), 40)
    assert.equal(affordableArmyPower({
      army_power: 50,
      upkeep: upkeep({
        rate_per_hour: 5_000,
        raw_rate_per_hour: 5_000,
      }),
    }), 0)
    assert.equal(affordableArmyPower({
      army_power: 10,
      upkeep: undefined,
    }), Number.POSITIVE_INFINITY)
  })

  it('weighs the Réfectoire from 20 % to 50 % of production', () => {
    assert.equal(refectoryWeight(upkeep({ rate_per_hour: 200 })), 0)
    assert.ok(Math.abs(refectoryWeight(upkeep({ rate_per_hour: 350 })) - 1.6) < 1e-9)
    assert.equal(refectoryWeight(upkeep({ rate_per_hour: 900 })), 3)
  })

  it('builds it in the city holding the largest garrison', () => {
    const small = testAiCity({
      id: 'small',
      garrison: { [TroopCode.LEGIONNAIRE]: 5 },
    })
    const large = testAiCity({
      id: 'large',
      is_capital: false,
      garrison: {
        [TroopCode.LEGIONNAIRE]: 3,
        [TroopCode.EXPLORER]: 4,
      },
    })
    assert.equal(refectoryCity({ cities: [
      small,
      large,
    ] })?.id, 'large')
    assert.equal(refectoryCity({ cities: [] }), null)
  })

  it('adds Rationnement after Agronomie 5 above 15 % of production', () => {
    assert.equal(aiResearchOrder(SYSTEM_ECONOMY_RESEARCH, upkeep({ rate_per_hour: 150 })), SYSTEM_ECONOMY_RESEARCH)
    const order = aiResearchOrder(SYSTEM_ECONOMY_RESEARCH, upkeep({ rate_per_hour: 200 }))
    const agronomy = order.findIndex(entry => entry.technology === TechnologyCode.AGRONOMY && entry.level === 5)
    assert.deepEqual(order[agronomy + 1], {
      technology: TechnologyCode.RATIONING,
      level: 3,
    })
    assert.equal(order.some(entry => entry.technology === TechnologyCode.FIELD_RATIONS), false)
    // Without Agronomie 5 in the order, it goes last.
    assert.deepEqual(aiResearchOrder([], upkeep({ rate_per_hour: 200 })), [ {
      technology: TechnologyCode.RATIONING,
      level: 3,
    } ])
  })

  it('disbands combat units down to 90 % of the affordable army in a Shortage', () => {
    const unit = RankingService.troopValue({
      code: TroopCode.LEGIONNAIRE,
      count: 1,
    }) / SYSTEM_ARMY_POWER_UNIT_VALUE
    const army_power = 200 * unit
    const state = {
      army_power,
      cities: [ testAiCity({
        garrison: {
          [TroopCode.LEGIONNAIRE]: 200,
          [TroopCode.EXPLORER]: 50,
        },
      }) ],
      upkeep: upkeep({
        status: 'shortage',
        rate_per_hour: army_power * 25,
        raw_rate_per_hour: army_power * 25,
        mushroom_production_per_hour: army_power * 25,
      }),
    }
    // Half the production affords half the army; 90 % of that stays.
    const target = 0.9 * affordableArmyPower(state)
    const steps = disbandSteps(state)
    assert.equal(steps.length, 1)
    const step = steps[0].step
    assert.ok(step.kind === 'disband')
    assert.equal(step.troop, TroopCode.LEGIONNAIRE)
    assert.equal(step.count, Math.ceil((army_power - target) / unit))
    assert.deepEqual(steps[0].uses_troops?.troops, [ {
      code: TroopCode.LEGIONNAIRE,
      count: step.count,
    } ])
    assert.match(steps[0].label, /^démobiliser \d+ × \[u:legionnaire\]/)

    assert.deepEqual(disbandSteps({
      ...state,
      upkeep: upkeep({ status: 'deficit' }),
    }), [])
    assert.deepEqual(disbandSteps({
      ...state,
      army_power: 0,
    }), [])
  })

  it('adds the upkeep to the hourly mushroom need, production staying gross', () => {
    const state = testAiState()
    const needs = {
      plastic: 0,
      mushroom: 1_000_000,
      plasma: 0,
      water: 0,
    }
    const without = computeDeficits({
      state,
      needs,
      blocking: new Set(),
    })
    const fed = computeDeficits({
      state: {
        ...state,
        upkeep: upkeep({ rate_per_hour: 200_000 }),
      },
      needs,
      blocking: new Set(),
    })
    assert.ok(fed.shortfall.mushroom > without.shortfall.mushroom)
    assert.ok(fed.weights.mushroom > without.weights.mushroom)
  })

  it('stops the army goal at the affordable power with the reason « entretien »', () => {
    const army = plan(testAiState({
      army_power: 10,
      pacing: {
        ...testAiState().pacing,
        army_power: 100,
      },
      upkeep: upkeep({
        rate_per_hour: 500,
        mushroom_production_per_hour: 1_000,
      }),
    }), AiGoalCode.ARMY)
    assert.equal(army.status, 'done')
    assert.match(army.reason, /^entretien · puissance 10\/100 \(abordable 10\)$/)
  })

  it('recruits nothing in deficit, outside the defense of an attack', () => {
    const state = testAiState({
      pacing: {
        ...testAiState().pacing,
        army_power: 100,
      },
      upkeep: upkeep({
        status: 'deficit',
        rate_per_hour: 2_000,
      }),
    })
    const { plans } = generateGoalPlans(state)
    const army = plans.find(entry => entry.code === AiGoalCode.ARMY)
    assert.match(army?.reason ?? '', /^entretien \(deficit\)/)
    assert.equal(plans.filter(entry => entry.code !== AiGoalCode.DEFEND).some(entry => entry.steps.some(step => step.step.kind === 'recruit')), false)
  })

  it('places the disband steps in the army goal during a Shortage', () => {
    const army = plan(testAiState({
      army_power: 100,
      cities: [ testAiCity({ garrison: { [TroopCode.LEGIONNAIRE]: 500 } }) ],
      upkeep: upkeep({
        status: 'shortage',
        rate_per_hour: 2_500,
        raw_rate_per_hour: 2_500,
        mushroom_production_per_hour: 1_000,
      }),
    }), AiGoalCode.ARMY)
    assert.equal(army.status, 'active')
    assert.ok(army.steps.some(step => step.step.kind === 'disband'))
  })

  it('builds toward a Réfectoire in the largest garrison\'s city above 20 % of production', () => {
    const economy = plan(testAiState({
      cities: [ testAiCity({ garrison: { [TroopCode.LEGIONNAIRE]: 50 } }) ],
      upkeep: upkeep({ rate_per_hour: 400 }),
    }), AiGoalCode.CORE_ECONOMY)
    assert.match(economy.reason, /Core I : entretien/)
    // Its chain starts with the command center it requires.
    assert.ok(economy.steps.some(step => step.step.kind === 'upgrade'
      && (step.step.building === BuildingCode.COMMAND_CENTER || step.step.building === BuildingCode.REFECTORY)))
  })
})

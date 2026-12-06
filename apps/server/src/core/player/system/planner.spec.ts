import assert from 'assert'
import {
  testAiCity,
  testAiState,
} from '#app/test-support/ai-state'
import { BuildingCode } from '#core/building/constant/code'
import { planSystemPlayerSteps } from '#core/player/system/planner'
import {
  AiGoalCode,
  type AiCandidateStep,
  type AiGoalPlan,
} from '#core/player/system/goal/type'
import { TroopCode } from '#core/troop/constant/code'

const upgrade = (building: BuildingCode, level: number, cost = 1000, raises_income = false): AiCandidateStep => ({
  step: {
    kind: 'upgrade',
    city_id: 'city-capital',
    building,
    level,
  },
  queue: {
    kind: 'building',
    city_id: 'city-capital',
  },
  pay_city_id: 'city-capital',
  cost: {
    plastic: cost,
    mushroom: 0,
    plasma: 0,
    water: 0,
  },
  raises_income,
  label: `${building} ${level}`,
})

const goal = (code: AiGoalCode, priority: number, steps: AiCandidateStep[], fields: Partial<AiGoalPlan> = {}): AiGoalPlan => ({
  code,
  priority,
  status: 'active',
  reason: '',
  chain: [],
  steps,
  ...fields,
})

describe('planSystemPlayerSteps (slice 058 planner)', () => {
  it('takes one step per goal on a city building queue, the highest priority first', () => {
    const state = testAiState()
    const plan = planSystemPlayerSteps(state, [
      goal(AiGoalCode.ARMY, 10, [
        upgrade(BuildingCode.CLONING_FACTORY, 3),
        upgrade(BuildingCode.CLONING_FACTORY, 4),
      ]),
      goal(AiGoalCode.CORE_ECONOMY, 50, [ upgrade(BuildingCode.RECYCLING_PLANT, 11) ]),
    ])

    assert.deepStrictEqual(plan.steps.map(step => step.label), [
      'recycling_plant 11',
      'cloning_factory 3',
    ])
    assert.deepStrictEqual(plan.steps.map(step => step.goal), [
      AiGoalCode.CORE_ECONOMY,
      AiGoalCode.ARMY,
    ])
  })

  it('stops when the queue has no slot left', () => {
    const state = testAiState({ cities: [ testAiCity({ building_slots: 1 }) ] })
    const plan = planSystemPlayerSteps(state, [
      goal(AiGoalCode.CORE_ECONOMY, 50, [ upgrade(BuildingCode.RECYCLING_PLANT, 11) ]),
      goal(AiGoalCode.ARMY, 10, [ upgrade(BuildingCode.CLONING_FACTORY, 3) ]),
    ])

    assert.strictEqual(plan.steps.length, 1)
    assert.deepStrictEqual(plan.skipped.map(entry => entry.reason), [ 'file pleine' ])
  })

  it('places an Agrandissement on a free queue slot of a full city, never a building level (slice 074)', () => {
    const state = testAiState({
      cities: [
        testAiCity({
          building_slots: 0,
          building_queue_slots: 1,
          room: 0,
        }),
      ],
    })
    const plan = planSystemPlayerSteps(state, [
      goal(AiGoalCode.CORE_ECONOMY, 50, [ upgrade(BuildingCode.CITY_EXTENSION, 1) ]),
      goal(AiGoalCode.ARMY, 40, [ upgrade(BuildingCode.CLONING_FACTORY, 3) ]),
      goal(AiGoalCode.FORTIFY, 30, [ upgrade(BuildingCode.CITY_WALL, 1) ]),
    ])

    assert.deepStrictEqual(plan.steps.map(step => step.label), [ 'city_extension 1' ])
    // The cloning factory has no room; the Enceinte finds the one queue slot taken.
    assert.deepStrictEqual(plan.skipped.map(entry => entry.reason), [ 'file pleine', 'file pleine' ])
  })

  it('keeps a saving goal\'s reserve from other goals, except the income steps of the core economy and defend', () => {
    const state = testAiState({
      cities: [
        testAiCity({
          stock: {
            plastic: 10_000,
            mushroom: 10_000,
            plasma: 0,
            water: 0,
          } 
        }) 
      ] 
    })
    const saving = goal(AiGoalCode.FOUND_CITY, 80, [], {
      status: 'saving',
      reserve: {
        city_id: 'city-capital',
        resources: {
          plastic: 8_000,
          mushroom: 0,
          plasma: 0,
          water: 0,
        },
      },
    })
    const plan = planSystemPlayerSteps(state, [
      saving,
      goal(AiGoalCode.ARMY, 90, [ upgrade(BuildingCode.CLONING_FACTORY, 3, 5_000) ]),
      goal(AiGoalCode.CORE_ECONOMY, 85, [ upgrade(BuildingCode.RECYCLING_PLANT, 11, 5_000, true) ]),
    ])

    assert.deepStrictEqual(plan.steps.map(step => step.goal), [ AiGoalCode.CORE_ECONOMY ])
    assert.deepStrictEqual(plan.skipped.map(entry => entry.reason), [ 'réserve d\'un objectif prioritaire' ])
  })

  it('places defend first and lets it spend below any reserve', () => {
    const state = testAiState({
      cities: [
        testAiCity({
          stock: {
            plastic: 5_000,
            mushroom: 5_000,
            plasma: 0,
            water: 0,
          } 
        }) 
      ] 
    })
    const plan = planSystemPlayerSteps(state, [
      goal(AiGoalCode.FOUND_CITY, 80, [], {
        status: 'saving',
        reserve: {
          city_id: 'city-capital',
          resources: {
            plastic: 5_000,
            mushroom: 0,
            plasma: 0,
            water: 0,
          },
        },
      }),
      goal(AiGoalCode.DEFEND, 1000, [
        {
          step: {
            kind: 'defense',
            city_id: 'city-capital',
            defense: 'rampart' as never,
            count: 2,
          },
          queue: {
            kind: 'defense',
            city_id: 'city-capital',
          },
          pay_city_id: 'city-capital',
          cost: {
            plastic: 1_600,
            mushroom: 800,
            plasma: 0,
            water: 0,
          },
          label: 'remparts',
        },
      ]),
    ])

    assert.deepStrictEqual(plan.steps.map(step => step.goal), [ AiGoalCode.DEFEND ])
  })

  it('reserves a blocked step that comes within the hour against lower goals', () => {
    const state = testAiState({
      cities: [
        testAiCity({
          stock: {
            plastic: 10_000,
            mushroom: 0,
            plasma: 0,
            water: 0,
          },
          production: {
            plastic: 1_000,
            mushroom: 0,
            plasma: 0,
            water: 0,
          },
        }) 
      ] 
    })
    const plan = planSystemPlayerSteps(state, [
      goal(AiGoalCode.UNLOCK_GATHERERS, 90, [ upgrade(BuildingCode.CLONING_FACTORY, 3, 12_000) ]),
      goal(AiGoalCode.ARMY, 10, [ upgrade(BuildingCode.COMMAND_CENTER, 1, 3_000) ]),
    ])

    assert.strictEqual(plan.steps.length, 0)
    assert.deepStrictEqual(plan.skipped.map(entry => entry.reason), [
      'ressources insuffisantes',
      'réserve d\'un objectif prioritaire',
    ])
  })

  it('takes the troops of a movement out of the garrison: a second claim with the same gatherer is skipped', () => {
    const city = testAiCity({ garrison: { [TroopCode.HARVESTER]: 1 } })
    const claim = (x: number): AiCandidateStep => ({
      step: {
        kind: 'base',
        purpose: 'claim',
        origin: {
          x: 50,
          y: 50,
        },
        destination: {
          x,
          y: 50,
        },
        troops: [
          {
            code: TroopCode.HARVESTER,
            count: 1,
          },
        ],
      },
      queue: { kind: 'movement' },
      uses_troops: {
        cell_id: city.cell.id,
        troops: [
          {
            code: TroopCode.HARVESTER,
            count: 1,
          },
        ],
      },
      label: `claim ${x}`,
    })
    const plan = planSystemPlayerSteps(testAiState({ cities: [ city ] }), [
      goal(AiGoalCode.EXPAND_OUTPOSTS, 75, [
        claim(55),
        claim(45),
      ]) 
    ])

    assert.deepStrictEqual(plan.steps.map(step => step.label), [ 'claim 55' ])
    assert.deepStrictEqual(plan.skipped.map(entry => entry.reason), [ 'troupes indisponibles' ])
  })

  it('sends a gatherer and a hauler to the same outpost in one plan', () => {
    const city = testAiCity({
      garrison: {
        [TroopCode.HARVESTER]: 1,
        [TroopCode.HAULER]: 1,
      } 
    })
    const staff = (code: TroopCode): AiCandidateStep => ({
      step: {
        kind: 'base',
        purpose: 'staff',
        origin: {
          x: 50,
          y: 50,
        },
        destination: {
          x: 54,
          y: 50,
        },
        troops: [
          {
            code,
            count: 1,
          },
        ],
      },
      queue: { kind: 'movement' },
      label: code,
    })
    const plan = planSystemPlayerSteps(testAiState({ cities: [ city ] }), [
      goal(AiGoalCode.STAFF_OUTPOSTS, 90, [
        staff(TroopCode.HARVESTER),
        staff(TroopCode.HAULER),
      ]) 
    ])

    assert.strictEqual(plan.steps.length, 2)
  })

  it('respects the movement cap', () => {
    const city = testAiCity({ garrison: { [TroopCode.SEEKER]: 5 } })
    const explore = (x: number): AiCandidateStep => ({
      step: {
        kind: 'explore',
        origin: {
          x: 50,
          y: 50,
        },
        destination: {
          x,
          y: 50,
        },
        troops: [
          {
            code: TroopCode.SEEKER,
            count: 1,
          },
        ],
      },
      queue: { kind: 'movement' },
      label: `explore ${x}`,
    })
    const plan = planSystemPlayerSteps(testAiState({
      cities: [ city ],
      movement_used: 4,
      movement_limit: 5,
    }), [
      goal(AiGoalCode.EXPAND_OUTPOSTS, 75, [
        explore(60),
        explore(61),
      ]) 
    ])

    assert.strictEqual(plan.steps.length, 1)
    assert.deepStrictEqual(plan.skipped.map(entry => entry.reason), [ 'plus de mouvement disponible' ])
  })
})

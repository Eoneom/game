import assert from 'node:assert/strict'
import { testAiCity } from '#app/test-support/ai-state'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { FactionCode } from '#core/faction/constant/code'
import type { OccupationView } from '#core/occupation/view'
import {
  aiAttackMode,
  decideOccupationSteps,
} from '#core/player/system/goal/occupation'
import { rosterFor } from '#core/player/system/goal/roster'
import type { AiMovement } from '#core/player/system/goal/type'
import { TroopCode } from '#core/troop/constant/code'

const NOW = 1_000_000
const roster = rosterFor(FactionCode.THE_CONFEDERATION)

function view(overrides: Partial<OccupationView> = {}): OccupationView {
  return {
    id: 'occupation-1',
    role: 'occupier',
    location: {
      kind: 'city',
      id: 'city-occupied',
      name: 'Ville',
    },
    coordinates: {
      x: 60,
      y: 50,
    },
    owner: {
      id: 'owner',
      name: 'Owner',
      faction_code: FactionCode.THE_SYMBIOSIS,
    },
    occupier: {
      id: 'ai',
      name: 'AI',
      faction_code: FactionCode.THE_CONFEDERATION,
    },
    started_at: 0,
    resistance: 20,
    growth_per_hour: 1,
    coverage: 1.5,
    garrison_power: 1800,
    required_power: 1200,
    sabotage_per_hour: 0,
    sabotage_rate_per_hour: 0.005,
    policy: 'normal',
    combat_strategy: CombatStrategy.BALANCED,
    tribute: {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    },
    tribute_cap: {
      plastic: 24_000,
      mushroom: 0,
      plasma: 0,
      water: 0,
    },
    tribute_hauled: 0,
    revolt_cooldown_until: null,
    militia: {
      current: 0,
      full: 50,
      full_at: null,
    },
    garrison: [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 70,
        player_id: 'ai',
      },
    ],
    hidden: null,
    insurgent_power: null,
    insurgent_militia: null,
    ...overrides,
  }
}

const home = testAiCity({
  garrison: {
    [TroopCode.LEGIONNAIRE]: 100,
  },
})

const decide = (views: OccupationView[], movements: AiMovement[] = []) => decideOccupationSteps({
  occupations: views,
  cities: [ home ],
  movements,
  roster,
  now: NOW,
}).map(({ step }) => step)

describe('AI occupations (slice 070 §8)', () => {
  describe('attack mode', () => {
    const army = [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 70,
      },
    ]

    it('occupies a city only with carriers and at least 1.5 × the required power', () => {
      // 50 militia: 1 200 required, 1 800 needed; 70 legionnaires are 1 820.
      assert.equal(aiAttackMode({
        may_occupy: true,
        target_kind: 'city',
        full_militia: 50,
        army,
        carriers: 2,
      }), 'occupy')
      assert.equal(aiAttackMode({
        may_occupy: true,
        target_kind: 'city',
        full_militia: 50,
        army: [
          {
            code: TroopCode.LEGIONNAIRE,
            count: 69,
          },
        ],
        carriers: 2,
      }), 'raid')
      assert.equal(aiAttackMode({
        may_occupy: true,
        target_kind: 'city',
        full_militia: 50,
        army,
        carriers: 0,
      }), 'raid')
    })

    it('raids for a profile that may not occupy, and raids outposts', () => {
      assert.equal(aiAttackMode({
        may_occupy: false,
        target_kind: 'city',
        full_militia: 10,
        army,
        carriers: 5,
      }), 'raid')
      assert.equal(aiAttackMode({
        may_occupy: true,
        target_kind: 'outpost',
        full_militia: 10,
        army,
        carriers: 5,
      }), 'raid')
    })
  })

  describe('as occupier', () => {
    it('does nothing while the occupation is calm and covered', () => {
      assert.deepEqual(decide([ view() ]), [])
    })

    it('reinforces below coverage 1.2 from the nearest city, once', () => {
      const steps = decide([
        view({
          coverage: 1,
          garrison_power: 1200,
        }),
      ])
      assert.equal(steps.length, 1)
      const [ step ] = steps
      assert.equal(step.kind, 'base')
      assert.ok(step.kind === 'base' && step.purpose === 'reinforce')
      // 240 power missing: 10 legionnaires (26 each).
      assert.ok(step.kind === 'base' && step.troops[0].count === 10)
      assert.deepEqual(decide([
        view({
          coverage: 1,
          garrison_power: 1200,
        }),
      ], [
        {
          id: 'm',
          action: 'base' as never,
          origin: {
            x: 50,
            y: 50,
          },
          destination: {
            x: 60,
            y: 50,
          },
          troops: {},
          resources: {
            plastic: 0,
            mushroom: 0,
            plasma: 0,
            water: 0,
          },
          is_return: false,
          started_at: 0,
          arrive_at: null,
          current: null,
          combat_strategy: null,
        },
      ]), [])
    })

    it('switches to « Légère » above resistance 60 and back below', () => {
      assert.deepEqual(decide([ view({ resistance: 61 }) ]), [
        {
          kind: 'occupation_policy',
          occupation_id: 'occupation-1',
          policy: 'light',
        },
      ])
      assert.deepEqual(decide([
        view({
          resistance: 30,
          policy: 'light',
        }),
      ]), [
        {
          kind: 'occupation_policy',
          occupation_id: 'occupation-1',
          policy: 'normal',
        },
      ])
    })

    it('hauls the tribute with the garrison\'s carriers once it holds 6 h of production', () => {
      const garrison = [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 70,
          player_id: 'ai',
        },
        {
          code: roster.carrier ?? TroopCode.LIGHT_TRANSPORTER,
          count: 3,
          player_id: 'ai',
        },
      ]
      assert.deepEqual(decide([
        view({
          garrison,
          tribute: {
            plastic: 5_999,
            mushroom: 0,
            plasma: 0,
            water: 0,
          },
        }),
      ]), [])
      const steps = decide([
        view({
          garrison,
          tribute: {
            plastic: 6_000,
            mushroom: 0,
            plasma: 0,
            water: 0,
          },
        }),
      ])
      assert.equal(steps[0].kind, 'occupation_haul')
      assert.ok(steps[0].kind === 'occupation_haul' && steps[0].troops[0].count === 3)
    })

    it('lifts the occupation above resistance 85 with coverage below 1', () => {
      assert.deepEqual(decide([
        view({
          resistance: 86,
          coverage: 0.9,
        }),
      ]), [
        {
          kind: 'occupation_withdraw',
          occupation_id: 'occupation-1',
        },
      ])
      assert.ok(!decide([
        view({
          resistance: 86,
          coverage: 1.3,
        }),
      ]).some(step => step.kind === 'occupation_withdraw'))
    })
  })

  describe('as owner', () => {
    const owned = (overrides: Partial<OccupationView>) => view({
      role: 'owner',
      owner: {
        id: 'ai',
        name: 'AI',
        faction_code: FactionCode.THE_CONFEDERATION,
      },
      occupier: {
        id: 'enemy',
        name: 'Enemy',
        faction_code: FactionCode.THE_SYMBIOSIS,
      },
      hidden: [],
      ...overrides,
    })

    it('revolts at 1.2 × the garrison\'s power outside the cooldown', () => {
      const steps = decide([
        owned({
          insurgent_power: 2160,
          garrison_power: 1800,
        }),
      ])
      assert.equal(steps[0].kind, 'revolt')
      assert.ok(!decide([
        owned({
          insurgent_power: 2160,
          garrison_power: 1800,
          revolt_cooldown_until: NOW + 1,
        }),
      ]).some(step => step.kind === 'revolt'))
    })

    it('sends a liberation from another city when it brings the insurgents to 1.2 ×, and recruits hidden units', () => {
      const steps = decide([
        owned({
          insurgent_power: 1200,
          garrison_power: 1800,
        }),
      ])
      assert.deepEqual(steps.map(step => step.kind), [
        'attack',
        'recruit',
      ])
      assert.ok(steps[0].kind === 'attack' && steps[0].target_player_id === 'enemy')
      assert.ok(steps[1].kind === 'recruit' && steps[1].city_id === 'city-occupied')
    })
  })
})

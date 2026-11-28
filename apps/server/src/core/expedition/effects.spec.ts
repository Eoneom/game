import { fixtureExplorationContent } from '#app/test-support/exploration-content'
import type {
  Effect,
  OutcomeDefinition,
} from '#content/exploration/schema'
import { NEUTRAL_COMBAT_MODIFIERS } from '#core/combat/type/battle-stack'
import {
  capCarriedResources,
  pickOutcome,
  resolveOutcome,
  type ResolveEnvironment,
} from '#core/expedition/effects'
import { buildTroopProfile } from '#core/expedition/profile'
import { createSeededRandom } from '#core/expedition/random'
import type { StoryContext } from '#core/expedition/type'
import { FactionCode } from '#core/faction/constant/code'
import type { SiteTier } from '#core/site/constant/rules'
import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import type { TroopCount } from '#core/troop/type'

const story = (overrides: Partial<StoryContext> = {}): StoryContext => ({
  faction_code: FactionCode.THE_SYMBIOSIS,
  owned_fragment_ids: new Set(),
  fragment_counts: {},
  chain_steps: {},
  completed_chains: new Set(),
  ...overrides,
})

const run = ({
  effects,
  troops = [
    {
      code: TroopCode.EXPLORER,
      count: 10,
    } 
  ],
  tier = 1,
  seed = 1,
  story_context = story(),
}: {
  effects: Effect[]
  troops?: TroopCount[]
  tier?: SiteTier | null
  seed?: number
  story_context?: StoryContext
}) => {
  const env: ResolveEnvironment = {
    content: fixtureExplorationContent(),
    story: story_context,
    profile: buildTroopProfile({
      troops,
      carrier_capacity_multiplier: 1,
    }),
    faction_code: story_context.faction_code,
    tier,
    combat_modifiers: NEUTRAL_COMBAT_MODIFIERS,
    random: createSeededRandom(seed, 'test'),
  }
  return resolveOutcome({
    outcome: {
      id: 'o',
      weight: 1,
      text: 'Texte.',
      effects,
    },
    troops,
    env,
  })
}

describe('expedition effects (slice 049)', () => {
  it('rolls resources inside their range, times the tier reward multiplier', () => {
    for (let seed = 0; seed < 10; seed += 1) {
      const plan = run({
        effects: [
          {
            kind: 'resources',
            plastic: [
              100,
              200,
            ],
          },
        ],
        tier: 2,
        seed,
      })
      expect(plan.resources_found.plastic).toBeGreaterThanOrEqual(300)
      expect(plan.resources_found.plastic).toBeLessThanOrEqual(600)
    }
  })

  it('caps the haul by transport capacity in the order plastic, mushroom, plasma, water (water weighs 2)', () => {
    expect(capCarriedResources({
      found: {
        plastic: 300,
        mushroom: 300,
        plasma: 3,
        water: 50,
      },
      capacity: 1000,
    })).toEqual({
      carried: {
        plastic: 300,
        mushroom: 300,
        plasma: 3,
        water: 50,
      },
      left_behind: {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      },
    })
    expect(capCarriedResources({
      found: {
        plastic: 300,
        mushroom: 300,
        plasma: 2,
        water: 50,
      },
      capacity: 750,
    })).toEqual({
      carried: {
        plastic: 300,
        mushroom: 300,
        plasma: 1,
        water: 25,
      },
      left_behind: {
        plastic: 0,
        mushroom: 0,
        plasma: 1,
        water: 25,
      },
    })
  })

  it('loses floor(count × ratio × tier) per stack, and at least one unit of the largest stack', () => {
    const plan = run({
      effects: [
        {
          kind: 'troop_loss',
          ratio: 0.2,
        },
      ],
      troops: [
        {
          code: TroopCode.EXPLORER,
          count: 10,
        },
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 3,
        },
      ],
      tier: 3,
    })
    expect(plan.losses).toEqual([
      {
        code: TroopCode.EXPLORER,
        count: 4,
      },
      {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 1,
      },
    ])
    const small = run({
      effects: [
        {
          kind: 'troop_loss',
          ratio: 0.05,
          roles: [ TroopRole.CARRIER ],
        },
      ],
      troops: [
        {
          code: TroopCode.EXPLORER,
          count: 10,
        },
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 3,
        },
      ],
    })
    expect(small.losses).toEqual([
      {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 1,
      },
    ])
  })

  it('wins or loses skirmishes against tier-scaled guardians and follows the right branch', () => {
    const fight = (troops: TroopCount[]) => run({
      effects: [
        {
          kind: 'skirmish',
          guardians: [
            {
              code: TroopCode.PENITENT_HORDE,
              count: 5,
            },
          ],
          on_win: [
            {
              kind: 'resources',
              plastic: [
                100,
                100,
              ],
            },
          ],
          on_loss: [ { kind: 'deplete_site' } ],
        },
      ],
      troops,
      tier: 2,
    })
    const won = fight([
      {
        code: TroopCode.LEGIONNAIRE,
        count: 400,
      },
    ])
    expect(won.skirmish).toMatchObject({
      winner: 'attacker',
      guardians: [
        {
          code: TroopCode.PENITENT_HORDE,
          count: 13,
        },
      ],
    })
    expect(won.resources_found.plastic).toBe(300)
    expect(won.deplete_site).toBe(false)
    const lost = fight([
      {
        code: TroopCode.EXPLORER,
        count: 1,
      },
    ])
    expect(lost.skirmish?.winner).not.toBe('attacker')
    expect(lost.deplete_site).toBe(true)
    expect(lost.survivors).toEqual([])
  })

  it('recruits units of the player faction with the role', () => {
    const plan = run({
      effects: [
        {
          kind: 'recruits',
          role: TroopRole.SCOUT,
          count: [
            2,
            2,
          ],
        },
      ],
    })
    expect(plan.recruits).toEqual([
      {
        code: TroopCode.DRIFTING_SPORE,
        count: 2,
      },
    ])
  })

  it('collects deplete, reveal area and delays', () => {
    const plan = run({
      effects: [
        { kind: 'deplete_site' },
        {
          kind: 'reveal_area',
          radius: 3,
        },
        {
          kind: 'delay',
          minutes: 20,
        },
        {
          kind: 'delay',
          minutes: 10,
        },
      ],
    })
    expect(plan).toMatchObject({
      deplete_site: true,
      reveal_area_radius: 3,
      delay_minutes: 30,
    })
  })

  it('grants a lore fragment, then turns duplicates into 25 water × tier', () => {
    const fresh = run({
      effects: [
        {
          kind: 'fragment',
          lore: 'before',
        } 
      ] 
    })
    expect(fresh.fragments).toHaveLength(1)
    const full = run({
      effects: [
        {
          kind: 'fragment',
          lore: 'before',
        } 
      ],
      tier: 2,
      story_context: story({
        owned_fragment_ids: new Set([
          'frag.before.1',
          'frag.before.2',
        ]),
        fragment_counts: { before: 2 },
      }),
    })
    expect(full.fragments).toEqual([])
    expect(full.duplicates).toBe(1)
    expect(full.resources_found.water).toBe(75)
  })

  it('falls back to before while last_years is locked', () => {
    const plan = run({
      effects: [
        {
          kind: 'fragment',
          lore: 'last_years',
        } 
      ] 
    })
    expect(plan.fragments[0].arc).toBe('before')
  })

  it('starts an unstarted chain and plans the next private site', () => {
    const plan = run({
      effects: [
        {
          kind: 'fragment',
          chain_start: 'any',
        } 
      ] 
    })
    expect(plan.fragments).toEqual([
      {
        fragment_id: 'frag.mother_compass.1',
        arc: 'mother_compass',
        chain: {
          chain: 'mother_compass',
          step: 1,
        },
      },
    ])
    expect(plan.reveal_sites).toEqual([
      expect.objectContaining({
        chain: 'mother_compass',
        step: 2,
        site_type: 'trace',
        site_name: 'Dernier relais',
      }),
    ])
    // Already started: a loose fragment instead.
    const again = run({
      effects: [
        {
          kind: 'fragment',
          chain_start: 'any',
        } 
      ],
      story_context: story({ chain_steps: { mother_compass: 1 } }),
    })
    expect(again.fragments[0].arc).toBe('before')
  })

  it('grants a chain fragment only as the next step, and completes a rebuild chain on its last one', () => {
    const skipped = run({
      effects: [
        {
          kind: 'fragment',
          id: 'frag.mother_compass.3',
        } 
      ],
      story_context: story({ chain_steps: { mother_compass: 1 } }),
    })
    expect(skipped.fragments).toEqual([])
    const last = run({
      effects: [
        {
          kind: 'fragment',
          id: 'frag.mother_compass.5',
        } 
      ],
      story_context: story({ chain_steps: { mother_compass: 4 } }),
    })
    expect(last.completed_chains).toEqual([ 'mother_compass' ])
    expect(last.reveal_sites).toEqual([])
  })

  it('picks the same outcome for the same seed and choice', () => {
    const outcomes: OutcomeDefinition[] = [
      {
        id: 'a',
        weight: 1,
        text: 'A.',
        effects: [ { kind: 'nothing' } ],
      },
      {
        id: 'b',
        weight: 1,
        text: 'B.',
        effects: [ { kind: 'nothing' } ],
      },
    ]
    const picks = new Set<string>()
    for (let seed = 0; seed < 20; seed += 1) {
      const first = pickOutcome(outcomes, createSeededRandom(seed, 'choice:bold'))?.id
      expect(pickOutcome(outcomes, createSeededRandom(seed, 'choice:bold'))?.id).toBe(first)
      picks.add(first as string)
    }
    expect(picks.size).toBe(2)
  })
})

import { EXPLORATION_CONTENT } from '#content/exploration/index'
import {
  buildRelicContent,
  RELIC_CONTENT,
} from '#content/relics/index'
import type { RelicDefinition } from '#content/relics/schema'
import { validateRelicContent } from '#content/relics/validate'
import { RELIC_CODES } from '#core/journal/constant/arc'
import {
  relicEffectText,
  type RelicTextNames,
} from '#core/relic/format'

const NAMES: RelicTextNames = {
  siteType: code => EXPLORATION_CONTENT.site_types.get(code)?.name ?? code,
  relic: code => RELIC_CONTENT.by_code.get(code)?.name ?? code,
}

const POWER_IDS = [
  'compass.steady',
  'compass.corridor',
  'compass.survey',
  'heart.pulse',
  'heart.bloom',
  'heart.swarm',
  'key.perimeter',
  'key.lockdown',
  'key.sentinel',
  'censer.fervour',
  'censer.starless',
  'censer.call',
  'prism.focus',
  'prism.overload',
  'prism.resonance',
  'eye.watch',
  'eye.gaze',
  'eye.gaze_back',
]

describe('relic content (slices 050 / 051)', () => {
  it('passes every validation rule against the real exploration content', () => {
    expect(validateRelicContent(RELIC_CONTENT, EXPLORATION_CONTENT)).toEqual([])
  })

  it('ships the six relics with their power ids, 3 rebuild and 3 excavation, one hidden power each', () => {
    expect(RELIC_CONTENT.relics.map(relic => relic.code)).toEqual([ ...RELIC_CODES ])
    expect(RELIC_CONTENT.relics.flatMap(relic => relic.powers.map(power => power.id))).toEqual(POWER_IDS)
    expect(RELIC_CONTENT.relics.filter(relic => relic.acquisition === 'rebuild')).toHaveLength(3)
    expect(RELIC_CONTENT.relics.filter(relic => relic.acquisition === 'excavate')).toHaveLength(3)
    for (const relic of RELIC_CONTENT.relics) {
      expect(relic.powers.filter(power => power.hidden)).toHaveLength(1)
      expect(relic.powers.every(power => !power.hidden || !(power.drawbacks?.length))).toBe(true)
    }
    expect(RELIC_CONTENT.by_code.get('varga_eye')?.starts_dormant).toBe(true)
  })

  it('matches the rebuild costs of slice 051', () => {
    expect(RELIC_CONTENT.by_code.get('mother_compass')?.rebuild).toEqual({
      cost: {
        plastic: 70000,
        mushroom: 50000,
        plasma: 15000,
        water: 2500,
      },
      duration_s: 16 * 3600,
    })
    expect(RELIC_CONTENT.by_code.get('ostrel_prism')?.rebuild?.duration_s).toBe(20 * 3600)
  })

  it('refuses numbers out of the effect bounds, missing hints and awakening a relic that never sleeps', () => {
    const broken: RelicDefinition = {
      ...RELIC_CONTENT.by_code.get('ostrel_prism') as RelicDefinition,
      powers: [
        {
          id: 'prism.too_much',
          kind: 'passive',
          name: 'Trop',
          description: 'Trop fort.',
          hidden: true,
          effects: [
            {
              kind: 'production_multiplier',
              resource: 'plasma',
              value: 2,
              scope: 'city',
            },
          ],
        },
        {
          id: 'prism.wake',
          kind: 'world',
          name: 'Réveil',
          description: 'Réveille.',
          hidden: false,
          effects: [
            {
              kind: 'awaken_relic',
              relic: 'mother_compass',
            },
          ],
          world: { trigger: { held_for_s: 60 } },
        },
      ],
    }
    const problems = validateRelicContent(buildRelicContent([ broken ]), EXPLORATION_CONTENT)
    expect(problems.some(problem => problem.includes('outside [0.5, 1.5]'))).toBe(true)
    expect(problems.some(problem => problem.includes('hint: missing text'))).toBe(true)
    expect(problems.some(problem => problem.includes('must start dormant'))).toBe(true)
    expect(problems.some(problem => problem.includes('at least one hour'))).toBe(true)
  })

  it('renders every effect text in French (snapshot per relic)', () => {
    const texts = Object.fromEntries(RELIC_CONTENT.relics.map(relic => [
      relic.code,
      relic.powers.map(power => ({
        id: power.id,
        effects: power.effects.map(effect => relicEffectText(effect, NAMES)),
        drawbacks: (power.drawbacks ?? []).map(effect => relicEffectText(effect, NAMES)),
      })),
    ]))
    expect(texts).toMatchSnapshot()
  })

  it('keeps « VARGA » and « Voile » out of the Act I relics', () => {
    for (const code of [
      'mother_compass',
      'strain_heart',
      'rampart_key',
      'first_ash_censer',
    ] as const) {
      const relic = RELIC_CONTENT.by_code.get(code) as RelicDefinition
      const texts = [
        relic.name,
        relic.flavour,
        ...relic.powers.flatMap(power => [
          power.name,
          power.description,
          power.hint ?? '',
          power.world?.announce ?? '',
        ]),
      ]
      for (const text of texts) {
        expect(text).not.toMatch(/VARGA|Voile/)
      }
    }
  })
})

import { fixtureExplorationContent } from '#app/test-support/exploration-content'
import {
  buildExplorationContent,
  type ExplorationContent,
} from '#content/exploration/index'
import type {
  ChainDefinition,
  Effect,
  SiteEventDefinition,
} from '#content/exploration/schema'
import {
  delay,
  depleteSite,
  fragment,
  guardian,
  leave,
  outcome,
  range,
  recruits,
  relicDig,
  revealArea,
  skirmish,
} from '#content/exploration/build'
import {
  typographyProblems,
  validateExplorationContent,
} from '#content/exploration/validate'
import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'

type Source = ExplorationContent['source']

/** Validates the fixture pack after `change` edits a deep copy of its source. */
const problemsAfter = (change: (source: Source) => void): string[] => {
  const source = structuredClone(fixtureExplorationContent().source) as Source
  change(source)
  return validateExplorationContent(buildExplorationContent(source))
}

const eventOf = (source: Source, id: string): SiteEventDefinition => {
  const found = source.events.find(event => event.id === id)
  if (!found) {
    throw new Error(id)
  }
  return found
}

/** A public bunker event whose careful choice yields `effects`. */
const bunkerEvent = (id: string, ...effects: Effect[]): SiteEventDefinition => ({
  id,
  site_type: 'bunker',
  title: 'Une salle',
  text: 'Une pièce.',
  weight: 1,
  choices: [
    {
      id: 'careful',
      stance: 'careful',
      label: 'Fouiller',
      outcomes: [ outcome('done', 1, 'Fait.', ...effects) ],
    },
    leave('Partir'),
  ],
})

const chainOf = (source: Source): ChainDefinition => source.chains[0]

describe('exploration content validation (slice 049 / 051)', () => {
  it('accepts the fixture pack', () => {
    expect(problemsAfter(() => undefined)).toEqual([])
  })

  describe('typography', () => {
    it('wants non-breaking spaces inside guillemets and none plain before ; : ! ?', () => {
      expect(typographyProblems('Il dit : « oui »')).toEqual([])
      expect(typographyProblems('«oui»')).toEqual([
        '« must be followed by a non-breaking space',
        '» must be preceded by a non-breaking space',
      ])
      expect(typographyProblems('Quoi ?')).toEqual([ 'plain space before ; : ! ?' ])
      expect(typographyProblems(' padded')).toEqual([ 'empty or padded text' ])
      expect(typographyProblems('')).toEqual([ 'empty or padded text' ])
    })
  })

  it('reports duplicate, badly weighted and over-long site types', () => {
    const problems = problemsAfter(source => {
      source.site_types.push({
        ...source.site_types[0],
        visits: 0,
      })
      source.site_types[1] = {
        ...source.site_types[1],
        name: 'N'.repeat(51),
        tier_weights: [ 0, 0, 0 ],
      }
    })
    const second = fixtureExplorationContent().source.site_types[1].code
    expect(problems).toEqual(expect.arrayContaining([
      'bunker: duplicate site type',
      'bunker: invalid visits or weights',
      `${second}: invalid visits or weights`,
      `${second}.name: text longer than 50 (51)`,
    ]))
  })

  it('reports fragment ids, placeholders and relic hints', () => {
    const problems = problemsAfter(source => {
      source.fragments.push(
        { ...source.fragments[0] },
        {
          ...source.fragments[0],
          id: 'frag.before.9',
          arc: 'last_years',
        },
        {
          ...source.fragments[0],
          id: 'frag.before.10',
          text: 'Vers ({x}, {y}).',
        },
        {
          ...source.fragments[0],
          id: 'frag.before.11',
          text: 'Un {mystère}.',
          relic_hint: 'golden_spoon' as never,
        },
      )
    })
    expect(problems).toEqual(expect.arrayContaining([
      'frag.before.1: duplicate fragment id',
      'frag.before.9: id must be frag.<arc>.<n>',
      'frag.before.10: placeholders only in chain fragments that reveal a site',
      'frag.before.11: unknown placeholder',
      'frag.before.11: unknown relic hint',
    ]))
  })

  it('reports event ids, site types, weights and duplicates', () => {
    const problems = problemsAfter(source => {
      const original = eventOf(source, 'evt.bunker.01')
      source.events.push(
        structuredClone(original),
        {
          ...structuredClone(original),
          id: 'evt.bunker.1',
        },
        {
          ...structuredClone(original),
          id: 'evt.castle.01',
          site_type: 'castle' as never,
          weight: 1.5,
        },
      )
    })
    expect(problems).toEqual(expect.arrayContaining([
      'evt.bunker.01: duplicate event id',
      'evt.bunker.1: id must be evt.bunker.<nn>',
      'evt.castle.01: unknown site type',
      'evt.castle.01: weight must be a positive integer',
    ]))
  })

  it('wants a trouvaille with one implicit choice and no skirmish', () => {
    const problems = problemsAfter(source => {
      const trouvaille = eventOf(source, 'evt.trouvaille.01')
      trouvaille.choices[0].id = 'take'
      trouvaille.choices[0].outcomes[0].effects.push(skirmish({
        guardians: [ guardian(TroopCode.LEGIONNAIRE, 2) ],
        on_win: [],
        on_loss: [],
      }))
    })
    expect(problems).toEqual(expect.arrayContaining([
      'evt.trouvaille.01: a trouvaille has exactly one implicit choice `auto`',
      'evt.trouvaille.01.take.flask: no skirmish in a trouvaille',
    ]))
  })

  it('reports choice rules: stances, duplicates, outcomes and a leave that is not safe', () => {
    const problems = problemsAfter(source => {
      const event = eventOf(source, 'evt.bunker.02')
      event.choices.push(
        {
          ...structuredClone(event.choices[0]),
        },
        {
          id: 'empty',
          stance: 'bold',
          label: 'Rien',
          outcomes: [],
        },
      )
      event.choices[1].outcomes.push({
        ...event.choices[1].outcomes[0],
        effects: [ delay(5) ],
      })
      event.choices[0].outcomes.push({
        ...event.choices[0].outcomes[0],
        weight: 0,
      })
    })
    expect(problems).toEqual(expect.arrayContaining([
      'evt.bunker.02: a site event has 2–3 choices',
      'evt.bunker.02: at most one choice per stance',
      'evt.bunker.02.careful: duplicate choice id',
      'evt.bunker.02.empty: at least one outcome',
      'evt.bunker.02.leave: a leave choice is always safe (nothing)',
      'evt.bunker.02.careful.read: duplicate outcome id',
      'evt.bunker.02.careful.read: weight must be a positive integer',
    ]))
  })

  it('checks every kind of effect', () => {
    const problems = problemsAfter(source => {
      source.events.push(
        bunkerEvent(
          'evt.bunker.10',
          {
            kind: 'resources',
            plastic: range(5, 1),
            plasma: range(0, 601),
          },
          {
            kind: 'fragment',
            lore: 'future' as never,
          },
          {
            kind: 'fragment',
            chain_start: 'golden_spoon' as never,
          },
          {
            kind: 'fragment',
            chain_start: 'varga_eye',
          },
        ),
        bunkerEvent(
          'evt.bunker.11',
          {
            kind: 'reveal_site',
            chain: 'mother_compass',
            step: 9,
            anchor: { distance: range(-1, 2) },
          },
          {
            kind: 'troop_loss',
            ratio: 0,
          },
          skirmish({
            guardians: [],
            on_win: [],
            on_loss: [
              {
                kind: 'troop_loss',
                ratio: 0.95,
              },
            ],
          }),
          skirmish({
            guardians: [ guardian(TroopCode.LEGIONNAIRE, 0) ],
            on_win: [],
            on_loss: [],
          }),
        ),
        bunkerEvent(
          'evt.bunker.12',
          recruits(TroopRole.COMBAT, 1, 2),
          recruits(TroopRole.SCOUT, 3, 1),
          revealArea(5),
          delay(0),
          relicDig('golden_spoon' as never),
          { kind: 'nothing' },
        ),
      )
      const trouvaille = eventOf(source, 'evt.trouvaille.01')
      trouvaille.choices[0].outcomes[0].effects.push(depleteSite())
    })
    expect(problems).toEqual(expect.arrayContaining([
      'evt.bunker.10.careful.done.plastic: invalid range [5, 1]',
      'evt.bunker.10.careful.done.plasma: maximum 601 above 600',
      'evt.bunker.10.careful.done: unknown lore arc future',
      'evt.bunker.10.careful.done: unknown chain golden_spoon',
      'evt.bunker.10.careful.done: unknown chain varga_eye',
      'evt.bunker.11.careful.done: unknown chain step mother_compass.9',
      'evt.bunker.11.careful.done: reveal_site only in chain step events or with chain_start',
      'evt.bunker.11.careful.done.anchor: invalid range [-1, 2]',
      'evt.bunker.11.careful.done: troop_loss ratio must be in ]0, 0.6]',
      'evt.bunker.11.careful.done: troop_loss ratio must be in ]0, 0.9]',
      'evt.bunker.11.careful.done: a skirmish needs guardians',
      'evt.bunker.11.careful.done: guardian counts are positive integers',
      'evt.bunker.12.careful.done: recruits role combat not allowed',
      'evt.bunker.12.careful.done.recruits: invalid range [3, 1]',
      'evt.bunker.12.careful.done: reveal_area radius in 1–4',
      'evt.bunker.12.careful.done: delay minutes are positive integers',
      'evt.bunker.12.careful.done: relic_dig only in dig events',
      'evt.bunker.12.careful.done: unknown relic golden_spoon',
      'evt.trouvaille.01.auto.flask: deplete_site only at public sites',
    ]))
  })

  it('accepts a reveal_site next to a chain_start in a public event', () => {
    const problems = problemsAfter(source => {
      source.events.push(bunkerEvent(
        'evt.bunker.13',
        {
          kind: 'fragment',
          chain_start: 'mother_compass',
        },
        {
          kind: 'reveal_site',
          chain: 'mother_compass',
          step: 2,
          anchor: { distance: range(3, 4) },
        },
      ))
    })
    expect(problems).toEqual([])
  })

  it('reports broken chains: gaps, unknown fragments, revealing steps, missing events and lengths', () => {
    const problems = problemsAfter(source => {
      const chain = chainOf(source)
      chain.steps[1].fragment_id = 'frag.mother_compass.404'
      delete chain.steps[2].anchor
      delete chain.steps[3].event
      chain.steps[4].event = {
        ...structuredClone(chain.steps[4].event!),
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Fouiller',
            outcomes: [ outcome('nothing', 1, 'Rien.') ],
          },
          leave('Partir'),
        ],
      }
      chain.steps.push({
        step: 9,
        fragment_id: 'frag.mother_compass.5',
      })
    })
    expect(problems).toEqual(expect.arrayContaining([
      'mother_compass: steps must be contiguous from 1',
      'mother_compass.2: unknown fragment frag.mother_compass.404',
      'mother_compass.3: a revealing step needs an anchor and a site name',
      'mother_compass.4: steps ≥ 2 need an event',
      'mother_compass.5: every non-leave choice must reach the step fragment',
    ]))
    expect(problemsAfter(source => {
      chainOf(source).steps.splice(3)
    })).toContain('mother_compass: 5–7 fragments per chain')
  })

  it('accepts a step fragment reached after a won skirmish', () => {
    const problems = problemsAfter(source => {
      const step = chainOf(source).steps[4]
      step.event!.choices[0].outcomes[0].effects = [
        skirmish({
          guardians: [ guardian(TroopCode.LEGIONNAIRE, 2) ],
          on_win: [ fragment('frag.mother_compass.5') ],
          on_loss: [],
        }),
      ]
    })
    expect(problems).toEqual([])
  })

  it('wants an excavation chain to end on a dig site with a dig event for its relic', () => {
    const problems = problemsAfter(source => {
      const chain = chainOf(source)
      chain.acquisition = 'excavate'
      chain.dig_event = {
        ...bunkerEvent('evt.mother_compass.06', relicDig('strain_heart')),
        site_type: 'dig' as never,
      }
    })
    expect(problems).toEqual(expect.arrayContaining([
      'mother_compass: the last revealing step of an excavation chain reveals a dig site',
      'mother_compass: the dig event needs relic_dig for the chain relic',
    ]))

    expect(problemsAfter(source => {
      chainOf(source).acquisition = 'excavate'
    })).toContain('mother_compass: the dig event needs relic_dig for the chain relic')
  })

  it('wants a public chain_start for every chain and every loose lore fragment reachable', () => {
    const problems = problemsAfter(source => {
      const laboratory = eventOf(source, 'evt.laboratory.01')
      laboratory.choices[0].outcomes[0].effects = [ { kind: 'nothing' } ]
      source.fragments.push({
        ...source.fragments[0],
        id: 'frag.last_years.1',
        arc: 'last_years',
        conditions: [
          {
            kind: 'fragments',
            arc: 'before',
            min: 99,
          },
        ] as never,
      })
    })
    expect(problems).toEqual(expect.arrayContaining([
      'mother_compass: no chain_start source in public events',
      'frag.last_years.1: not reachable by a lore outcome',
    ]))
  })

  it('reaches « avant » fragments through a « dernières années » source', () => {
    const problems = problemsAfter(source => {
      for (const event of source.events) {
        for (const choice of event.choices) {
          for (const entry of choice.outcomes) {
            entry.effects = entry.effects.map(effect => effect.kind === 'fragment' && 'lore' in effect
              ? {
                kind: 'fragment',
                lore: 'last_years',
              }
              : effect)
          }
        }
      }
    })
    expect(problems).toEqual([])
  })
})

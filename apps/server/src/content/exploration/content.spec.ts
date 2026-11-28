import {
  buildExplorationContent,
  EXPLORATION_CONTENT,
  EXPLORATION_CONTENT_SOURCE,
} from '#content/exploration/index'
import {
  eventEffects,
  validateExplorationContent,
} from '#content/exploration/validate'
import type {
  ChoiceDefinition,
  Effect,
  SiteEventDefinition,
} from '#content/exploration/schema'
import { SITE_TYPE_CODES } from '#core/site/constant/type'
import { TroopCode } from '#core/troop/constant/code'

const ALL_EVENTS = EXPLORATION_CONTENT_SOURCE.events
const SITE_EVENTS = ALL_EVENTS.filter(event => event.site_type !== 'trouvaille')
const TROUVAILLES = ALL_EVENTS.filter(event => event.site_type === 'trouvaille')

const eventTexts = (event: SiteEventDefinition): string[] => [
  event.title,
  event.text,
  ...event.choices.flatMap(choice => [
    choice.label,
    choice.hint ?? '',
    choice.requirement_text ?? '',
    ...choice.outcomes.map(outcome => outcome.text),
  ]),
]

/** Act II or III events carry a fragment count gate; every other text is Act I. */
const isActOne = (event: SiteEventDefinition) => !(event.conditions ?? []).some(condition => condition.kind === 'fragment_count')

describe('exploration content (slices 049 / 051)', () => {
  it('passes every structural validation rule', () => {
    expect(validateExplorationContent(EXPLORATION_CONTENT)).toEqual([])
  })

  it('ships the first release counts: 8 site types, 34 site events, 6 trouvailles, 16 loose fragments', () => {
    expect(EXPLORATION_CONTENT_SOURCE.site_types.map(type => type.code).sort()).toEqual([ ...SITE_TYPE_CODES ].sort())
    expect(SITE_EVENTS).toHaveLength(34)
    expect(TROUVAILLES).toHaveLength(6)
    expect(ALL_EVENTS.length).toBeGreaterThanOrEqual(40)
    expect(EXPLORATION_CONTENT_SOURCE.fragments.filter(fragment => fragment.arc === 'before')).toHaveLength(8)
    expect(EXPLORATION_CONTENT_SOURCE.fragments.filter(fragment => fragment.arc === 'last_years')).toHaveLength(8)
  })

  it('gives every public site type at least 3 events', () => {
    for (const code of SITE_TYPE_CODES) {
      expect(EXPLORATION_CONTENT.events_by_type.get(code)?.length ?? 0).toBeGreaterThanOrEqual(3)
    }
  })

  it('keeps « VARGA » and « Voile » out of Act I texts', () => {
    const act_one_texts = [
      ...ALL_EVENTS.filter(isActOne).flatMap(eventTexts),
      ...EXPLORATION_CONTENT_SOURCE.fragments
        .filter(fragment => fragment.arc === 'before' && !fragment.conditions?.length)
        .flatMap(fragment => [
          fragment.title,
          fragment.source,
          fragment.text,
        ]),
      ...EXPLORATION_CONTENT_SOURCE.site_types.flatMap(type => [
        type.name,
        type.description,
      ]),
    ]
    for (const text of act_one_texts) {
      expect(text).not.toMatch(/VARGA|Voile/)
    }
  })

  it('never gives a calendar year', () => {
    const texts = [
      ...ALL_EVENTS.flatMap(eventTexts),
      ...EXPLORATION_CONTENT_SOURCE.fragments.flatMap(fragment => [
        fragment.title,
        fragment.source,
        fragment.text,
      ]),
    ]
    for (const text of texts) {
      expect(text).not.toMatch(/\b\d{4}\b/)
    }
  })

  it('keeps the leave choice safe and bold losses within 25 % outside skirmishes', () => {
    for (const event of SITE_EVENTS) {
      const leave = event.choices.find(choice => choice.stance === 'leave')
      expect(leave?.outcomes.every(outcome => outcome.effects.every(effect => effect.kind === 'nothing'))).toBe(true)
      const bold = event.choices.find(choice => choice.stance === 'bold')
      for (const outcome of bold?.outcomes ?? []) {
        for (const effect of outcome.effects) {
          if (effect.kind === 'troop_loss') {
            expect(effect.ratio).toBeLessThanOrEqual(0.25)
          }
        }
      }
    }
  })

  it('makes the bold choice worth at least the careful one at tier 1 (expected value)', () => {
    // Rough exchange values: a fragment is worth a good haul, plasma and water are scarce, a won skirmish counts half.
    const VALUE = {
      plastic: 1,
      mushroom: 1,
      plasma: 5,
      water: 10,
      fragment: 700,
      recruit: 150,
      reveal_area: 250,
    }
    const effectValue = (effect: Effect): number => {
      switch (effect.kind) {
      case 'resources':
        return ([
          'plastic',
          'mushroom',
          'plasma',
          'water',
        ] as const).reduce((total, resource) => {
          const range = effect[resource]
          return total + (range ? ((range[0] + range[1]) / 2) * VALUE[resource] : 0)
        }, 0)
      case 'fragment':
        return VALUE.fragment
      case 'recruits':
        return ((effect.count[0] + effect.count[1]) / 2) * VALUE.recruit
      case 'reveal_area':
        return effect.radius * VALUE.reveal_area
      case 'skirmish':
        return effect.on_win.reduce((total, inner) => total + effectValue(inner), 0) / 2
      case 'delay':
        return -effect.minutes
      default:
        return 0
      }
    }
    const choiceValue = (choice: ChoiceDefinition): number => {
      const total_weight = choice.outcomes.reduce((total, outcome) => total + outcome.weight, 0)
      return choice.outcomes.reduce((total, outcome) => total + (outcome.weight / total_weight) * outcome.effects.reduce((sum, effect) => sum + effectValue(effect), 0), 0)
    }
    for (const event of SITE_EVENTS) {
      const bold = event.choices.find(choice => choice.stance === 'bold')
      const careful = event.choices.find(choice => choice.stance === 'careful')
      if (bold && careful) {
        expect({
          event: event.id,
          ok: choiceValue(bold) >= choiceValue(careful),
        }).toEqual({
          event: event.id,
          ok: true,
        })
      }
    }
  })

  it('reports broken fixtures', () => {
    const broken: SiteEventDefinition = {
      id: 'evt.bunker.99',
      site_type: 'bunker',
      title: 'Un titre « mal espacé »',
      text: 'Une scène.',
      weight: 0,
      choices: [
        {
          id: 'bold',
          stance: 'bold',
          label: 'Foncer',
          requires: [
            {
              kind: 'troops_role',
              role: 'combat' as never,
              min: 1,
            },
          ],
          outcomes: [
            {
              id: 'o',
              weight: 1,
              text: 'Un texte.',
              effects: [
                {
                  kind: 'troop_loss',
                  ratio: 0.8,
                },
                {
                  kind: 'skirmish',
                  guardians: [
                    {
                      code: TroopCode.EXPLORER,
                      count: 3,
                    },
                  ],
                  on_win: [
                    {
                      kind: 'fragment',
                      id: 'frag.before.404',
                    },
                  ],
                  on_loss: [],
                },
                {
                  kind: 'relic_dig',
                  relic: 'varga_eye',
                },
              ],
            },
          ],
        },
      ],
    }
    const problems = validateExplorationContent(buildExplorationContent({
      ...EXPLORATION_CONTENT_SOURCE,
      events: [
        ...EXPLORATION_CONTENT_SOURCE.events,
        broken,
      ],
    }))
    const text = problems.join('\n')
    expect(text).toContain('evt.bunker.99: weight must be a positive integer')
    expect(text).toContain('evt.bunker.99.title: « must be followed by a non-breaking space')
    expect(text).toContain('evt.bunker.99: a site event has 2–3 choices')
    expect(text).toContain('needs a careful or leave choice without requirement')
    expect(text).toContain('requirement_text')
    expect(text).toContain('troop_loss ratio must be in ]0, 0.6]')
    expect(text).toContain('guardian explorer must be a combat unit')
    expect(text).toContain('unknown fragment frag.before.404')
    expect(text).toContain('relic_dig only in dig events')
  })

  it('collects every effect of an event, skirmish branches included', () => {
    const event = EXPLORATION_CONTENT.events.get('evt.laboratory.03')
    expect(event && eventEffects(event).filter(effect => effect.kind === 'fragment')).toHaveLength(3)
  })
})

import { BuildingCode } from '#core/building/constant/code'
import {
  GUIDE_STEPS,
  GuideStepCode,
  guideStepIndex
} from '#core/objective/constant/guide'
import {
  ALWAYS_DOCK_ENTRIES,
  CONDITIONAL_DOCK_ENTRIES,
  DOCK_ENTRY_CODES,
  DOCK_GROUPS,
  DockEntryCode,
  GUIDE_STEP_DOCK_LINK
} from '#core/onboarding/constant'
import { OnboardingError } from '#core/onboarding/error'
import {
  CITY_WALL_ARCHITECTURE_LEVEL,
  dockSources,
  DockState,
  EMPTY_DOCK_STATE,
  guidePosition,
  isDockEntryRevealed,
  OnboardingService,
  revealedDockEntries
} from '#core/onboarding/service'
import { TechnologyCode } from '#core/technology/constant/code'

/** Guide rows of a player whose position is `code`: every earlier step claimed, `code` active. */
const guideAt = (code: GuideStepCode, status: 'active' | 'claimed' = 'active') => guidePosition([
  ...GUIDE_STEPS.slice(0, guideStepIndex(code)).map(step => ({
    code: step.code,
    status: 'claimed',
  })),
  {
    code,
    status,
  },
])

const state = (patch: Partial<DockState> = {}): DockState => ({
  ...EMPTY_DOCK_STATE,
  building_levels: {},
  technology_levels: {},
  guide: guideAt('guide_recycling'),
  ...patch,
})

const revealed = (entry: DockEntryCode, patch: Partial<DockState> = {}) => isDockEntryRevealed(entry, state(patch))

describe('dock reveal (slice 066)', () => {
  it('orders the 14 entries in three groups, every entry once', () => {
    expect(DOCK_GROUPS.map(group => group.label)).toEqual([
      'Ville',
      'Suivi',
      'Monde',
    ])
    expect(DOCK_GROUPS.flatMap(group => group.entries)).toEqual([ ...DOCK_ENTRY_CODES ])
    expect(CONDITIONAL_DOCK_ENTRIES).toHaveLength(DOCK_ENTRY_CODES.length - ALWAYS_DOCK_ENTRIES.length)
  })

  it('a new player sees Ville, Bâtiments and Objectifs only, plus Événements while a world event runs', () => {
    expect(revealedDockEntries(state())).toEqual([])
    expect(DOCK_ENTRY_CODES.filter(entry => revealed(entry))).toEqual([
      'city',
      'buildings',
      'objectives',
    ])
    expect(revealedDockEntries(state({ world_event_now: true }))).toEqual([ 'events' ])
    expect(revealedDockEntries(state({ world_event_ended: true }))).toEqual([ 'events' ])
  })

  it('Technologies with the research lab', () => {
    expect(revealed('technologies')).toBe(false)
    expect(revealed('technologies', { building_levels: { [BuildingCode.RESEARCH_LAB]: 1 } })).toBe(true)
  })

  it('Troupes with the cloning factory or an owned unit (without factory)', () => {
    expect(revealed('troops')).toBe(false)
    expect(revealed('troops', { building_levels: { [BuildingCode.CLONING_FACTORY]: 1 } })).toBe(true)
    expect(revealed('troops', { units_owned: 1 })).toBe(true)
  })

  it('Défense once the Enceinte is buildable, at guide_wall, with an Enceinte or with captured defenses', () => {
    expect(CITY_WALL_ARCHITECTURE_LEVEL).toBe(2)
    expect(revealed('defense')).toBe(false)
    expect(revealed('defense', { technology_levels: { [TechnologyCode.ARCHITECTURE]: 1 } })).toBe(false)
    expect(revealed('defense', { technology_levels: { [TechnologyCode.ARCHITECTURE]: 2 } })).toBe(true)
    expect(revealed('defense', { guide: guideAt('guide_wall') })).toBe(true)
    expect(revealed('defense', { building_levels: { [BuildingCode.CITY_WALL]: 1 } })).toBe(true)
    expect(revealed('defense', { defenses_owned: 3 })).toBe(true)
  })

  it('Déplacements with a unit or a movement in progress', () => {
    expect(revealed('movements')).toBe(false)
    expect(revealed('movements', { units_owned: 2 })).toBe(true)
    expect(revealed('movements', { movements_in_progress: 1 })).toBe(true)
  })

  it('Rapports et courrier with the first report or letter', () => {
    expect(revealed('reports')).toBe(false)
    expect(revealed('reports', { reports: 1 })).toBe(true)
    expect(revealed('reports', { letters_received: 1 })).toBe(true)
  })

  it('Journal with the first fragment or « Chroniques du monde » entry (slice 059)', () => {
    expect(revealed('journal')).toBe(false)
    expect(revealed('journal', { journal_fragments: 1 })).toBe(true)
    expect(revealed('journal', { journal_world_entries: 1 })).toBe(true)
  })

  it('Alliance after guide_outpost closed, as a member or with a pending invitation', () => {
    expect(revealed('alliance', { guide: guideAt('guide_outpost') })).toBe(false)
    expect(revealed('alliance', { guide: guideAt('guide_outpost_work') })).toBe(true)
    expect(revealed('alliance', {
      guide: guidePosition([
        {
          code: 'guide_outpost',
          status: 'skipped',
        } 
      ]) 
    })).toBe(true)
    expect(revealed('alliance', { in_alliance: true })).toBe(true)
    expect(revealed('alliance', { alliance_invitations: 1 })).toBe(true)
  })

  it('Guildes at guide_guild reached or as a member', () => {
    expect(revealed('guilds', { guide: guideAt('guide_command_center') })).toBe(false)
    expect(revealed('guilds', { guide: guideAt('guide_guild') })).toBe(true)
    expect(revealed('guilds', { in_guild: true })).toBe(true)
  })

  it('Classements after guide_explore closed or a first battle', () => {
    expect(revealed('ranking', { guide: guideAt('guide_explore') })).toBe(false)
    expect(revealed('ranking', { guide: guideAt('guide_explore', 'claimed') })).toBe(true)
    expect(revealed('ranking', { battles_fought: 1 })).toBe(true)
  })

  it('Bourse with the trading post or an exchange order', () => {
    expect(revealed('exchange')).toBe(false)
    expect(revealed('exchange', { building_levels: { [BuildingCode.TRADING_POST]: 1 } })).toBe(true)
    expect(revealed('exchange', { exchange_orders: 1 })).toBe(true)
  })

  it('a finished line reaches and closes every step', () => {
    const finished = guidePosition(GUIDE_STEPS.map(step => ({
      code: step.code,
      status: 'claimed',
    })))
    expect(finished.position).toBe(GUIDE_STEPS.length)
    expect(revealedDockEntries(state({ guide: finished }))).toEqual([
      'technologies',
      'troops',
      'defense',
      'alliance',
      'guilds',
      'ranking',
      'exchange',
    ])
  })

  it('the Guide position is the first step not closed, whatever later rows exist', () => {
    expect(guidePosition([]).position).toBe(0)
    expect(guidePosition([
      {
        code: 'guide_recycling',
        status: 'completed',
      },
      {
        code: 'guide_farm',
        status: 'claimed',
      },
    ]).position).toBe(0)
  })

  describe('latest reveal', () => {
    const linked = (Object.entries(GUIDE_STEP_DOCK_LINK) as [GuideStepCode, DockEntryCode][])

    it('covers the Guide steps that link to a dock entry', () => {
      expect(linked.length).toBeGreaterThan(10)
      expect(GUIDE_STEP_DOCK_LINK.guide_wall).toBe('defense')
    })

    it.each(linked)('%s: its entry « %s » is revealed when the step becomes active, earlier steps claimed or skipped', (code, entry) => {
      expect(revealed(entry, { guide: guideAt(code) })).toBe(true)
      const skipped = guidePosition([
        ...GUIDE_STEPS.slice(0, guideStepIndex(code)).map(step => ({
          code: step.code,
          status: 'skipped',
        })),
        {
          code,
          status: 'active',
        },
      ])
      expect(revealed(entry, { guide: skipped })).toBe(true)
    })

    it('follows the natural order: the lab reveals Technologies before guide_architecture, Architecture 2 Défense before guide_wall', () => {
      const lab = state({
        guide: guideAt('guide_lab', 'claimed'),
        building_levels: { [BuildingCode.RESEARCH_LAB]: 1 },
      })
      expect(isDockEntryRevealed('technologies', lab)).toBe(true)
      expect(isDockEntryRevealed('defense', lab)).toBe(false)
      const architecture = state({
        guide: guideAt('guide_architecture_2', 'claimed'),
        technology_levels: { [TechnologyCode.ARCHITECTURE]: 2 },
      })
      expect(isDockEntryRevealed('defense', architecture)).toBe(true)
    })
  })

  it('reads only the sources the remaining entries need', () => {
    expect([ ...dockSources([ 'events' ]) ]).toEqual([ 'counts' ])
    expect([ ...dockSources([ 'technologies' ]) ].sort()).toEqual([
      'buildings',
      'guide',
    ])
    expect([
      ...dockSources([
        'city',
        'objectives' 
      ]) 
    ]).toEqual([])
    expect(dockSources([ 'ranking' ]).has('battles')).toBe(true)
  })
})

describe('OnboardingService (slice 066)', () => {
  it('validates dock entry codes', () => {
    expect(OnboardingService.assertEntry('journal')).toBe('journal')
    expect(() => OnboardingService.assertEntry('profile')).toThrow(OnboardingError.ENTRY_INVALID)
    expect(() => OnboardingService.assertEntry(3)).toThrow(OnboardingError.ENTRY_INVALID)
  })

  it('validates the tutorial outcome and step', () => {
    expect(OnboardingService.assertTutorialClose({
      outcome: 'skipped',
      step: 3,
    })).toEqual({
      outcome: 'skipped',
      step: 3,
    })
    expect(OnboardingService.assertTutorialClose({
      outcome: 'completed',
      step: 0,
    }).step).toBe(0)
    expect(() => OnboardingService.assertTutorialClose({
      outcome: 'preexisting',
      step: 1,
    })).toThrow(OnboardingError.TUTORIAL_OUTCOME_INVALID)
    expect(() => OnboardingService.assertTutorialClose({
      outcome: 'skipped',
      step: 7,
    })).toThrow(OnboardingError.TUTORIAL_STEP_INVALID)
    expect(() => OnboardingService.assertTutorialClose({
      outcome: 'skipped',
      step: 1.5,
    })).toThrow(OnboardingError.TUTORIAL_STEP_INVALID)
    expect(() => OnboardingService.assertTutorialClose({
      outcome: 'skipped',
      step: '2',
    })).toThrow(OnboardingError.TUTORIAL_STEP_INVALID)
  })
})

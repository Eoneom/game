import { BuildingCode } from '#core/building/constant/code'
import { BuildingRequirement } from '#core/requirement/constant/building'
import { TechnologyCode } from '#core/technology/constant/code'
import {
  GUIDE_STEPS,
  GuideStepCode,
  guideStepIndex
} from '#core/objective/constant/guide'
import {
  CONDITIONAL_DOCK_ENTRIES,
  DockEntryCode,
  GUIDE_STEP_DOCK_LINK,
  isDockEntryCode,
  TUTORIAL_OUTCOMES,
  TUTORIAL_STEP_COUNT,
  TutorialOutcome
} from '#core/onboarding/constant'
import { OnboardingError } from '#core/onboarding/error'

/** Guide position (slice 052): the first step not closed (the line length once finished), and the closed steps. */
export type GuidePosition = {
  position: number
  closed: ReadonlySet<string>
}

/** What the dock conditions read (slice 066 §2.1); a source not loaded keeps its zero value. */
export type DockState = {
  /** Highest level of each building over the player's cities. */
  building_levels: Partial<Record<BuildingCode, number>>
  technology_levels: Partial<Record<TechnologyCode, number>>
  /** Units owned, every role, stationed, moving or reinforcing. */
  units_owned: number
  /** Defenses owned (captured cities bring theirs). */
  defenses_owned: number
  movements_in_progress: number
  /** A world event is announced or active now. */
  world_event_now: boolean
  /** A world event finished after the player signed up. */
  world_event_ended: boolean
  reports: number
  letters_received: number
  journal_fragments: number
  journal_world_entries: number
  in_alliance: boolean
  alliance_invitations: number
  in_guild: boolean
  battles_fought: number
  exchange_orders: number
  guide: GuidePosition
}

/** The state reads a condition needs, so an evaluation loads only those of the entries not yet revealed. */
export type DockSource = 'buildings' | 'technologies' | 'troops' | 'counts' | 'world_entries' | 'guide' | 'alliance' | 'guild' | 'battles'

export const EMPTY_DOCK_STATE: DockState = {
  building_levels: {},
  technology_levels: {},
  units_owned: 0,
  defenses_owned: 0,
  movements_in_progress: 0,
  world_event_now: false,
  world_event_ended: false,
  reports: 0,
  letters_received: 0,
  journal_fragments: 0,
  journal_world_entries: 0,
  in_alliance: false,
  alliance_invitations: 0,
  in_guild: false,
  battles_fought: 0,
  exchange_orders: 0,
  guide: {
    position: 0,
    closed: new Set(),
  },
}

/** Architecture level that makes the Enceinte buildable (`BuildingRequirement`), which reveals Défense. */
export const CITY_WALL_ARCHITECTURE_LEVEL = BuildingRequirement[BuildingCode.CITY_WALL].technologies
  .find(requirement => requirement.code === TechnologyCode.ARCHITECTURE)?.level ?? 2

const building = (state: DockState, code: BuildingCode): number => state.building_levels[code] ?? 0

const technology = (state: DockState, code: TechnologyCode): number => state.technology_levels[code] ?? 0

/** Guide step `code` reached: the position is that step or later (or the line is finished). */
const guideReached = (guide: GuidePosition, code: GuideStepCode): boolean => guide.position >= guideStepIndex(code)

/** Guide step `code` claimed or skipped. */
const guideClosed = (guide: GuidePosition, code: GuideStepCode): boolean => guide.closed.has(code)

/** Position of a player's Guide rows (codes and statuses). */
export function guidePosition(rows: { code: string, status: string }[]): GuidePosition {
  const closed = new Set(rows.filter(row => row.status === 'claimed' || row.status === 'skipped').map(row => row.code))
  const position = GUIDE_STEPS.findIndex(step => !closed.has(step.code))
  return {
    position: position === -1 ? GUIDE_STEPS.length : position,
    closed,
  }
}

type DockCondition = {
  sources: DockSource[]
  holds: (state: DockState) => boolean
}

/** Conditions of §2.1, any of their triggers; linked Guide steps are added below. */
const DOCK_CONDITIONS: Record<Exclude<DockEntryCode, 'city' | 'buildings' | 'objectives'>, DockCondition> = {
  technologies: {
    sources: [ 'buildings' ],
    holds: state => building(state, BuildingCode.RESEARCH_LAB) >= 1,
  },
  troops: {
    sources: [
      'buildings',
      'troops',
    ],
    holds: state => building(state, BuildingCode.CLONING_FACTORY) >= 1 || state.units_owned > 0,
  },
  defense: {
    sources: [
      'technologies',
      'buildings',
      'guide',
      'counts',
    ],
    holds: state => technology(state, TechnologyCode.ARCHITECTURE) >= CITY_WALL_ARCHITECTURE_LEVEL
      || guideReached(state.guide, 'guide_wall')
      || building(state, BuildingCode.CITY_WALL) >= 1
      || state.defenses_owned > 0,
  },
  movements: {
    sources: [
      'troops',
      'counts',
    ],
    holds: state => state.units_owned > 0 || state.movements_in_progress > 0,
  },
  events: {
    sources: [ 'counts' ],
    holds: state => state.world_event_now || state.world_event_ended,
  },
  reports: {
    sources: [ 'counts' ],
    holds: state => state.reports > 0 || state.letters_received > 0,
  },
  journal: {
    sources: [
      'counts',
      'world_entries',
    ],
    holds: state => state.journal_fragments > 0 || state.journal_world_entries > 0,
  },
  alliance: {
    sources: [
      'guide',
      'alliance',
      'counts',
    ],
    holds: state => guideClosed(state.guide, 'guide_outpost') || state.in_alliance || state.alliance_invitations > 0,
  },
  guilds: {
    sources: [
      'guide',
      'guild',
    ],
    holds: state => guideReached(state.guide, 'guide_guild') || state.in_guild,
  },
  ranking: {
    sources: [
      'guide',
      'battles',
    ],
    holds: state => guideClosed(state.guide, 'guide_explore') || state.battles_fought > 0,
  },
  exchange: {
    sources: [
      'buildings',
      'counts',
    ],
    holds: state => building(state, BuildingCode.TRADING_POST) >= 1 || state.exchange_orders > 0,
  },
}

/** Guide steps whose « Y aller » opens `entry`. */
const linkingSteps = (entry: DockEntryCode): GuideStepCode[] => (Object.entries(GUIDE_STEP_DOCK_LINK) as [GuideStepCode, DockEntryCode][])
  .filter(([
    , target
  ]) => target === entry)
  .map(([ code ]) => code)

const isAlwaysEntry = (entry: DockEntryCode): entry is 'city' | 'buildings' | 'objectives' => !(entry in DOCK_CONDITIONS)

/**
 * Whether `entry` is revealed by `state` (slice 066 §2.1): always-entries always, the others when one trigger holds
 * or when a Guide step linking to them is reached (latest reveal, even when an earlier step was skipped).
 */
export function isDockEntryRevealed(entry: DockEntryCode, state: DockState): boolean {
  if (isAlwaysEntry(entry)) {
    return true
  }
  return DOCK_CONDITIONS[entry].holds(state) || linkingSteps(entry).some(code => guideReached(state.guide, code))
}

/** The state reads needed to evaluate `entries`. */
export function dockSources(entries: readonly DockEntryCode[]): Set<DockSource> {
  const sources = new Set<DockSource>()
  for (const entry of entries) {
    if (isAlwaysEntry(entry)) {
      continue
    }
    DOCK_CONDITIONS[entry].sources.forEach(source => sources.add(source))
    if (linkingSteps(entry).length > 0) {
      sources.add('guide')
    }
  }
  return sources
}

/** The conditional entries `state` reveals. */
export function revealedDockEntries(state: DockState, entries: readonly DockEntryCode[] = CONDITIONAL_DOCK_ENTRIES): DockEntryCode[] {
  return entries.filter(entry => isDockEntryRevealed(entry, state))
}

export class OnboardingService {
  static assertEntry(entry: unknown): DockEntryCode {
    if (!isDockEntryCode(entry)) {
      throw new Error(OnboardingError.ENTRY_INVALID)
    }
    return entry
  }

  /** `POST /player/onboarding/tutorial` input: an outcome and the step shown when it ended (0 = none could be shown). */
  static assertTutorialClose({
    outcome,
    step,
  }: { outcome: unknown, step: unknown }): { outcome: TutorialOutcome, step: number } {
    if (typeof outcome !== 'string' || !(TUTORIAL_OUTCOMES as readonly string[]).includes(outcome)) {
      throw new Error(OnboardingError.TUTORIAL_OUTCOME_INVALID)
    }
    if (typeof step !== 'number' || !Number.isInteger(step) || step < 0 || step > TUTORIAL_STEP_COUNT) {
      throw new Error(OnboardingError.TUTORIAL_STEP_INVALID)
    }
    return {
      outcome: outcome as TutorialOutcome,
      step,
    }
  }
}

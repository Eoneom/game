import type { CounterCode } from '../counter'

/** Relative imports only: re-exported by the API client for the web and the profiles of slice 054. */

export type AchievementTier = 'bronze' | 'silver' | 'gold'

export const ACHIEVEMENT_TIERS: AchievementTier[] = [
  'bronze',
  'silver',
  'gold',
]

export const ACHIEVEMENT_CODES = [
  'builder',
  'scholar',
  'recruiter',
  'fortifier',
  'pathfinder',
  'site_seeker',
  'archivist',
  'storyteller',
  'relic_bearer',
  'founder',
  'pioneer',
  'convoy',
  'trader',
  'water_baron',
  'conqueror',
  'bulwark',
  'scourge',
  'city_taker',
  'shadow',
  'brother_in_arms',
  'ash_watcher',
  'salvager',
  'assiduous',
  'guide_complete',
  // Slice 056: « Homme de métier », guild jobs delivered.
  'craftsman',
  // Slice 064: « Cartographe », cells mapped.
  'cartographer',
  // Slice 065: « Seigneur des terres », the largest territory held.
  'landholder',
  // Slice 068: « Embusqué », field encounters won as the post side.
  'ambusher',
  // Slice 070: « Libérateur », revolts and liberation attacks won as owner or helper.
  'liberator',
  // Slice 076: « Perce-nuages », Ensemencements launched.
  'rainmaker',
] as const

export type AchievementCode = typeof ACHIEVEMENT_CODES[number]

/** What an achievement measures: a counter (stored or battle record), or the finished Guide (value 1). */
type AchievementMeasure =
  | { kind: 'counter', counter: CounterCode }
  | { kind: 'guide' }

type AchievementDefinition = {
  measure: AchievementMeasure
  thresholds: Partial<Record<AchievementTier, number>>
  /** Private achievements (relics, Journal) are shown to their owner only, never on public profiles. */
  visibility: 'public' | 'private'
}

const tiers = (bronze: number, silver: number, gold: number): Partial<Record<AchievementTier, number>> => ({
  bronze,
  silver,
  gold,
})

const counter = (code: CounterCode): AchievementMeasure => ({
  kind: 'counter',
  counter: code,
})

/** The 25 achievements (slices 052 / 056); French names (= gold titles) live in the web translations. */
export const ACHIEVEMENTS: Record<AchievementCode, AchievementDefinition> = {
  builder: {
    measure: counter('buildings_finished'),
    thresholds: tiers(50, 500, 2500),
    visibility: 'public',
  },
  scholar: {
    measure: counter('research_finished'),
    thresholds: tiers(10, 75, 250),
    visibility: 'public',
  },
  recruiter: {
    measure: counter('troops_recruited'),
    thresholds: tiers(100, 2000, 20000),
    visibility: 'public',
  },
  fortifier: {
    measure: counter('defenses_built'),
    thresholds: tiers(25, 500, 5000),
    visibility: 'public',
  },
  pathfinder: {
    measure: counter('explorations_finished'),
    thresholds: tiers(10, 100, 500),
    visibility: 'public',
  },
  cartographer: {
    measure: counter('cells_mapped'),
    thresholds: tiers(1000, 5000, 20000),
    visibility: 'public',
  },
  site_seeker: {
    measure: counter('sites_explored'),
    thresholds: tiers(5, 50, 250),
    visibility: 'public',
  },
  archivist: {
    measure: counter('fragments_found'),
    thresholds: tiers(5, 20, 50),
    visibility: 'private',
  },
  storyteller: {
    measure: counter('story_chains_completed'),
    thresholds: tiers(1, 3, 6),
    visibility: 'private',
  },
  relic_bearer: {
    measure: counter('relics_obtained'),
    thresholds: tiers(1, 3, 6),
    visibility: 'private',
  },
  founder: {
    measure: counter('cities_founded'),
    thresholds: tiers(1, 3, 7),
    visibility: 'public',
  },
  pioneer: {
    measure: counter('outposts_founded'),
    thresholds: tiers(5, 25, 100),
    visibility: 'public',
  },
  convoy: {
    measure: counter('resources_transported'),
    thresholds: tiers(100_000, 2_000_000, 20_000_000),
    visibility: 'public',
  },
  trader: {
    measure: counter('trades_filled'),
    thresholds: tiers(10, 100, 1000),
    visibility: 'public',
  },
  water_baron: {
    measure: counter('water_earned'),
    thresholds: tiers(10_000, 200_000, 2_000_000),
    visibility: 'public',
  },
  conqueror: {
    measure: counter('attacks_won'),
    thresholds: tiers(10, 100, 1000),
    visibility: 'public',
  },
  bulwark: {
    measure: counter('defenses_held'),
    thresholds: tiers(5, 50, 500),
    visibility: 'public',
  },
  scourge: {
    measure: counter('units_destroyed'),
    thresholds: tiers(1000, 25_000, 250_000),
    visibility: 'public',
  },
  // Slice 070: « Occupant » (the code stays for the achievements already earned).
  city_taker: {
    measure: counter('occupations'),
    thresholds: tiers(1, 5, 20),
    visibility: 'public',
  },
  shadow: {
    measure: counter('spy_missions'),
    thresholds: tiers(10, 100, 500),
    visibility: 'public',
  },
  brother_in_arms: {
    measure: counter('reinforcements_arrived'),
    thresholds: tiers(5, 50, 250),
    visibility: 'public',
  },
  ash_watcher: {
    measure: counter('horde_waves_repelled'),
    thresholds: tiers(5, 30, 100),
    visibility: 'public',
  },
  salvager: {
    measure: counter('wreckage_collected'),
    thresholds: tiers(10_000, 250_000, 2_500_000),
    visibility: 'public',
  },
  assiduous: {
    measure: counter('daily_tasks_claimed'),
    thresholds: tiers(30, 150, 500),
    visibility: 'public',
  },
  guide_complete: {
    measure: { kind: 'guide' },
    thresholds: { gold: 1 },
    visibility: 'public',
  },
  craftsman: {
    measure: counter('guild_jobs_delivered'),
    thresholds: tiers(1, 10, 50),
    visibility: 'public',
  },
  landholder: {
    measure: counter('territory_peak'),
    thresholds: tiers(50, 150, 300),
    visibility: 'public',
  },
  ambusher: {
    measure: counter('field_encounters_won'),
    thresholds: tiers(5, 25, 100),
    visibility: 'public',
  },
  liberator: {
    measure: counter('liberations'),
    thresholds: tiers(1, 5, 20),
    visibility: 'public',
  },
  rainmaker: {
    measure: counter('clearings_launched'),
    thresholds: tiers(1, 10, 50),
    visibility: 'public',
  },
}

export const isAchievementCode = (code: unknown): code is AchievementCode => typeof code === 'string' && (ACHIEVEMENT_CODES as readonly string[]).includes(code)

export const isAchievementTier = (tier: unknown): tier is AchievementTier => typeof tier === 'string' && (ACHIEVEMENT_TIERS as string[]).includes(tier)

/** Tiers reached by `value`, lowest first. */
export function reachedTiers(code: AchievementCode, value: number): AchievementTier[] {
  const thresholds = ACHIEVEMENTS[code].thresholds
  return ACHIEVEMENT_TIERS.filter(tier => thresholds[tier] !== undefined && value >= (thresholds[tier] as number))
}

/** Next tier above the highest earned one, `null` when the top tier is earned. */
export function nextTier(code: AchievementCode, earned: AchievementTier[]): { tier: AchievementTier, threshold: number } | null {
  const thresholds = ACHIEVEMENTS[code].thresholds
  const highest = Math.max(-1, ...earned.map(tier => ACHIEVEMENT_TIERS.indexOf(tier)))
  const tier = ACHIEVEMENT_TIERS.find((candidate, index) => index > highest && thresholds[candidate] !== undefined)
  return tier ? {
    tier,
    threshold: thresholds[tier] as number,
  } : null
}

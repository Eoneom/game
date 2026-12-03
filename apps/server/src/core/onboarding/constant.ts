/**
 * First steps (slice 066): dock entries, their groups and reveal, the tutorial states.
 * Relative imports only: re-exported by the API client.
 */
import type { GuideStepCode } from '../objective/constant/guide'

/** Every dock entry, in dock order (groups « Ville », « Suivi », « Monde »). */
export const DOCK_ENTRY_CODES = [
  'city',
  'buildings',
  'technologies',
  'troops',
  'defense',
  'movements',
  'objectives',
  'events',
  'reports',
  'journal',
  'alliance',
  'guilds',
  'ranking',
  'exchange',
] as const

export type DockEntryCode = typeof DOCK_ENTRY_CODES[number]

export type DockGroupCode = 'city' | 'follow' | 'world'

/** The three dock groups, separated by a rule; their screen reader labels. */
export const DOCK_GROUPS: readonly { code: DockGroupCode, label: string, entries: readonly DockEntryCode[] }[] = [
  {
    code: 'city',
    label: 'Ville',
    entries: [
      'city',
      'buildings',
      'technologies',
      'troops',
      'defense',
      'movements',
    ],
  },
  {
    code: 'follow',
    label: 'Suivi',
    entries: [
      'objectives',
      'events',
      'reports',
      'journal',
    ],
  },
  {
    code: 'world',
    label: 'Monde',
    entries: [
      'alliance',
      'guilds',
      'ranking',
      'exchange',
    ],
  },
]

/** Entries always shown: no stored row, `revealed_at` = player creation, always seen. */
export const ALWAYS_DOCK_ENTRIES: readonly DockEntryCode[] = [
  'city',
  'buildings',
  'objectives',
]

/** Entries revealed by their condition (one `player_dock_entry` row once revealed, never removed). */
export const CONDITIONAL_DOCK_ENTRIES: readonly DockEntryCode[] = DOCK_ENTRY_CODES.filter(entry => !ALWAYS_DOCK_ENTRIES.includes(entry))

export const isDockEntryCode = (value: unknown): value is DockEntryCode => typeof value === 'string' && (DOCK_ENTRY_CODES as readonly string[]).includes(value)

/**
 * The dock entry each Guide step's « Y aller » opens (the web copy of slice 052), `map` links having none. An entry is
 * revealed at the latest when one of its linking steps is reached, so the Guide never points at a missing icon.
 */
export const GUIDE_STEP_DOCK_LINK: Partial<Record<GuideStepCode, DockEntryCode>> = {
  guide_recycling: 'buildings',
  guide_farm: 'buildings',
  guide_energy: 'buildings',
  guide_storage: 'buildings',
  guide_lab: 'buildings',
  guide_architecture: 'technologies',
  guide_architecture_2: 'technologies',
  guide_cloning: 'buildings',
  guide_scouts: 'troops',
  guide_outpost_work: 'troops',
  guide_carriers: 'troops',
  guide_command_center: 'buildings',
  guide_guild: 'guilds',
  guide_wall: 'defense',
  guide_water: 'buildings',
  guide_trading_post: 'buildings',
  guide_trade: 'exchange',
  guide_alliance: 'alliance',
  guide_garrison: 'troops',
}

/** Bump to re-run the deployment backfill of revealed entries at the next boot. */
export const DOCK_BACKFILL_VERSION = 1

/** Players per batch of the boot backfill (one transaction per player). */
export const DOCK_BACKFILL_BATCH_SIZE = 100

/** `player_counter` row of the backfill version (technical, never shown). */
export const META_DOCK_BACKFILL_VERSION_COUNTER = 'meta:dock_backfill_version'

export const TUTORIAL_STATES = [
  'pending',
  'completed',
  'skipped',
  'preexisting',
] as const

export type TutorialState = typeof TUTORIAL_STATES[number]

export const TUTORIAL_OUTCOMES = [
  'completed',
  'skipped',
] as const

export type TutorialOutcome = typeof TUTORIAL_OUTCOMES[number]

/** Bubbles of « Premiers pas »; a closed step is 0 (nothing shown) to this. */
export const TUTORIAL_STEP_COUNT = 6

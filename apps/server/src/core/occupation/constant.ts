/**
 * Occupation, militia and revolt (slice 070). Relative imports only: re-exported by the API client and read by the web.
 */

/** Building points (034) per militia unit of a city. */
export const MILITIA_POINTS_PER_UNIT = 50
/** Smallest militia of a city. */
export const MILITIA_MIN = 10
/** Militia of a permanent outpost (flat). */
export const MILITIA_OUTPOST = 10
/** One militia unit: a basic combat unit. */
export const MILITIA_ATTACK = 10
export const MILITIA_LIFE = 14
/** Lost militia comes back linearly to full in this game time (scaled). */
export const MILITIA_RECOVERY_MS = 6 * 60 * 60 * 1000

/** « Piller » (raid) or « Occuper », chosen when attacking a city or a permanent outpost. */
export type AttackMode = 'raid' | 'occupy'

export const ATTACK_MODES: readonly AttackMode[] = [
  'raid',
  'occupy',
]

export const isAttackMode = (value: unknown): value is AttackMode => value === 'raid' || value === 'occupy'

/** Default attack mode, also used for attacks sent before slice 070 (they carry no mode). */
export const DEFAULT_ATTACK_MODE: AttackMode = 'raid'

/** « Légère », « Normale », « Lourde ». */
export type OccupationPolicy = 'light' | 'normal' | 'heavy'

export const OCCUPATION_POLICIES: readonly OccupationPolicy[] = [
  'light',
  'normal',
  'heavy',
]

export const isOccupationPolicy = (value: unknown): value is OccupationPolicy => value === 'light' || value === 'normal' || value === 'heavy'

/** Share of the production taken as tribute, and the resistance base growth per hour. */
export const OCCUPATION_POLICY_RULES: Record<OccupationPolicy, { share: number, resistance_per_hour: number }> = {
  light: {
    share: 0.15,
    resistance_per_hour: 1,
  },
  normal: {
    share: 0.25,
    resistance_per_hour: 2,
  },
  heavy: {
    share: 0.4,
    resistance_per_hour: 4,
  },
}

export const DEFAULT_OCCUPATION_POLICY: OccupationPolicy = 'normal'

/** Resistance of a new occupation (0–100). */
export const RESISTANCE_START = 10
export const RESISTANCE_MAX = 100
/** Extra growth per hour of a garrison below the requirement: `× max(0, 1 − coverage)`. */
export const RESISTANCE_SHORTFALL_PER_HOUR = 10
/** Calm per hour of a garrison above the requirement: `× min(1, max(0, coverage − 1))`. */
export const RESISTANCE_CALM_PER_HOUR = 1.5

/** Sabotage per hour: `max(SABOTAGE_MIN_RATE, resistance / 100 × SABOTAGE_MAX_RATE)` of the garrison's combat units. */
export const SABOTAGE_MIN_RATE = 0.005
export const SABOTAGE_MAX_RATE = 0.04
/** The sabotage report sums the losses of this period (not scaled: a reading rhythm). */
export const SABOTAGE_REPORT_INTERVAL_MS = 6 * 60 * 60 * 1000

/** Occupation job period, game time (scaled). */
export const OCCUPATION_TICK_MS = 10 * 60 * 1000

/** Between two revolts of the owner (not scaled). */
export const REVOLT_COOLDOWN_MS = 12 * 60 * 60 * 1000
/** Resistance change after a revolt draw and after a revolt the garrison won. */
export const REVOLT_DRAW_RESISTANCE = -20
export const REVOLT_LOSS_RESISTANCE = -40

/** The tribute stock holds at most this many hours of tribute at the current production and policy. */
export const TRIBUTE_CAP_HOURS = 24

/** « Répit » after a liberation: no occupation (not scaled). */
export const OCCUPATION_IMMUNITY_MS = 24 * 60 * 60 * 1000

/** Resource cost of the owner's combat units recruited in an occupied city. */
export const OCCUPIED_RECRUIT_COST_MULTIPLIER = 2

/** Radio thresholds (§9). */
export const RESISTANCE_ALERT_LEVEL = 75

/** Why an occupation ended (§6). */
export type OccupationEndReason = 'revolt' | 'liberated' | 'abandoned' | 'withdrawn' | 'garrison_destroyed' | 'replaced'

/** Why an « Occuper » attack is refused or resolves as a raid. */
export type OccupationRefusal = 'immune'

export type OccupationLocationKind = 'city' | 'outpost'

/** Tribute held by a garrison (energy is never taxed). */
export interface TributeStock {
  plastic: number
  mushroom: number
  plasma: number
  water: number
}

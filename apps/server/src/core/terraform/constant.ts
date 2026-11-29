/** Relative imports only: shared with the API client (slice 060). */

/** Hard cap of an effective coefficient, whatever the sources of its bonus (§1). */
export const TERRAFORM_COEFFICIENT_CAP = 3.5

/** Every project and outpost work takes 24 h of game time (divided by `GAME_TIME_SCALE`). */
export const TERRAFORM_DURATION_MS = 24 * 3_600_000

/** Station levels above this one shorten every project by `TERRAFORM_STATION_SPEEDUP_PER_LEVEL` (§2). */
export const TERRAFORM_STATION_SPEEDUP_FROM_LEVEL = 8
export const TERRAFORM_STATION_SPEEDUP_PER_LEVEL = 0.05

/** Station de terraformation maximum level (§2). */
export const TERRAFORMING_STATION_MAX_LEVEL = 10

/** Share of a city project's cost given back on cancel (assumption 8); outpost materials are lost. */
export const TERRAFORM_CANCEL_REFUND = 0.8

/** A Bâtisseurs engineer sent with the convoy halves the work time on site (assumption 6). */
export const TERRAFORM_ENGINEER_TIME_MULTIPLIER = 0.5

/** The four resources whose coefficient can be raised; plasma stays 1 on every cell. */
export const TERRAFORM_RESOURCES = [
  'plastic',
  'mushroom',
  'water',
  'solar',
] as const

export const TERRAFORM_TIERS = [
  'small',
  'standard',
  'large',
] as const

/** City project tracks, one per resource (§2). */
export const TERRAFORM_TRACKS = [
  'soil',
  'aquifer',
  'deep_salvage',
  'mirrors',
] as const

/** Outpost improvement types: only what outposts gather (§3). */
export const OUTPOST_TERRAFORM_TYPES = [
  'mycelium_beds',
  'deep_drill',
] as const

/** Gain per run (in coefficient points), cost per run and station level of each tier (§2, §3). */
export const TERRAFORM_TIER_RULES: Record<typeof TERRAFORM_TIERS[number], {
  gain: number
  plastic: number
  mushroom: number
  plasma: number
  station_level: number
}> = {
  small: {
    gain: 0.05,
    plastic: 30_000,
    mushroom: 30_000,
    plasma: 15_000,
    station_level: 1,
  },
  standard: {
    gain: 0.1,
    plastic: 120_000,
    mushroom: 120_000,
    plasma: 60_000,
    station_level: 4,
  },
  large: {
    gain: 0.2,
    plastic: 480_000,
    mushroom: 480_000,
    plasma: 240_000,
    station_level: 8,
  },
}

/** Resource raised by each city track. */
export const TERRAFORM_TRACK_RESOURCE: Record<typeof TERRAFORM_TRACKS[number], typeof TERRAFORM_RESOURCES[number]> = {
  soil: 'mushroom',
  aquifer: 'water',
  deep_salvage: 'plastic',
  mirrors: 'solar',
}

/** Resource raised by each outpost improvement type. */
export const OUTPOST_TERRAFORM_TYPE_RESOURCE: Record<typeof OUTPOST_TERRAFORM_TYPES[number], 'plastic' | 'mushroom'> = {
  mycelium_beds: 'mushroom',
  deep_drill: 'plastic',
}

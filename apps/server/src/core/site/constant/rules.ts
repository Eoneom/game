/** Spawn, lifetime and tier rules of public sites (slice 049). Durations in ms before `GAME_TIME_SCALE`. */
/** One public site per this many land cells (slice 055 §9: 80 sites on 10 000 cells → about 900 on the continent). */
const SITE_LAND_CELLS_PER_SITE = 125
/** No city within this Chebyshev distance of a public site. */
export const SITE_MIN_CITY_DISTANCE = 2
/** Minimum Manhattan distance between two public sites. */
export const SITE_MIN_SPACING = 4
export const SITE_LIFETIME_MS = 5 * 24 * 60 * 60 * 1000
/** Depleted or expired public sites are deleted once this old (the event history keeps a snapshot). */
export const SITE_CLEANUP_AGE_MS = 24 * 60 * 60 * 1000
/** New public sites per maintenance run while below the target (gradual refill), at least. */
export const SITE_SPAWN_PER_RUN = 5

/** Active public sites the world aims at, from its land cells (slice 055 §9). */
export const siteTargetCount = (land_cells: number): number => Math.max(1, Math.round(land_cells / SITE_LAND_CELLS_PER_SITE))

/** Sites spawned per maintenance run: 5 for 80 sites, scaled with the target (a sixteenth of it). */
export const siteSpawnPerRun = (target: number): number => Math.max(SITE_SPAWN_PER_RUN, Math.ceil(target / 16))
/** Job `world.sites.maintain` period (real time). */
export const SITE_MAINTAIN_INTERVAL_MS = 30 * 60 * 1000

export type SiteTier = 1 | 2 | 3

export const SITE_TIER_REWARD_MULTIPLIER: Record<SiteTier, number> = {
  1: 1,
  2: 3,
  3: 8,
}

export const SITE_TIER_LOSS_MULTIPLIER: Record<SiteTier, number> = {
  1: 1,
  2: 1.5,
  3: 2,
}

export const SITE_TIER_GUARDIAN_MULTIPLIER: Record<SiteTier, number> = {
  1: 1,
  2: 2.5,
  3: 6,
}

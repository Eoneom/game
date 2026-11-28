/**
 * Data contract of public achievements shown on profiles (slice 054). Slice 052 owns the catalogue: it narrows
 * `AchievementCode` to its catalogue's codes and fills these views; until then the list is always empty.
 */
export type AchievementCode = string

export type AchievementTier = 'bronze' | 'silver' | 'gold'

/** One earned tier of a public achievement. */
export interface PlayerAchievementView {
  code: AchievementCode
  tier: AchievementTier
  /** ms; for backfilled rows, the backfill time. */
  earned_at: number
  /** Unlocked by slice 052's backfill: shown as « avant le <date> ». */
  backfilled: boolean
}

/** Public achievements of a Player, one entry per earned tier, newest first, and the chosen title. */
export type PlayerPublicAchievements = {
  title_code: AchievementCode | null
  achievements: PlayerAchievementView[]
}

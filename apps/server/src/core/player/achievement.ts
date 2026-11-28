import type {
  AchievementCode,
  AchievementTier
} from '../objective/constant/achievement'

/**
 * Data contract of public achievements shown on profiles (slice 054). Slice 052 owns the catalogue
 * (`core/objective/constant/achievement.ts`) and fills these views.
 */
export type {
  AchievementCode,
  AchievementTier
} from '../objective/constant/achievement'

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

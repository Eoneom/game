import {
  AchievementCode,
  AchievementTier
} from '#core/objective/constant/achievement'

export type PlayerAchievementRow = {
  code: AchievementCode
  tier: AchievementTier
  earned_at: number
  backfilled: boolean
}

/** Achievement holders per tier (admin). */
export type AchievementHolderEntry = { code: AchievementCode, tier: AchievementTier, players: number }

/** Earned achievement tiers (slice 052, `player_achievement`). */
export type PlayerAchievementRepository = {
  /** `ON CONFLICT DO NOTHING`; returns only the rows actually inserted. */
  insertMany(args: {
    player_id: string
    tiers: { code: AchievementCode, tier: AchievementTier }[]
    earned_at: number
    backfilled: boolean
  }): Promise<{ code: AchievementCode, tier: AchievementTier }[]>
  /** Newest first. */
  listByPlayer(args: { player_id: string }): Promise<PlayerAchievementRow[]>
  holdersPerTier(): Promise<AchievementHolderEntry[]>
}

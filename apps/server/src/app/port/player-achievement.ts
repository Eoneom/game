import { PlayerPublicAchievements } from '#core/player/achievement'

/**
 * Public achievements shown on profiles (slice 054), read from slice 052's `listPublicAchievements`. Bound to an
 * empty adapter until 052 ships.
 */
export interface PlayerAchievementPort {
  /** Earned tiers of public achievements only (newest first) and the chosen title. */
  listPublicAchievements(query: { player_id: string }): Promise<PlayerPublicAchievements>
}

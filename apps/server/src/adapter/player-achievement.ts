import { PlayerAchievementPort } from '#app/port/player-achievement'
import { PlayerPublicAchievements } from '#core/player/achievement'

/** Until achievements ship (slice 052), nobody has unlocked any and nobody has a title. */
export class EmptyPlayerAchievementPort implements PlayerAchievementPort {
  async listPublicAchievements(): Promise<PlayerPublicAchievements> {
    return {
      title_code: null,
      achievements: [],
    }
  }
}

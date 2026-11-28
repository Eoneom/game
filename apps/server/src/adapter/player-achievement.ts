import { PlayerAchievementPort } from '#app/port/player-achievement'
import { listPublicAchievements } from '#app/query/objective/public-achievements'
import { PlayerPublicAchievements } from '#core/player/achievement'

/** Public achievements of slice 052 for the profiles of slice 054. */
export class ObjectivePlayerAchievementPort implements PlayerAchievementPort {
  listPublicAchievements({ player_id }: { player_id: string }): Promise<PlayerPublicAchievements> {
    return listPublicAchievements({ player_id })
  }
}

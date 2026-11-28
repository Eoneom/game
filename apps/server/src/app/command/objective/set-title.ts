import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import {
  AchievementCode,
  isAchievementCode
} from '#core/objective/constant/achievement'
import { ObjectiveError } from '#core/objective/error'

/**
 * `PUT /player/title` (slice 052): one displayed Title or none. A Title is unlocked by the gold tier of its
 * achievement; otherwise `objective:title-locked`.
 */
export async function setPlayerTitle({
  player_id,
  achievement_code,
}: {
  player_id: string
  achievement_code: unknown
}): Promise<{ title_code: AchievementCode | null }> {
  return runCommand('objective:set-title', async () => {
    const repository = Factory.getRepository()
    if (achievement_code === null || achievement_code === undefined) {
      await repository.player.setTitleCode({
        player_id,
        title_code: null,
      })
      return { title_code: null }
    }
    if (!isAchievementCode(achievement_code)) {
      throw new Error(ObjectiveError.TITLE_LOCKED)
    }
    const earned = await repository.player_achievement.listByPlayer({ player_id })
    if (!earned.some(row => row.code === achievement_code && row.tier === 'gold')) {
      throw new Error(ObjectiveError.TITLE_LOCKED)
    }
    await repository.player.setTitleCode({
      player_id,
      title_code: achievement_code,
    })
    return { title_code: achievement_code }
  })
}

import { Factory } from '#adapter/factory'
import {
  ACHIEVEMENTS,
  isAchievementCode
} from '#core/objective/constant/achievement'
import { PlayerPublicAchievements } from '#core/player/achievement'

/**
 * Public achievements of a Player (slice 052 contract for the profiles of slice 054): one entry per earned tier of
 * public codes, newest first, and the chosen title. Empty for system players. A private title shows as its text only.
 */
export async function listPublicAchievements({ player_id }: { player_id: string }): Promise<PlayerPublicAchievements> {
  const repository = Factory.getRepository()
  const player = await repository.player.get(player_id)
  if (player.system_controlled) {
    return {
      title_code: null,
      achievements: [],
    }
  }
  const [
    rows,
    title_code,
  ] = await Promise.all([
    repository.player_achievement.listByPlayer({ player_id }),
    repository.player.getTitleCode(player_id),
  ])
  return {
    title_code: isAchievementCode(title_code) ? title_code : null,
    achievements: rows
      .filter(row => ACHIEVEMENTS[row.code]?.visibility === 'public')
      .map(row => ({
        code: row.code,
        tier: row.tier,
        earned_at: row.earned_at,
        backfilled: row.backfilled,
      })),
  }
}

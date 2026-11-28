import { OwnAchievementListDataResponse } from '@eoneom/api-client/src/endpoints/objective/achievement'
import { Factory } from '#adapter/factory'
import { achievementValue } from '#app/command/objective/evaluate'
import { ObjectiveStateQuery } from '#app/query/objective/state'
import {
  ACHIEVEMENT_CODES,
  ACHIEVEMENT_TIERS,
  ACHIEVEMENTS,
  isAchievementCode,
  nextTier
} from '#core/objective/constant/achievement'
import { GUIDE_STEP_COUNT } from '#core/objective/constant/guide'
import { CounterCode } from '#core/objective/counter'

/** `GET /objective/achievement` (slice 052): every catalogue code with its earned tiers and progress, private ones included. */
export async function listOwnAchievements({ player_id }: { player_id: string }): Promise<OwnAchievementListDataResponse> {
  const repository = Factory.getRepository()
  const counters = ACHIEVEMENT_CODES.flatMap(code => {
    const measure = ACHIEVEMENTS[code].measure
    return measure.kind === 'counter' ? [ measure.counter ] : []
  }) as CounterCode[]
  const [
    rows,
    title_code,
    values,
    guide_rows,
  ] = await Promise.all([
    repository.player_achievement.listByPlayer({ player_id }),
    repository.player.getTitleCode(player_id),
    new ObjectiveStateQuery().load({
      player_id,
      counters,
      metrics: [],
    }),
    repository.player_objective.listByPlayer({
      player_id,
      kinds: [ 'guide' ],
      statuses: [
        'claimed',
        'skipped',
      ],
    }),
  ])
  const guide_finished = guide_rows.length >= GUIDE_STEP_COUNT

  return {
    title_code: isAchievementCode(title_code) ? title_code : null,
    achievements: ACHIEVEMENT_CODES.map(code => {
      const tiers = rows
        .filter(row => row.code === code)
        .sort((a, b) => ACHIEVEMENT_TIERS.indexOf(a.tier) - ACHIEVEMENT_TIERS.indexOf(b.tier))
        .map(row => ({
          tier: row.tier,
          earned_at: row.earned_at,
          backfilled: row.backfilled,
        }))
      return {
        code,
        tiers,
        current: achievementValue(code, values, guide_finished),
        next: nextTier(code, tiers.map(tier => tier.tier)),
      }
    }),
  }
}

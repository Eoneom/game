import {
  AdminObjectivePlayerData,
  AdminObjectiveStatsData
} from '@eoneom/api-client/src/endpoints/admin/objective'
import { Factory } from '#adapter/factory'
import { guideStepIndex } from '#core/objective/constant/guide'
import { PlayerError } from '#core/player/error'

const TASK_STATS_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

/** `GET /admin/objective/player?name=` (slice 052). */
export async function getAdminObjectivePlayer({ name }: { name: unknown }): Promise<AdminObjectivePlayerData> {
  if (typeof name !== 'string' || !name.trim()) {
    throw new Error(PlayerError.NOT_FOUND)
  }
  const repository = Factory.getRepository()
  const player = await repository.player.getByName(name.trim())
  const [
    counters,
    objectives,
    achievements,
  ] = await Promise.all([
    repository.player_counter.listByPlayer({ player_id: player.id }),
    repository.player_objective.listByPlayer({ player_id: player.id }),
    repository.player_achievement.listByPlayer({ player_id: player.id }),
  ])
  return {
    player: {
      id: player.id,
      name: player.name,
    },
    counters,
    objectives: objectives.map(row => ({
      id: row.id,
      kind: row.kind,
      code: row.code,
      period_key: row.period_key,
      status: row.status,
      baseline: row.baseline,
      target: row.target,
      reward: row.reward,
      backfilled: row.backfilled,
      assigned_at: row.assigned_at,
      completed_at: row.completed_at,
      claimed_at: row.claimed_at,
      expires_at: row.expires_at,
    })),
    achievements,
  }
}

/** `GET /admin/objective/stats` (slice 052): Guide funnel, 7-day task completion, achievement holders. */
export async function getAdminObjectiveStats({ at }: { at: number }): Promise<AdminObjectiveStatsData> {
  const repository = Factory.getRepository()
  const [
    funnel,
    task_completion,
    achievement_holders,
  ] = await Promise.all([
    repository.player_objective.guideFunnel(),
    repository.player_objective.taskCompletionSince({ since: at - TASK_STATS_WINDOW_MS }),
    repository.player_achievement.holdersPerTier(),
  ])
  return {
    guide_funnel: funnel
      .map(entry => ({
        ...entry,
        index: guideStepIndex(entry.code) + 1,
      }))
      .sort((a, b) => a.index - b.index),
    task_completion,
    achievement_holders,
  }
}

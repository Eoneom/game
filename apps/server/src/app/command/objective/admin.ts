import { Factory } from '#adapter/factory'
import { rebuildPlayerCounters } from '#app/command/objective/backfill'
import { evaluateLockedPlayer } from '#app/command/objective/evaluate'
import { runCommand } from '#command/run'
import {
  ACHIEVEMENTS,
  isAchievementCode,
  isAchievementTier
} from '#core/objective/constant/achievement'
import { ObjectiveError } from '#core/objective/error'
import { objectivePeriod } from '#core/objective/period'
import { PlayerError } from '#core/player/error'
import { now } from '#shared/time'

const RECOMPUTE_BATCH_SIZE = 100

async function getHumanPlayerByName(player_name: unknown) {
  if (typeof player_name !== 'string' || !player_name.trim()) {
    throw new Error(PlayerError.NOT_FOUND)
  }
  const player = await Factory.getRepository().player.getByName(player_name.trim())
  if (player.system_controlled) {
    throw new Error(PlayerError.SYSTEM_CONTROLLED)
  }
  return player
}

/** Re-runs the backfill counters (when asked) and the evaluation for one player. */
async function recomputePlayerObjectives({
  player_id,
  rebuild_counters,
  at,
}: {
  player_id: string
  rebuild_counters: boolean
  at: number
}): Promise<void> {
  await runCommand('objective:recompute', async () => {
    await Factory.getRepository().player_counter.lockEvaluation({ player_id })
    if (rebuild_counters) {
      await rebuildPlayerCounters({ player_id })
    }
    await evaluateLockedPlayer({
      player_id,
      at,
    })
  })
}

/** Job `objective.recompute`: every human player, 100 per batch, one transaction each. */
export async function recomputeAllObjectives({ rebuild_counters }: { rebuild_counters: boolean }): Promise<number> {
  const repository = Factory.getRepository()
  const logger = Factory.getLogger('app:command:objective:recompute')
  let after_id: string | null = null
  let players = 0
  for (;;) {
    const ids: string[] = await repository.player_counter.listHumanPlayerIds({
      after_id,
      limit: RECOMPUTE_BATCH_SIZE,
    })
    if (ids.length === 0) {
      break
    }
    for (const player_id of ids) {
      try {
        await recomputePlayerObjectives({
          player_id,
          rebuild_counters,
          at: now(),
        })
        players++
      } catch (err) {
        logger.error('objective recompute failed', {
          player_id,
          err,
        })
      }
    }
    after_id = ids[ids.length - 1]
  }
  logger.info('objective recompute done', { players })
  return players
}

/** `POST /admin/objective/recompute` (slice 052): one player at once, or every player through the job. */
export async function adminRecomputeObjectives({
  player_name,
  rebuild_counters,
  at,
}: {
  player_name?: unknown
  rebuild_counters: boolean
  at: number
}): Promise<{ scheduled: boolean, player_count: number }> {
  if (player_name === undefined || player_name === null || player_name === '') {
    await Factory.getJobQueue().scheduleObjectiveRecompute({
      rebuild_counters,
      execute_at: at,
    })
    return {
      scheduled: true,
      player_count: 0,
    }
  }
  const player = await getHumanPlayerByName(player_name)
  await recomputePlayerObjectives({
    player_id: player.id,
    rebuild_counters,
    at,
  })
  return {
    scheduled: false,
    player_count: 1,
  }
}

/** `POST /admin/objective/grant-achievement` (slice 052): manual fix, stored as not backfilled, logged. */
export async function adminGrantAchievement({
  player_name,
  code,
  tier,
  at,
}: {
  player_name: unknown
  code: unknown
  tier: unknown
  at: number
}): Promise<{ granted: boolean }> {
  return runCommand('objective:grant-achievement', async () => {
    if (!isAchievementCode(code) || !isAchievementTier(tier) || ACHIEVEMENTS[code].thresholds[tier] === undefined) {
      throw new Error(ObjectiveError.NOT_FOUND)
    }
    const player = await getHumanPlayerByName(player_name)
    const inserted = await Factory.getRepository().player_achievement.insertMany({
      player_id: player.id,
      tiers: [
        {
          code,
          tier,
        },
      ],
      earned_at: at,
      backfilled: false,
    })
    Factory.getLogger('app:command:objective:admin').info('achievement granted by an operator', {
      player_id: player.id,
      code,
      tier,
      granted: inserted.length > 0,
    })
    return { granted: inserted.length > 0 }
  })
}

/**
 * `POST /admin/objective/reset-tasks` (slice 052 support case): the current period's tasks are dropped and drawn
 * again (fresh baselines and rewards; the draw being deterministic, the same codes may come back).
 */
export async function adminResetTasks({
  player_name,
  at,
}: {
  player_name: unknown
  at: number
}): Promise<{ reset: boolean }> {
  const player = await getHumanPlayerByName(player_name)
  await runCommand('objective:reset-tasks', async () => {
    const repository = Factory.getRepository()
    await repository.player_counter.lockEvaluation({ player_id: player.id })
    await repository.player_objective.deleteTasks({
      player_id: player.id,
      period_keys: [
        objectivePeriod({
          at,
          kind: 'daily',
        }).key,
        objectivePeriod({
          at,
          kind: 'weekly',
        }).key,
      ],
    })
    await evaluateLockedPlayer({
      player_id: player.id,
      at,
    })
  })
  return { reset: true }
}

import type { JobQueueContext } from '#adapter/job-queue/context'

export const OBJECTIVE_RECOMPUTE_QUEUE = 'objective.recompute'

export type ObjectiveRecomputeJobData = {
  rebuild_counters: boolean
}

/** Admin « Recalculer » for every player (slice 052): one job at a time on a stately queue. */
export const scheduleObjectiveRecompute = async (
  ctx: JobQueueContext,
  {
    rebuild_counters,
    execute_at,
  }: {
    rebuild_counters: boolean
    execute_at: number
  }
): Promise<string | null> => {
  const data: ObjectiveRecomputeJobData = { rebuild_counters }
  ctx.logger.info('schedule objective recompute', data)
  return ctx.boss.send(OBJECTIVE_RECOMPUTE_QUEUE, data, { startAfter: new Date(execute_at) })
}

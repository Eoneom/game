import type { JobQueueContext } from '#adapter/job-queue/context'
import type { RelicJobData } from '#app/port/job-queue'

/** One pg-boss queue per relic job kind (slice 050 « Persistence »). */
export const RELIC_JOB_QUEUES: Record<RelicJobData['kind'], string> = {
  'rebuild-finish': 'relic.rebuild-finish',
  'study-finish': 'relic.study-finish',
  'effect-end': 'relic.effect-end',
  'world-trigger': 'relic.world-trigger',
  'transfer-arrive': 'relic.transfer-arrive',
}

const singletonKey = (data: RelicJobData): string => {
  switch (data.kind) {
  case 'study-finish':
    return data.study_id
  case 'effect-end':
    return data.effect_id
  case 'world-trigger':
    return `${data.copy_id}:${data.power_id}:${data.player_id}`
  default:
    return data.copy_id
  }
}

export const scheduleRelicJob = async (
  ctx: JobQueueContext,
  {
    execute_at,
    ...data
  }: RelicJobData & { execute_at: number }
): Promise<string | null> => {
  ctx.logger.info('schedule relic job', {
    ...data,
    execute_at,
  })
  return ctx.boss.send(RELIC_JOB_QUEUES[data.kind], data, {
    startAfter: new Date(execute_at),
    singletonKey: `${singletonKey(data as RelicJobData)}:${execute_at}`,
  })
}

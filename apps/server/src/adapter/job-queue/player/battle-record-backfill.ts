import type { JobQueueContext } from '#adapter/job-queue/context'

export const BATTLE_RECORD_BACKFILL_QUEUE = 'player.battle-record.backfill'
const BATTLE_RECORD_BACKFILL_SINGLETON_KEY = 'global'

export type BattleRecordBackfillJobData = Record<string, never>

/** One pending or running backfill job at most (slice 054). */
export const ensureBattleRecordBackfillScheduled = async (
  ctx: JobQueueContext,
  { execute_at }: {
    execute_at: number
  }
): Promise<string | null> => {
  const jobs = await ctx.boss.findJobs<BattleRecordBackfillJobData>(
    BATTLE_RECORD_BACKFILL_QUEUE,
    { key: BATTLE_RECORD_BACKFILL_SINGLETON_KEY }
  )
  const pending = jobs.find(candidate => candidate.state === 'created' || candidate.state === 'retry' || candidate.state === 'active')
  if (pending) {
    ctx.logger.info('battle record backfill already scheduled', { job_id: pending.id })
    return pending.id
  }

  const data: BattleRecordBackfillJobData = {}
  ctx.logger.info('schedule battle record backfill', { execute_at })
  return ctx.boss.send(BATTLE_RECORD_BACKFILL_QUEUE, data, {
    startAfter: new Date(execute_at),
    singletonKey: BATTLE_RECORD_BACKFILL_SINGLETON_KEY
  })
}

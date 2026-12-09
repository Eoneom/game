import type { JobQueueContext } from '#adapter/job-queue/context'

/** Troop upkeep (slice 077 §2.1): one charge per game minute, a self-rescheduling singleton. */
export const TROOP_UPKEEP_QUEUE = 'troop.upkeep'
const SINGLETON_KEY = 'global'

export type TroopUpkeepJobData = Record<string, never>

export const scheduleTroopUpkeep = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => ctx.boss.send(TROOP_UPKEEP_QUEUE, {}, {
  startAfter: new Date(execute_at),
  singletonKey: `${SINGLETON_KEY}:${execute_at}`,
})

export const ensureTroopUpkeepScheduled = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => {
  const jobs = await ctx.boss.findJobs<TroopUpkeepJobData>(TROOP_UPKEEP_QUEUE)
  const pending = jobs.find(job => job.state === 'created' || job.state === 'retry' || job.state === 'active')
  if (pending) {
    return pending.id
  }
  return scheduleTroopUpkeep(ctx, { execute_at })
}

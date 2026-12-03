import type { JobQueueContext } from '#adapter/job-queue/context'

/** Occupation sweep (slice 070 §5): resistance, sabotage, automatic revolts; a self-rescheduling singleton. */
export const OCCUPATION_TICK_QUEUE = 'occupation.tick'
const SINGLETON_KEY = 'global'

export type OccupationTickJobData = Record<string, never>

export const scheduleOccupationTick = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => ctx.boss.send(OCCUPATION_TICK_QUEUE, {}, {
  startAfter: new Date(execute_at),
  singletonKey: `${SINGLETON_KEY}:${execute_at}`,
})

export const ensureOccupationTickScheduled = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => {
  const jobs = await ctx.boss.findJobs<OccupationTickJobData>(OCCUPATION_TICK_QUEUE)
  const pending = jobs.find(job => job.state === 'created' || job.state === 'retry' || job.state === 'active')
  if (pending) {
    return pending.id
  }
  return scheduleOccupationTick(ctx, { execute_at })
}

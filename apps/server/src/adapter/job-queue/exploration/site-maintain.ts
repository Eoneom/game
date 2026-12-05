import type { JobQueueContext } from '#adapter/job-queue/context'

/** Recurring public site maintenance (slice 049), one job at a time. */
export const SITE_MAINTAIN_QUEUE = 'world.sites.maintain'
const SITE_MAINTAIN_SINGLETON_KEY = 'global'

export type SiteMaintainJobData = Record<string, never>

export const scheduleSiteMaintain = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => {
  ctx.logger.debug('schedule site maintain', { execute_at })
  return ctx.boss.send(SITE_MAINTAIN_QUEUE, {}, {
    startAfter: new Date(execute_at),
    singletonKey: SITE_MAINTAIN_SINGLETON_KEY,
  })
}

export const ensureSiteMaintainScheduled = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => {
  const jobs = await ctx.boss.findJobs<SiteMaintainJobData>(SITE_MAINTAIN_QUEUE, { key: SITE_MAINTAIN_SINGLETON_KEY })
  const pending = jobs.find(job => job.state === 'created' || job.state === 'retry' || job.state === 'active')
  if (pending) {
    return pending.id
  }
  return scheduleSiteMaintain(ctx, { execute_at })
}

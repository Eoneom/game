import type { JobQueueContext } from '#adapter/job-queue/context'

/** Slice 062: daily purge of expired sessions, a self-rescheduling singleton. */
export const SESSION_PURGE_QUEUE = 'auth.session.purge'
const SINGLETON_KEY = 'global'

export type SessionPurgeJobData = Record<string, never>

export const scheduleSessionPurge = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => {
  ctx.logger.info('schedule session purge', { execute_at })
  return ctx.boss.send(SESSION_PURGE_QUEUE, {}, {
    startAfter: new Date(execute_at),
    singletonKey: SINGLETON_KEY,
  })
}

export const ensureSessionPurgeScheduled = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => {
  const jobs = await ctx.boss.findJobs<SessionPurgeJobData>(SESSION_PURGE_QUEUE, { key: SINGLETON_KEY })
  const pending = jobs.find(job => job.state === 'created' || job.state === 'retry' || job.state === 'active')
  if (pending) {
    return pending.id
  }
  return scheduleSessionPurge(ctx, { execute_at })
}

import type { JobQueueContext } from '#adapter/job-queue/context'

/** Resource routes (slice 061): the departure check, a self-rescheduling singleton. */
export const ROUTE_CHECK_QUEUE = 'route.check'
const SINGLETON_KEY = 'global'

export type RouteCheckJobData = Record<string, never>

export const scheduleRouteCheck = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => ctx.boss.send(ROUTE_CHECK_QUEUE, {}, {
  startAfter: new Date(execute_at),
  singletonKey: `${SINGLETON_KEY}:${execute_at}`,
})

/** When the next check runs, `null` when none is planned. */
export const getPendingRouteCheck = async (ctx: JobQueueContext): Promise<number | null> => {
  // Pending jobs only (created, retry): `queued` reads the partial index instead of every finished check.
  const jobs = await ctx.boss.findJobs<RouteCheckJobData>(ROUTE_CHECK_QUEUE, { queued: true })
  const pending = jobs
    .filter(job => job.state === 'created' || job.state === 'retry')
    .map(job => job.startAfter.getTime())
    .sort((a, b) => a - b)
  return pending[0] ?? null
}

export const ensureRouteCheckScheduled = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => {
  const jobs = await ctx.boss.findJobs<RouteCheckJobData>(ROUTE_CHECK_QUEUE)
  const pending = jobs.find(job => job.state === 'created' || job.state === 'retry' || job.state === 'active')
  if (pending) {
    return pending.id
  }
  return scheduleRouteCheck(ctx, { execute_at })
}

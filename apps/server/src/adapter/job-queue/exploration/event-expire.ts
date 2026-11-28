import type { JobQueueContext } from '#adapter/job-queue/context'

/** One job per pending site event, at its 6 h timeout (slice 049); idempotent. */
export const SITE_EVENT_EXPIRE_QUEUE = 'expedition.event-expire'

export type SiteEventExpireJobData = {
  site_event_id: string
}

export const scheduleSiteEventExpire = async (
  ctx: JobQueueContext,
  {
    site_event_id,
    execute_at,
  }: { site_event_id: string, execute_at: number }
): Promise<string | null> => {
  const data: SiteEventExpireJobData = { site_event_id }
  ctx.logger.info('schedule site event expire', {
    site_event_id,
    execute_at,
  })
  return ctx.boss.send(SITE_EVENT_EXPIRE_QUEUE, data, {
    startAfter: new Date(execute_at),
    singletonKey: site_event_id,
  })
}

import type { JobQueueContext } from '#adapter/job-queue/context'

/** End of a field post's stay (slices 064 / 068); one job per expiry time, a run whose post moved on is ignored. */
export const FIELD_POST_EXPIRE_QUEUE = 'field-post.expire'

export type FieldPostExpireJobData = {
  post_id: string
}

export const scheduleFieldPostExpire = async (
  ctx: JobQueueContext,
  {
    post_id,
    execute_at,
  }: { post_id: string, execute_at: number }
): Promise<string | null> => {
  const data: FieldPostExpireJobData = { post_id }
  ctx.logger.info('schedule field post expire', {
    post_id,
    execute_at,
  })
  return ctx.boss.send(FIELD_POST_EXPIRE_QUEUE, data, {
    startAfter: new Date(execute_at),
    singletonKey: `${post_id}:${execute_at}`,
  })
}

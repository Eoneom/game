import type { JobQueueContext } from '#adapter/job-queue/context'

/** Guild queues (slice 056): the board sweep and the daily boost fade, both self-rescheduling singletons. */
export const GUILD_TICK_QUEUE = 'guild.tick'
export const GUILD_BOOST_FADE_QUEUE = 'guild.boost-fade'
const SINGLETON_KEY = 'global'

export type GuildJobData = Record<string, never>

const schedule = (queue: string) => async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => ctx.boss.send(queue, {}, {
  startAfter: new Date(execute_at),
  singletonKey: `${SINGLETON_KEY}:${execute_at}`,
})

const ensure = (queue: string) => async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => {
  const jobs = await ctx.boss.findJobs<GuildJobData>(queue)
  const pending = jobs.find(job => job.state === 'created' || job.state === 'retry' || job.state === 'active')
  if (pending) {
    return pending.id
  }
  return schedule(queue)(ctx, { execute_at })
}

export const scheduleGuildTick = schedule(GUILD_TICK_QUEUE)
export const ensureGuildTickScheduled = ensure(GUILD_TICK_QUEUE)
export const scheduleGuildBoostFade = schedule(GUILD_BOOST_FADE_QUEUE)
export const ensureGuildBoostFadeScheduled = ensure(GUILD_BOOST_FADE_QUEUE)

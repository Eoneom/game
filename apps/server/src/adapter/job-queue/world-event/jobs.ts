import type { JobQueueContext } from '#adapter/job-queue/context'
import type { WorldEventStatus } from '#core/world-event/constant/code'

/** World event queues (slice 053 « Jobs »). */
export const WORLD_EVENT_TICK_QUEUE = 'world-event.tick'
export const WORLD_EVENT_TRANSITION_QUEUE = 'world-event.transition'
export const WORLD_EVENT_HORDE_WAVE_QUEUE = 'world-event.horde.wave'
const WORLD_EVENT_TICK_SINGLETON_KEY = 'global'

export type WorldEventTickJobData = Record<string, never>
export type WorldEventTransitionJobData = { world_event_id: string, to: WorldEventStatus }
export type WorldEventHordeWaveJobData = { world_event_id: string, wave: number }

export const scheduleWorldEventTick = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => ctx.boss.send(WORLD_EVENT_TICK_QUEUE, {}, {
  startAfter: new Date(execute_at),
  singletonKey: WORLD_EVENT_TICK_SINGLETON_KEY,
})

export const ensureWorldEventTickScheduled = async (
  ctx: JobQueueContext,
  { execute_at }: { execute_at: number }
): Promise<string | null> => {
  const jobs = await ctx.boss.findJobs<WorldEventTickJobData>(WORLD_EVENT_TICK_QUEUE, { key: WORLD_EVENT_TICK_SINGLETON_KEY })
  const pending = jobs.find(job => job.state === 'created' || job.state === 'retry' || job.state === 'active')
  if (pending) {
    return pending.id
  }
  return scheduleWorldEventTick(ctx, { execute_at })
}

export const scheduleWorldEventTransition = async (
  ctx: JobQueueContext,
  {
    world_event_id,
    to,
    execute_at,
  }: WorldEventTransitionJobData & { execute_at: number }
): Promise<string | null> => {
  ctx.logger.info('schedule world event transition', {
    world_event_id,
    to,
    execute_at,
  })
  return ctx.boss.send(WORLD_EVENT_TRANSITION_QUEUE, {
    world_event_id,
    to,
  }, {
    startAfter: new Date(execute_at),
    singletonKey: `${world_event_id}:${to}:${execute_at}`,
  })
}

export const scheduleHordeWave = async (
  ctx: JobQueueContext,
  {
    world_event_id,
    wave,
    execute_at,
  }: WorldEventHordeWaveJobData & { execute_at: number }
): Promise<string | null> => {
  ctx.logger.info('schedule horde wave', {
    world_event_id,
    wave,
    execute_at,
  })
  return ctx.boss.send(WORLD_EVENT_HORDE_WAVE_QUEUE, {
    world_event_id,
    wave,
  }, {
    startAfter: new Date(execute_at),
    singletonKey: `${world_event_id}:${wave}`,
  })
}

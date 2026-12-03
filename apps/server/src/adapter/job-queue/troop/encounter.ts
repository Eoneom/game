import type { JobQueueContext } from '#adapter/job-queue/context'

/**
 * A field encounter due (slice 068 §7.2): one stately job per movement and cell, at the movement's entry time. The run
 * re-reads the movement's timeline and the post, and may reschedule itself to a later entry.
 */
export const FIELD_ENCOUNTER_QUEUE = 'field.encounter'

export type FieldEncounterJobData = {
  movement_id: string
  x: number
  y: number
}

export const scheduleFieldEncounter = async (
  ctx: JobQueueContext,
  {
    movement_id,
    x,
    y,
    execute_at,
  }: FieldEncounterJobData & { execute_at: number }
): Promise<string | null> => {
  const data: FieldEncounterJobData = {
    movement_id,
    x,
    y,
  }
  ctx.logger.info('schedule field encounter', {
    movement_id,
    x,
    y,
    execute_at,
  })
  return ctx.boss.send(FIELD_ENCOUNTER_QUEUE, data, {
    startAfter: new Date(execute_at),
    singletonKey: `${movement_id}:${x},${y}`,
  })
}

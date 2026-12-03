import type { JobQueueContext } from '#adapter/job-queue/context'

/**
 * A passage alert due (slice 065 §4): one stately job per movement and territory owner, at the entry time. The run
 * re-reads the movement and the territory, and may reschedule itself to a later entry.
 */
export const TERRITORY_PASSAGE_QUEUE = 'territory.passage'

export type TerritoryPassageJobData = {
  movement_id: string
  owner_player_id: string
}

export const scheduleTerritoryPassage = async (
  ctx: JobQueueContext,
  {
    movement_id,
    owner_player_id,
    execute_at,
  }: TerritoryPassageJobData & { execute_at: number }
): Promise<string | null> => {
  const data: TerritoryPassageJobData = {
    movement_id,
    owner_player_id,
  }
  ctx.logger.info('schedule territory passage', {
    movement_id,
    owner_player_id,
    execute_at,
  })
  return ctx.boss.send(TERRITORY_PASSAGE_QUEUE, data, {
    startAfter: new Date(execute_at),
    singletonKey: `${movement_id}:${owner_player_id}`,
  })
}

import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { TechnologyError } from '#core/technology/error'
import { TechnologyResearchQueueEntity } from '#core/technology/research-queue-entity'
import { planQueueOrder } from '#core/type/queue-order'

interface TechnologyReorderQueueRequest {
  player_id: string
  /** Every waiting research of the player (the queue is player-wide), in the new order; the active one never moves. */
  queue_item_ids: string[]
}

/**
 * Reorders the waiting researches (slice 008 « Reordering »). Nothing is paid before a research starts, so the order
 * costs or refunds nothing. A queued row stores no target level: two researches of the same technology keep their
 * relative order so the projected levels stay valid.
 */
export async function reorderTechnologyResearchQueue({
  player_id,
  queue_item_ids,
}: TechnologyReorderQueueRequest): Promise<void> {
  return runCommand('technology:reorder-queue', async () => {
    const repository = Factory.getRepository()

    // Rows are read by player: another player's ids can only come out as a mismatch.
    const current = await repository.technology_research_queue.listByPlayer({ player_id })
    const changes = planQueueOrder({
      current,
      ordered_ids: queue_item_ids,
      group_of: item => item.technology_code,
      errors: {
        mismatch: TechnologyError.QUEUE_MISMATCH,
        order: TechnologyError.QUEUE_ORDER_INVALID
      }
    })

    for (const {
      item, created_at
    } of changes) {
      await repository.technology_research_queue.updateOne(TechnologyResearchQueueEntity.create({
        id: item.id,
        player_id: item.player_id,
        city_id: item.city_id,
        technology_code: item.technology_code,
        created_at
      }))
    }
  })
}

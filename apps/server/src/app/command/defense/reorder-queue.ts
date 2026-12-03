import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { CityError } from '#core/city/error'
import { DefenseBuildQueueEntity } from '#core/defense/build-queue-entity'
import { DefenseError } from '#core/defense/error'
import { planQueueOrder } from '#core/type/queue-order'

interface DefenseReorderQueueRequest {
  city_id: string
  player_id: string
  /** Every waiting batch of the city, in the new order; the batch in progress is not a row and never moves. */
  queue_item_ids: string[]
}

/** Reorders the waiting fortification batches (slice 029 « Reordering »); nothing was paid for them, nothing changes hands. */
export async function reorderDefenseBuildQueue({
  city_id,
  player_id,
  queue_item_ids,
}: DefenseReorderQueueRequest): Promise<void> {
  return runCommand('defense:reorder-queue', async () => {
    const repository = Factory.getRepository()

    const city = await repository.city.get(city_id)
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }

    const current = await repository.defense_build_queue.listByCity({ city_id })
    const changes = planQueueOrder({
      current,
      ordered_ids: queue_item_ids,
      errors: { mismatch: DefenseError.QUEUE_MISMATCH }
    })

    for (const {
      item, created_at
    } of changes) {
      await repository.defense_build_queue.updateOne(DefenseBuildQueueEntity.create({
        id: item.id,
        player_id: item.player_id,
        city_id: item.city_id,
        defense_code: item.defense_code,
        count: item.count,
        created_at
      }))
    }
  })
}

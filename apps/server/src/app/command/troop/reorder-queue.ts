import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { CityError } from '#core/city/error'
import { TroopError } from '#core/troop/error'
import { TroopRecruitQueueEntity } from '#core/troop/recruit-queue-entity'
import { planQueueOrder } from '#core/type/queue-order'

interface TroopReorderQueueRequest {
  city_id: string
  player_id: string
  /** Every waiting batch of the city, in the new order; the batch in progress is not a row and never moves. */
  queue_item_ids: string[]
}

/** Reorders the waiting recruitment batches (slice 009 « Reordering »); nothing was paid for them, nothing changes hands. */
export async function reorderTroopRecruitQueue({
  city_id,
  player_id,
  queue_item_ids,
}: TroopReorderQueueRequest): Promise<void> {
  return runCommand('troop:reorder-queue', async () => {
    const repository = Factory.getRepository()

    const city = await repository.city.get(city_id)
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }

    const current = await repository.troop_recruit_queue.listByCity({ city_id })
    const changes = planQueueOrder({
      current,
      ordered_ids: queue_item_ids,
      errors: { mismatch: TroopError.QUEUE_MISMATCH }
    })

    for (const {
      item, created_at
    } of changes) {
      await repository.troop_recruit_queue.updateOne(TroopRecruitQueueEntity.create({
        id: item.id,
        player_id: item.player_id,
        city_id: item.city_id,
        troop_code: item.troop_code,
        count: item.count,
        created_at
      }))
    }
  })
}

import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { BuildingError } from '#core/building/error'
import { BuildingUpgradeQueueEntity } from '#core/building/upgrade-queue-entity'
import { CityError } from '#core/city/error'
import { planQueueOrder } from '#core/type/queue-order'

interface BuildingReorderQueueRequest {
  city_id: string
  player_id: string
  /** Every waiting row of the city, in the new order; the active upgrade is not a row and never moves. */
  queue_item_ids: string[]
}

/**
 * Reorders the waiting building upgrades (slice 007 « Reordering »). Nothing is paid before an upgrade starts, so the
 * order costs or refunds nothing. A queued row stores no target level: two upgrades of the same building keep their
 * relative order so the projected levels (3→4 before 4→5) stay valid.
 */
export async function reorderBuildingUpgradeQueue({
  city_id,
  player_id,
  queue_item_ids,
}: BuildingReorderQueueRequest): Promise<void> {
  return runCommand('building:reorder-queue', async () => {
    const repository = Factory.getRepository()

    const city = await repository.city.get(city_id)
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }

    const current = await repository.building_upgrade_queue.listByCity({ city_id })
    const changes = planQueueOrder({
      current,
      ordered_ids: queue_item_ids,
      group_of: item => item.building_code,
      errors: {
        mismatch: BuildingError.QUEUE_MISMATCH,
        order: BuildingError.QUEUE_ORDER_INVALID
      }
    })

    for (const {
      item, created_at
    } of changes) {
      await repository.building_upgrade_queue.updateOne(BuildingUpgradeQueueEntity.create({
        id: item.id,
        city_id: item.city_id,
        building_code: item.building_code,
        created_at
      }))
    }
  })
}

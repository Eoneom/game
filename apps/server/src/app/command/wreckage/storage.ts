import { Factory } from '#adapter/factory'
import { WreckageService } from '#core/wreckage/service'
import {
  CellWreckage,
  Wreckage
} from '#core/wreckage/type'

/**
 * Writes a cell's storage after a haul or a pickup (slice 048): saved while an amount is above 0, deleted otherwise.
 * Deleting a world event's row (slice 053) calls `WorldEventPort.onWreckageEmptied` in the same transaction.
 */
export async function writeWreckageStorage({
  cell_id,
  previous,
  amounts,
  at,
}: {
  cell_id: string
  /** The row read with `getForUpdate`; `null` when the cell had none. */
  previous: CellWreckage | null
  amounts: Wreckage
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  if (!WreckageService.isEmpty(amounts)) {
    await repository.cell_wreckage.save({
      cell_id,
      amounts,
    })
    return
  }
  if (!previous) {
    return
  }
  await repository.cell_wreckage.delete({ cell_id })
  if (previous.world_event_id) {
    await Factory.getWorldEventPort().onWreckageEmptied({
      world_event_id: previous.world_event_id,
      at,
    })
  }
}

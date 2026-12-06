import { Factory } from '#app/factory'
import { runCommand } from '#command/run'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostError } from '#core/outpost/error'
import { now } from '#shared/time'

interface OutpostSetPermanentParams {
  outpost_id: string
  player_id: string
}

export async function outpostSetPermanent({
  outpost_id,
  player_id,
}: OutpostSetPermanentParams): Promise<void> {
  return runCommand('outpost:set-permanent', async () => {
    const repository = Factory.getRepository()

    const outpost = await repository.outpost.getById(outpost_id)
    if (!outpost.isOwnedBy(player_id)) {
      throw new Error(OutpostError.NOT_OWNER)
    }

    if (outpost.type === OutpostType.PERMANENT) {
      return
    }

    // A camp claims nothing: its cell may have been claimed by someone else since it was set up (slice 065).
    const territory = Factory.getTerritoryPort()
    await territory.assertMaySettle({
      player_id,
      cell: { cell_id: outpost.cell_id },
      lock: true,
    })

    const at = now()
    await repository.outpost.updateOne(outpost.setPermanent(at))
    // A camp gathers nothing: the gathering pulse picks the outpost up from now on, so its clocks start now instead of
    // crediting the days it spent as a camp (slice 006, gathering precision fix).
    const [ stock ] = await repository.resource_stock.listByCellIds([ outpost.cell_id ])
    if (stock) {
      await repository.resource_stock.updateOne(stock.startGatheringAt(at))
    }
    // The claim starts now: only the free cells of its cross are added.
    await territory.onSettlementChanged({
      cell: { cell_id: outpost.cell_id },
      kind: 'outpost',
      at,
    })
    // No counter moves: a permanent outpost with gatherers may complete a Guide step (slice 052).
    await Factory.getObjectiveRecorder().notify({
      player_id,
      deltas: [],
    })
  })
}

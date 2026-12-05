import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import { OutpostType } from '#core/outpost/constant/type'

interface OutpostGatherRequest {
  outpost_id: string
  player_id: string
  gather_at_time: number
}

export async function outpostGather({
  outpost_id,
  player_id,
  gather_at_time,
}: OutpostGatherRequest): Promise<void> {
  return runCommand('outpost:gather', async () => {
    const repository = Factory.getRepository()

    const outpost = await repository.outpost.getById(outpost_id)
    if (outpost.type !== OutpostType.PERMANENT) {
      return
    }

    const [
      cell,
      earnings_per_second,
      warehouses_capacity
    ] = await Promise.all([
      repository.cell.getById(outpost.cell_id),
      AppService.getOutpostEarningsBySecond({ outpost_id }),
      AppService.getOutpostWarehousesCapacity({ player_id })
    ])

    const stock = await repository.resource_stock.getByCellId({ cell_id: cell.id })

    AppService.assertOutpostResourceStockContext({
      outpost,
      cell,
      stock,
      player_id
    })

    const {
      stock: gathered_stock,
      updated
    } = stock.gather({
      gather_at_time,
      earnings_per_second,
      warehouses_capacity
    })

    if (!updated) {
      return
    }

    // Slice 070 §4.1: the policy share of what an occupied place produced goes to the tribute stock.
    const tribute = await Factory.getOccupationPort().collectTribute({
      place: {
        kind: 'outpost',
        id: outpost_id,
      },
      produced: {
        plastic: Math.max(0, gathered_stock.plastic - stock.plastic),
        mushroom: Math.max(0, gathered_stock.mushroom - stock.mushroom),
        plasma: Math.max(0, gathered_stock.plasma - stock.plasma),
        water: Math.max(0, gathered_stock.water - stock.water),
      },
      earnings_per_second,
      at: gather_at_time,
    })
    const updated_stock = tribute.plastic + tribute.mushroom + tribute.plasma + tribute.water > 0
      ? gathered_stock.purchase({ resource: tribute })
      : gathered_stock

    await repository.resource_stock.updateOne(updated_stock)

    Factory.getEventBus().emit(AppEvent.OutpostResourcesGathered, {
      outpost_id,
      player_id
    })
  }, { pulse: true })
}

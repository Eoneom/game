import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { AppService } from '#app/service'
import { AppEvent } from '#core/events'

interface CityGatherRequest {
  city_id: string
  player_id: string
  gather_at_time: number
}

export async function cityGather({
  city_id,
  player_id,
  gather_at_time,
}: CityGatherRequest): Promise<void> {
  return runCommand('city:gather', async () => {
    const repository = Factory.getRepository()

    const city = await repository.city.get(city_id)

    const [
      city_cell,
      earnings_per_second,
      warehouses_capacity
    ] = await Promise.all([
      repository.cell.getById(city.cell_id),
      AppService.getCityEarningsBySecond({
        city_id,
        player_id
      }),
      AppService.getCityWarehousesCapacity({ city_id })
    ])

    const stock = await repository.resource_stock.getByCellId({ cell_id: city_cell.id })

    AppService.assertCityResourceStockContext({
      city,
      city_cell,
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
        kind: 'city',
        id: city_id,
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

    Factory.getEventBus().emit(AppEvent.CityResourcesGathered, {
      city_id,
      player_id
    })
  }, { pulse: true })
}

import { Factory } from '#adapter/factory'
import { CITY_RESOURCES_GATHER_INTERVAL_MS } from '#app/scheduling/intervals'
import {
  gatherSettlements,
  type GatheringSettlement,
} from '#app/command/gather/pulse'
import { loadCityProductionInputs } from '#app/service/production'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import {
  cityEarningsPerSecond,
  cityWarehousesCapacity,
} from '#core/production/city'
import { now } from '#shared/time'

/**
 * The city gathering pulse (slice 006, bulk since slice 072 §4.2): every city's production inputs and stock are loaded
 * once, with a fixed number of queries whatever the city count; production is recomputed at the pulse instant (storms
 * drift, 071) and every changed stock is written in one query.
 */
export async function progressGatherAllCities(): Promise<void> {
  return runCommand('city:progress-gather-all', async () => {
    const repository = Factory.getRepository()
    const job_queue = Factory.getJobQueue()
    const logger = Factory.getLogger('app:command:city:progress-gather-all')
    const gather_at_time = now()

    const cities = await repository.city.listAll()
    logger.debug('gathering resources for all cities', { city_count: cities.length })

    if (cities.length > 0) {
      const inputs = await loadCityProductionInputs({
        targets: cities.map(city => ({
          city,
          player_id: city.player_id,
        })),
        at: gather_at_time,
      })
      // Stocks are read last, so the window between reading and writing them stays as short as possible.
      const stocks = await repository.resource_stock.listByCellIds(cities.map(city => city.cell_id))
      const stock_of = new Map(stocks.map(stock => [
        stock.cell_id,
        stock,
      ]))
      const settlements: GatheringSettlement[] = []
      for (const city of cities) {
        const input = inputs.get(city.id)?.input
        const stock = stock_of.get(city.cell_id)
        if (!input || !stock) {
          logger.warn('city skipped by the gathering pulse: missing owner, cell or stock', { city_id: city.id })
          continue
        }
        settlements.push({
          place: {
            kind: 'city',
            id: city.id,
          },
          player_id: city.player_id,
          stock,
          earnings_per_second: cityEarningsPerSecond(input),
          warehouses_capacity: cityWarehousesCapacity(input),
        })
      }

      const gathered = await gatherSettlements({
        settlements,
        gather_at_time,
      })
      const event_bus = Factory.getEventBus()
      for (const {
        place,
        player_id,
      } of gathered) {
        event_bus.emit(AppEvent.CityResourcesGathered, {
          city_id: place.id,
          player_id,
        })
      }
      logger.debug('resources gathered', { gathered_count: gathered.length })
    }

    await job_queue.scheduleCityResourcesGather({ execute_at: gather_at_time + CITY_RESOURCES_GATHER_INTERVAL_MS })
  }, { pulse: true })
}

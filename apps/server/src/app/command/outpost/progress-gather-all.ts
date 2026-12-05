import { Factory } from '#adapter/factory'
import { OUTPOST_RESOURCES_GATHER_INTERVAL_MS } from '#app/scheduling/intervals'
import {
  gatherSettlements,
  type GatheringSettlement,
} from '#app/command/gather/pulse'
import { loadOutpostProductionInputs } from '#app/service/production'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import {
  outpostEarningsPerSecond,
  outpostWarehousesCapacity,
} from '#core/production/outpost'
import { now } from '#shared/time'

/**
 * The permanent outpost gathering pulse (slice 006, bulk since slice 072 §4.2): every outpost's inputs and stock are
 * loaded once, with a fixed number of queries whatever the outpost count, and every changed stock is written in one
 * query.
 */
export async function progressGatherAllPermanentOutposts(): Promise<void> {
  return runCommand('outpost:progress-gather-all', async () => {
    const repository = Factory.getRepository()
    const job_queue = Factory.getJobQueue()
    const logger = Factory.getLogger('app:command:outpost:progress-gather-all')
    const gather_at_time = now()

    const outposts = await repository.outpost.listPermanent()
    logger.debug('gathering resources for all permanent outposts', { outpost_count: outposts.length })

    if (outposts.length > 0) {
      const inputs = await loadOutpostProductionInputs({
        outposts,
        at: gather_at_time,
      })
      // Stocks are read last, so the window between reading and writing them stays as short as possible.
      const stocks = await repository.resource_stock.listByCellIds(outposts.map(outpost => outpost.cell_id))
      const stock_of = new Map(stocks.map(stock => [
        stock.cell_id,
        stock,
      ]))
      const settlements: GatheringSettlement[] = []
      for (const outpost of outposts) {
        const input = inputs.get(outpost.id)
        const stock = stock_of.get(outpost.cell_id)
        if (!input || !stock) {
          logger.warn('outpost skipped by the gathering pulse: missing owner, cell or stock', { outpost_id: outpost.id })
          continue
        }
        if (!input.permanent) {
          continue
        }
        settlements.push({
          place: {
            kind: 'outpost',
            id: outpost.id,
          },
          player_id: outpost.player_id,
          stock,
          earnings_per_second: outpostEarningsPerSecond(input),
          warehouses_capacity: outpostWarehousesCapacity(input.technology_levels),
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
        event_bus.emit(AppEvent.OutpostResourcesGathered, {
          outpost_id: place.id,
          player_id,
        })
      }
      logger.debug('resources gathered', { gathered_count: gathered.length })
    }

    await job_queue.scheduleOutpostResourcesGather({ execute_at: gather_at_time + OUTPOST_RESOURCES_GATHER_INTERVAL_MS })
  }, { pulse: true })
}

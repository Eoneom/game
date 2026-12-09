import { Factory } from '#app/factory'
import { planMovementRoute } from '#app/command/troop/movement/route'
import { onCopyAwakeForHolder } from '#app/command/relic/world-trigger'
import {
  cityView,
  clearCopyActivity,
  disperseCopy,
  writeRelicReport,
} from '#app/command/relic/shared'
import { runCommand } from '#command/run'
import { RELIC_TRANSFER_COOLDOWN_S } from '#core/relic/constant/rules'
import { RelicError } from '#core/relic/error'
import { RelicService } from '#core/relic/service'
import { pickNearestCity } from '#core/relic/theft'
import type { RelicCopyRecord } from '#core/relic/type'

/**
 * `POST /relic/:copy_id/transfer` (slice 050 « Transfer between own cities »): a held copy leaves for another city of
 * its holder, inactive during the trip (Manhattan distance × 10 s / speed, scaled), 24 h (scaled) between transfers.
 * Its running effects end. Not a movement: invisible to others, outside the movement cap.
 */
export async function transferRelic({
  player_id,
  copy_id,
  city_id,
  at,
}: {
  player_id: string
  copy_id: string
  city_id: string
  at: number
}): Promise<RelicCopyRecord> {
  return runCommand('relic:transfer', async () => {
    const repository = Factory.getRepository()
    const copy = await repository.relic.getForUpdate(copy_id)
    if (!copy) {
      throw new Error(RelicError.NOT_FOUND)
    }
    if (copy.player_id !== player_id) {
      throw new Error(RelicError.NOT_HOLDER)
    }
    if (copy.state !== 'held' || !copy.city_id) {
      throw new Error(RelicError.NOT_HELD)
    }
    if (copy.last_transfer_at !== null && copy.last_transfer_at + RelicService.scaledMs(RELIC_TRANSFER_COOLDOWN_S) > at) {
      throw new Error(RelicError.TRANSFER_COOLDOWN)
    }
    if (city_id === copy.city_id) {
      throw new Error(RelicError.INVALID_TRANSFER_TARGET)
    }
    let target
    try {
      target = await repository.city.get(city_id)
    } catch {
      throw new Error(RelicError.INVALID_TRANSFER_TARGET)
    }
    if (!target.isOwnedBy(player_id)) {
      throw new Error(RelicError.INVALID_TRANSFER_TARGET)
    }
    const from = await repository.city.get(copy.city_id)
    const [
      from_cell,
      to_cell,
    ] = await Promise.all([
      repository.cell.getById(from.cell_id),
      repository.cell.getById(target.cell_id),
    ])
    // The copy travels the fastest path between the two cities (slice 055 §4).
    const route = await planMovementRoute({
      origin: from_cell.coordinates,
      destination: to_cell.coordinates,
      player_id,
    })
    const arrive_at = at + RelicService.transferDurationMs(route.distance)
    await clearCopyActivity(copy)
    const moving: RelicCopyRecord = {
      ...copy,
      state: 'in_transit',
      city_id: null,
      last_transfer_at: at,
      transit_from_city_id: from.id,
      transit_to_city_id: target.id,
      transit_arrive_at: arrive_at,
    }
    await repository.relic.update(moving)
    await Factory.getJobQueue().scheduleRelicJob({
      kind: 'transfer-arrive',
      copy_id,
      execute_at: arrive_at,
    })
    return moving
  })
}

/**
 * Job `relic.transfer-arrive`: the copy lands in its target city if the holder still owns it, else in their city
 * nearest to the target, else it is dispersed. Idempotent.
 */
export async function arriveRelicTransfer({
  copy_id,
  at,
}: {
  copy_id: string
  at: number
}): Promise<void> {
  await runCommand('relic:transfer-arrive', async () => {
    const repository = Factory.getRepository()
    const copy = await repository.relic.getForUpdate(copy_id)
    if (!copy || copy.state !== 'in_transit' || !copy.player_id || (copy.transit_arrive_at ?? 0) > at + 1000) {
      return
    }
    const player_id = copy.player_id
    const cities = await repository.city.list({ player_id })
    let landing = cities.find(city => city.id === copy.transit_to_city_id) ?? null
    if (!landing && cities.length > 0) {
      const target_view = await cityView(copy.transit_to_city_id)
      const candidates = await Promise.all(cities.map(async (city, order) => ({
        city,
        coordinates: (await repository.cell.getById(city.cell_id)).coordinates,
        order,
      })))
      landing = target_view ? pickNearestCity(candidates, target_view.coordinates)?.city ?? null : candidates[0].city
    }
    if (!landing) {
      await disperseCopy({
        copy,
        reason: 'no_city_left',
        at,
      })
      return
    }
    const from_city = await cityView(copy.transit_from_city_id)
    const held: RelicCopyRecord = {
      ...copy,
      state: 'held',
      city_id: landing.id,
      transit_from_city_id: null,
      transit_to_city_id: null,
      transit_arrive_at: null,
    }
    await repository.relic.update(held)
    await writeRelicReport({
      player_id,
      copy: held,
      metadata: {
        event: 'transferred',
        city: await cityView(landing.id),
        from_city,
        to_city: await cityView(landing.id),
      },
      at,
    })
    await onCopyAwakeForHolder({
      copy: held,
      at,
      acquired: false,
    })
  })
}

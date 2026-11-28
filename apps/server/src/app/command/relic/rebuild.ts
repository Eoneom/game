import { Factory } from '#adapter/factory'
import {
  acquireCopy,
  cityView,
  holdCheck,
  relicDefinition,
  unclaimedCopy,
  writeRelicReport,
} from '#app/command/relic/shared'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { BuildingCode } from '#core/building/constant/code'
import { CityError } from '#core/city/error'
import { AppEvent } from '#core/events'
import type { RelicCode } from '#core/journal/constant/arc'
import { RELIQUARY_REBUILD_LEVEL } from '#core/relic/constant/rules'
import { RelicError } from '#core/relic/error'
import { RelicService } from '#core/relic/service'
import type { RelicCopyRecord } from '#core/relic/type'

/**
 * « Reconstituer » (slice 050 « Rebuild »): the relic's chain completed, Reliquaire ≥ 3 in the city, no rebuild there
 * yet, holding limits respected. A copy is reserved at once (none left → `relic:no-copy-left`, nothing debited) and
 * the cost leaves the city stock; job `relic.rebuild-finish` makes it held.
 */
export async function startRelicRebuild({
  player_id,
  city_id,
  relic_code,
  at,
}: {
  player_id: string
  city_id: string
  relic_code: RelicCode
  at: number
}): Promise<RelicCopyRecord> {
  return runCommand('relic:rebuild', async () => {
    const repository = Factory.getRepository()
    const relic = relicDefinition(relic_code)
    if (relic.acquisition !== 'rebuild' || !relic.rebuild) {
      throw new Error(RelicError.NOT_REBUILDABLE)
    }
    const city = await repository.city.get(city_id)
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }
    const chain = (await repository.journal.listChainProgress({ player_id })).find(row => row.chain_id === relic.chain)
    if (chain?.status !== 'completed') {
      throw new Error(RelicError.CHAIN_NOT_COMPLETED)
    }
    const level = await repository.building.getLevel({
      city_id,
      code: BuildingCode.RELIQUARY,
    })
    if (level < RELIQUARY_REBUILD_LEVEL) {
      throw new Error(RelicError.RELIQUARY_LEVEL_TOO_LOW)
    }
    const in_city = await repository.relic.listByCity({ city_id })
    if (in_city.some(copy => copy.state === 'reserved')) {
      throw new Error(RelicError.REBUILD_IN_PROGRESS)
    }
    const check = await holdCheck({
      player_id,
      relic_code,
    })
    if (check === 'already_held') {
      throw new Error(RelicError.ALREADY_HELD)
    }
    if (check === 'limit_reached') {
      throw new Error(RelicError.HOLD_LIMIT_REACHED)
    }
    const copy = await repository.relic.claimUnclaimed({ relic_code })
    if (!copy) {
      throw new Error(RelicError.NO_COPY_LEFT)
    }

    const city_cell = await repository.cell.getById(city.cell_id)
    const stock = await repository.resource_stock.getByCellId({ cell_id: city_cell.id })
    AppService.assertCityResourceStockContext({
      city,
      city_cell,
      stock,
      player_id,
    })
    await repository.resource_stock.updateOne(stock.purchase({ resource: relic.rebuild.cost }))

    const finishes_at = at + RelicService.scaledMs(relic.rebuild.duration_s)
    const reserved: RelicCopyRecord = {
      ...copy,
      state: 'reserved',
      player_id,
      city_id,
      rebuild_finishes_at: finishes_at,
      rebuild_cost: { ...relic.rebuild.cost },
    }
    await repository.relic.update(reserved)
    await Factory.getJobQueue().scheduleRelicJob({
      kind: 'rebuild-finish',
      copy_id: copy.id,
      execute_at: finishes_at,
    })
    return reserved
  })
}

/** `DELETE /relic/rebuild/:city_id`: full refund into the city stock, the copy back to the world. */
export async function cancelRelicRebuild({
  player_id,
  city_id,
}: {
  player_id: string
  city_id: string
}): Promise<RelicCopyRecord> {
  return runCommand('relic:cancel-rebuild', async () => {
    const repository = Factory.getRepository()
    const reserved = (await repository.relic.lockByCity({ city_id }))
      .find(copy => copy.state === 'reserved' && copy.player_id === player_id)
    if (!reserved) {
      throw new Error(RelicError.NO_REBUILD)
    }
    const city = await repository.city.get(city_id)
    const city_cell = await repository.cell.getById(city.cell_id)
    if (reserved.rebuild_cost && city.isOwnedBy(player_id)) {
      const stock = await repository.resource_stock.getByCellId({ cell_id: city_cell.id })
      await repository.resource_stock.updateOne(stock.refund({ resource: reserved.rebuild_cost }))
    }
    const released = unclaimedCopy(reserved)
    await repository.relic.update(released)
    return reserved
  })
}

/** Job `relic.rebuild-finish`: the reserved copy becomes held in its city (`acquired_via = rebuild`). Idempotent. */
export async function finishRelicRebuild({
  copy_id,
  at,
}: {
  copy_id: string
  at: number
}): Promise<void> {
  await runCommand('relic:finish-rebuild', async () => {
    const repository = Factory.getRepository()
    const copy = await repository.relic.getForUpdate(copy_id)
    if (!copy || copy.state !== 'reserved' || !copy.player_id || !copy.city_id) {
      return
    }
    if ((copy.rebuild_finishes_at ?? 0) > at + 1000) {
      return
    }
    const player_id = copy.player_id
    const city_id = copy.city_id
    const held = await acquireCopy({
      copy,
      player_id,
      city_id,
      via: 'rebuild',
      at,
    })
    await writeRelicReport({
      player_id,
      copy: held,
      metadata: {
        event: 'rebuilt',
        city: await cityView(city_id),
      },
      at,
    })
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RelicRebuildFinished, {
      player_id,
      copy_id,
      city_id,
    }))
  })
}

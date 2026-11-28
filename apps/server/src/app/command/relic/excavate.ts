import { Factory } from '#adapter/factory'
import {
  acquireCopy,
  cityView,
  holdCheck,
  writeRelicReport,
} from '#app/command/relic/shared'
import { AppEvent } from '#core/events'
import type { RelicDigResult } from '#core/expedition/type'
import type { RelicCode } from '#core/journal/constant/arc'
import { pickNearestCity } from '#core/relic/theft'
import type { Site } from '#core/site/type'
import type { Coordinates } from '#core/world/value/coordinates'

/**
 * The player's city that receives a dug relic (slice 050 « Excavation » step 3): the expedition's origin city when it
 * is still theirs, else their city nearest to the dig site (ties: the oldest). `null` without any city.
 */
async function placementCity({
  player_id,
  origin,
  site_coordinates,
}: {
  player_id: string
  origin: Coordinates
  site_coordinates: Coordinates
}): Promise<string | null> {
  const repository = Factory.getRepository()
  const origin_cell = await repository.cell.getCell({ coordinates: origin })
  const origin_city = await repository.city.searchByCell({ cell_id: origin_cell.id })
  if (origin_city?.isOwnedBy(player_id)) {
    return origin_city.id
  }
  const cities = await repository.city.list({ player_id })
  const candidates = await Promise.all(cities.map(async (city, order) => ({
    city_id: city.id,
    coordinates: (await repository.cell.getById(city.cell_id)).coordinates,
    order,
  })))
  return pickNearestCity(candidates, site_coordinates)?.city_id ?? null
}

/**
 * `RelicExcavationPort.dig` (slice 050 « Excavation »), in the resolution transaction: holding limits (`blocked`, the
 * site is kept), claim of an unclaimed copy (`none_left`, the site stays « vide pour l'instant »), placement in a
 * city of the player, then the dig or surfacing site is deleted. A won « Résurgence » also finishes its world event.
 */
export async function excavateRelic({
  player_id,
  relic_code,
  site,
  origin,
  at,
}: {
  player_id: string
  relic_code: RelicCode
  site: Site | null
  origin: Coordinates
  at: number
}): Promise<{ result: RelicDigResult, copy_id: string | null }> {
  const repository = Factory.getRepository()
  const check = await holdCheck({
    player_id,
    relic_code,
  })
  if (check !== 'ok') {
    return {
      result: 'blocked',
      copy_id: null,
    }
  }
  const city_id = await placementCity({
    player_id,
    origin,
    site_coordinates: site?.coordinates ?? origin,
  })
  if (!city_id) {
    return {
      result: 'blocked',
      copy_id: null,
    }
  }
  const copy = await repository.relic.claimUnclaimed({ relic_code })
  if (!copy) {
    return {
      result: 'none_left',
      copy_id: null,
    }
  }
  const held = await acquireCopy({
    copy,
    player_id,
    city_id,
    via: 'excavation',
    at,
  })
  await writeRelicReport({
    player_id,
    copy: held,
    metadata: {
      event: 'excavated',
      city: await cityView(city_id),
    },
    at,
  })

  if (site && (site.kind === 'dig' || site.kind === 'surfacing')) {
    await repository.site.delete(site.id)
    if (site.kind === 'dig') {
      Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.SiteUpdated, {
        player_id,
        site_id: site.id,
      }))
    } else {
      Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldSitesUpdated, {}))
      if (site.world_event_id) {
        await Factory.getWorldEventPort().finish({
          world_event_id: site.world_event_id,
          at,
        })
      }
    }
  }

  return {
    result: 'claimed',
    copy_id: copy.id,
  }
}

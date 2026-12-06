import { Factory } from '#app/factory'
import { runCommand } from '#command/run'
import { BuildingService } from '#core/building/service'
import { DefenseService } from '#core/defense/service'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { CityService } from '#core/city/service'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostError } from '#core/outpost/error'
import { TroopRole } from '#core/troop/constant/role'
import { TroopService } from '#core/troop/service'
import { relocateSitesOnCell } from '#app/command/site/relocate'
import { SiteError } from '#core/site/error'
import { SiteService } from '#core/site/service'
import { now } from '#shared/time'

interface CitySettleParams {
  outpost_id: string
  player_id: string
  city_name: string
}

interface CitySettleResult {
  city_id: string
}

export async function citySettle({
  outpost_id,
  player_id,
  city_name,
}: CitySettleParams): Promise<CitySettleResult> {
  return runCommand('city:settle', async () => {
    const repository = Factory.getRepository()

    const [
      outpost,
      existing_cities_count,
      does_city_exist,
    ] = await Promise.all([
      repository.outpost.getById(outpost_id),
      repository.city.count({ player_id }),
      repository.city.exist(city_name),
    ])

    if (CityService.isLimitReached(existing_cities_count)) {
      throw new Error(CityError.LIMIT_REACHED)
    }

    if (!outpost.isOwnedBy(player_id)) {
      throw new Error(OutpostError.NOT_OWNER)
    }

    if (outpost.type === OutpostType.PERMANENT) {
      throw new Error(CityError.CANNOT_SETTLE_ON_PERMANENT_OUTPOST)
    }

    if (does_city_exist) {
      throw new Error(CityError.ALREADY_EXISTS)
    }

    const [
      cell,
      troops
    ] = await Promise.all([
      repository.cell.getById(outpost.cell_id),
      repository.troop.listInCell({
        cell_id: outpost.cell_id,
        player_id
      }),
    ])

    // Sea, lake, peaks, mountains and drowned cities are not livable (slice 055 §5).
    if (!cell.isLivable()) {
      throw new Error(CityError.TERRAIN_NOT_LIVABLE)
    }

    // A camp claims nothing: its cell may have been claimed by someone else since it was set up (slice 065).
    await Factory.getTerritoryPort().assertMaySettle({
      player_id,
      cell: { cell_id: cell.id },
      lock: true,
    })

    // A city is never founded on a public site (slice 049).
    const cell_sites = await repository.site.listOnCell({ cell_id: cell.id })
    if (cell_sites.some(site => site.kind === 'public' && SiteService.isActive(site, now()))) {
      throw new Error(SiteError.CELL_HAS_SITE)
    }

    const founder_troop = TroopService.findByRole({
      troops,
      role: TroopRole.FOUNDER
    })
    if (!founder_troop) {
      throw new Error(CityError.NO_SETTLER_AVAILABLE)
    }

    const have_enough_founder = TroopService.haveEnoughTroops({
      origin_troops: [ founder_troop ],
      move_troops: [
        {
          code: founder_troop.code,
          count: 1
        }
      ]
    })
    if (!have_enough_founder) {
      throw new Error(CityError.NO_SETTLER_AVAILABLE)
    }

    const founded_at = now()
    const city = CityEntity.initCity({
      player_id,
      name: city_name,
      cell_id: cell.id,
      claimed_since: founded_at,
    })

    const buildings = BuildingService.init({ city_id: city.id })
    const defenses = DefenseService.init({
      player_id,
      city_id: city.id
    })

    const settler_troop_to_update = founder_troop.removeCount(1)

    await repository.city.create(city)
    await Promise.all([
      repository.outpost.delete(outpost.id),
      ...buildings.map(building => repository.building.create(building)),
      ...defenses.map(defense => repository.defense.create(defense)),
      repository.troop.updateOne(settler_troop_to_update),
    ])
    // The camp's stock becomes the city's: it gathers from the founding, not from when the camp was set up (slice 006,
    // gathering precision fix).
    const [ stock ] = await repository.resource_stock.listByCellIds([ cell.id ])
    if (stock) {
      await repository.resource_stock.updateOne(stock.startGatheringAt(founded_at))
    }

    // The new city claims the free cells of its diamond from its founding (the camp claimed nothing).
    await Factory.getTerritoryPort().onSettlementChanged({
      cell: { coordinates: cell.coordinates },
      kind: 'city',
      at: founded_at,
    })

    await relocateSitesOnCell({
      cell_id: cell.id,
      at: now(),
    })
    // Slice 061: the outpost's resource routes follow the new city.
    await Factory.getResourceRoutePort().onOutpostSettled({
      outpost_id: outpost.id,
      city_id: city.id,
    })

    // The new city maps its disc and watches its surroundings (slice 064 §4).
    await Factory.getFogPort().onSettlementChanged({
      coordinates: cell.coordinates,
      at: now(),
      gained: {
        player_id,
        kind: 'city',
      },
    })

    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'cities_founded',
    })

    return { city_id: city.id }
  })
}

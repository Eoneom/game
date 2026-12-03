import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import { BuildingService } from '#core/building/service'
import { DefenseService } from '#core/defense/service'
import { CityService } from '#core/city/service'
import { PlayerService } from '#core/player/service'
import { TechnologyService } from '#core/technology/service'
import { TroopService } from '#core/troop/service'
import { ResourcesService } from '#core/resources/service'
import { CellEntity } from '#core/world/cell/entity'
import { now } from '#shared/time'
import { GUIDE_STEPS } from '#core/objective/constant/guide'
import { conditionTarget } from '#core/objective/objective'
import { OBJECTIVE_BACKFILL_VERSION } from '#core/objective/backfill'
import { relocateSitesOnCell } from '#app/command/site/relocate'
import { META_BACKFILL_VERSION_COUNTER } from '#core/objective/counter'
import {
  DOCK_BACKFILL_VERSION,
  META_DOCK_BACKFILL_VERSION_COUNTER
} from '#core/onboarding/constant'

export interface BootstrapPlayerParams {
  city_name: string
  player_name: string
  faction_code: string
  system_controlled: boolean
  city_first_cell?: CellEntity
}

export interface BootstrapPlayerResult {
  player_id: string
  city_id: string
}

export async function bootstrapPlayer({
  player_name,
  city_name,
  faction_code,
  system_controlled,
  city_first_cell: city_first_cell_override,
}: BootstrapPlayerParams): Promise<BootstrapPlayerResult> {
  const repository = Factory.getRepository()

  const [
    does_player_exist,
    does_city_exist,
    city_first_cell,
  ] = await Promise.all([
    repository.player.exist(player_name),
    repository.city.exist(city_name),
    city_first_cell_override ?? AppService.selectCityFirstCell(),
  ])

  const player = PlayerService.init({
    name: player_name,
    faction_code,
    does_player_exist,
    system_controlled
  })
  const gather_at = now()
  const city = CityService.settle({
    name: city_name,
    player_id: player.id,
    cell_id: city_first_cell.id,
    does_city_exist,
    claimed_since: gather_at,
  })
  const buildings = BuildingService.init({ city_id: city.id })
  const technologies = TechnologyService.init({ player_id: player.id })
  const defenses = DefenseService.init({
    player_id: player.id,
    city_id: city.id
  })
  const initial_stock = await repository.resource_stock.getByCellId({ cell_id: city_first_cell.id })
  const stock_for_first_city = initial_stock.withState(ResourcesService.firstCityCanonicalResourceStockState({ gather_at }))
  const troops = TroopService.init({
    player_id: player.id,
    cell_id: city_first_cell.id,
    faction_code: player.faction_code
  })

  await repository.player.create(player)
  await repository.city.create(city)
  await Promise.all([
    ...buildings.map(building => repository.building.create(building)),
    ...technologies.map(technology => repository.technology.create(technology)),
    ...defenses.map(defense => repository.defense.create(defense)),
    repository.resource_stock.updateOne(stock_for_first_city),
    ...troops.map(troop => repository.troop.create(troop)),
  ])
  // The first city claims its diamond (slice 065), human and system players alike.
  await Factory.getTerritoryPort().onSettlementChanged({
    cell: { coordinates: city_first_cell.coordinates },
    kind: 'city',
    at: gather_at,
  })
  // A site on the first city's cell moves away (slice 049).
  await relocateSitesOnCell({
    cell_id: city_first_cell.id,
    at: gather_at,
  })
  // The start disc (and the nearest tier-1 site) is Cartographié (slice 064 §4).
  await Factory.getFogPort().onSignup({
    player_id: player.id,
    city: city_first_cell.coordinates,
    system_controlled,
    at: gather_at,
  })

  if (!system_controlled) {
    await startObjectives({
      player_id: player.id,
      at: gather_at,
    })
  }

  return {
    player_id: player.id,
    city_id: city.id
  }
}

/**
 * A new human player starts the Guide at step 1 (slice 052) and never needs the deployment backfills: neither the
 * objective one nor the dock one of slice 066 (their reveals carry « Nouveau »; the tutorial stays `pending`). System
 * players get no objective.
 */
async function startObjectives({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  const [ first ] = GUIDE_STEPS
  await repository.player_objective.create({
    player_id,
    kind: 'guide',
    code: first.code,
    period_key: null,
    baseline: 0,
    target: conditionTarget(first.condition),
    status: 'active',
    reward: first.reward,
    world_event_id: null,
    rerolled: false,
    backfilled: false,
    assigned_at: at,
    completed_at: null,
    claimed_at: null,
    expires_at: null,
  })
  await repository.player_counter.raiseTo({
    player_id,
    values: {
      [META_BACKFILL_VERSION_COUNTER]: OBJECTIVE_BACKFILL_VERSION,
      [META_DOCK_BACKFILL_VERSION_COUNTER]: DOCK_BACKFILL_VERSION,
    },
  })
}

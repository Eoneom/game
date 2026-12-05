import { Factory } from '#adapter/factory'
import { ProductionService } from '#app/service/production'
import {
  allianceIds,
  fullMilitiaOf,
  loadPlace,
  militiaRecoveryMs,
  readOccupation,
  resistanceAt,
} from '#app/command/occupation/shared'
import type { SettlementRef } from '#app/port/repository/occupation'
import { militiaView } from '#core/city/militia'
import type { Occupation } from '#core/occupation/entity'
import { OccupationError } from '#core/occupation/error'
import {
  insurgentMilitia,
  insurgentPower,
  tributeCap,
} from '#core/occupation/service'
import type {
  OccupationView,
  OccupationViewerRole,
  PlaceOccupationView,
} from '#core/occupation/view'

/** The viewer's role, `null` when the occupation is none of their business. */
async function viewerRole(occupation: Occupation, viewer_id: string): Promise<OccupationViewerRole | null> {
  if (occupation.occupier_player_id === viewer_id) {
    return 'occupier'
  }
  if (occupation.owner_player_id === viewer_id) {
    return 'owner'
  }
  const [
    owner_side,
    occupier_side,
  ] = await Promise.all([
    allianceIds(occupation.owner_player_id),
    allianceIds(occupation.occupier_player_id),
  ])
  return owner_side.includes(viewer_id) || occupier_side.includes(viewer_id) ? 'ally' : null
}

/** One occupation as `viewer_id` sees it; only the owner sees the hidden units and the insurgent power (§3.4, §10). */
async function buildOccupationView({
  occupation,
  viewer_id,
  at,
}: {
  occupation: Occupation
  viewer_id: string
  at: number
}): Promise<OccupationView | null> {
  const role = await viewerRole(occupation, viewer_id)
  if (!role) {
    return null
  }
  const repository = Factory.getRepository()
  const ref = {
    kind: occupation.location_kind,
    id: occupation.location_id,
  }
  const [
    place,
    reading,
    owner,
    occupier,
    state,
    earnings_per_second,
  ] = await Promise.all([
    loadPlace(ref),
    readOccupation(occupation, at),
    repository.player.get(occupation.owner_player_id),
    repository.player.get(occupation.occupier_player_id),
    repository.occupation.getSettlementState(ref),
    occupation.location_kind === 'city'
      ? ProductionService.getCityEarningsBySecond({
        city_id: occupation.location_id,
        player_id: occupation.owner_player_id,
      })
      : ProductionService.getOutpostEarningsBySecond({ outpost_id: occupation.location_id }),
  ])
  const resistance = resistanceAt({
    occupation,
    growth_per_hour: reading.growth_per_hour,
    at,
  })
  const is_owner = role === 'owner'
  return {
    id: occupation.id,
    role,
    location: {
      ...ref,
      name: place.name,
    },
    coordinates: occupation.coordinates,
    owner: {
      id: owner.id,
      name: owner.name,
      faction_code: owner.faction_code,
    },
    occupier: {
      id: occupier.id,
      name: occupier.name,
      faction_code: occupier.faction_code,
    },
    started_at: occupation.started_at,
    resistance,
    growth_per_hour: reading.growth_per_hour,
    coverage: reading.coverage,
    garrison_power: reading.garrison_power,
    required_power: reading.required_power,
    sabotage_per_hour: reading.garrison_combat_units * reading.sabotage_rate_per_hour,
    sabotage_rate_per_hour: reading.sabotage_rate_per_hour,
    policy: occupation.policy,
    combat_strategy: occupation.combat_strategy,
    tribute: occupation.tribute,
    tribute_cap: tributeCap({
      earnings_per_second: {
        plastic: earnings_per_second.plastic,
        mushroom: earnings_per_second.mushroom,
        plasma: earnings_per_second.plasma,
        water: earnings_per_second.water,
      },
      policy: occupation.policy,
    }),
    tribute_hauled: occupation.tribute_hauled,
    revolt_cooldown_until: occupation.revolt_cooldown_until !== null && occupation.revolt_cooldown_until > at ? occupation.revolt_cooldown_until : null,
    militia: militiaView({
      state: state.militia,
      full: reading.full_militia,
      at,
      recovery_ms: militiaRecoveryMs(),
    }),
    garrison: reading.garrison.map(row => ({
      code: row.code,
      count: row.count,
      player_id: row.player_id,
    })),
    hidden: is_owner
      ? reading.hidden.map(row => ({
        code: row.code,
        count: row.count,
      }))
      : null,
    insurgent_power: is_owner
      ? insurgentPower({
        militia: reading.militia,
        resistance,
        hidden: reading.hidden,
      })
      : null,
    insurgent_militia: is_owner
      ? insurgentMilitia({
        militia: reading.militia,
        resistance,
      })
      : null,
  }
}

/** `GET /occupation`: the player's occupations, as occupier (allies' garrisons included) and as owner. */
export async function listMyOccupations({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<OccupationView[]> {
  const repository = Factory.getRepository()
  const [
    held,
    suffered,
  ] = await Promise.all([
    repository.occupation.listOpenByOccupiers([ player_id ]),
    repository.occupation.listOpenByOwner(player_id),
  ])
  const views = await Promise.all([
    ...held,
    ...suffered,
  ].map(occupation => buildOccupationView({
    occupation,
    viewer_id: player_id,
    at,
  })))
  return views.filter((view): view is OccupationView => view !== null)
}

/** `GET /occupation/:id`. */
export async function getOccupationView({
  player_id,
  occupation_id,
  at,
}: {
  player_id: string
  occupation_id: string
  at: number
}): Promise<OccupationView> {
  const occupation = await Factory.getRepository().occupation.findById(occupation_id)
  if (!occupation || occupation.ended_at !== null) {
    throw new Error(OccupationError.NOT_FOUND)
  }
  const view = await buildOccupationView({
    occupation,
    viewer_id: player_id,
    at,
  })
  if (!view) {
    throw new Error(OccupationError.NOT_FOUND)
  }
  return view
}

/** The occupation block of a city or outpost read (§10): militia, the open occupation, the répit. */
export async function placeOccupationView({
  place,
  viewer_id,
  at,
}: {
  place: SettlementRef
  viewer_id: string
  at: number
}): Promise<PlaceOccupationView> {
  const repository = Factory.getRepository()
  const [
    full,
    state,
    occupation,
  ] = await Promise.all([
    fullMilitiaOf(place),
    repository.occupation.getSettlementState(place),
    repository.occupation.findOpenAt(place),
  ])
  return {
    militia: militiaView({
      state: state.militia,
      full,
      at,
      recovery_ms: militiaRecoveryMs(),
    }),
    occupation: occupation
      ? await buildOccupationView({
        occupation,
        viewer_id,
        at,
      })
      : null,
    occupation_immune_until: state.immune_until !== null && state.immune_until > at ? state.immune_until : null,
  }
}

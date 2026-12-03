import { Factory } from '#adapter/factory'
import {
  isInViewOf,
  isKnownTo,
  type ViewerKnowledge,
} from '#app/port/fog'
import { CityInBounds } from '#app/port/repository/city'
import { Repository } from '#app/port/repository/generic'
import { OutpostInBounds } from '#app/port/repository/outpost'
import type { MapSighting } from '#app/port/repository/map-knowledge'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import {
  CitySize,
  MarkerRelation,
  WorldMarkerService
} from '#core/world/marker'
import { Coordinates } from '#core/world/value/coordinates'

export interface MarkerViewer {
  player_id: string
  faction_code: FactionCode
  alliance_id: string | null
}

interface SettlementOwner {
  player_id: string
  owner_name: string
  faction_code: FactionCode
  alliance_tag: string | null
  relation: MarkerRelation
  coordinates: Coordinates
  /** `null`: seen live (En vue, own or allied); otherwise when the viewer or an ally last saw it (slice 064). */
  seen_at: number | null
  /** A snapshot from the sightings: the situation may have changed. */
  stale: boolean
  /** Slice 070: who occupies the place (live markers only), with their relation to the viewer. */
  occupation?: SettlementOccupationMark | null
  /** Slice 070 §7: end of the répit (no « Occuper » until then); live markers only. */
  occupation_immune_until?: number | null
}

interface SettlementOccupationMark {
  occupier_id: string
  occupier_name: string
  relation: MarkerRelation
}

export type CityMarker = SettlementOwner & {
  id: string
  name: string
  size: CitySize
}

export type OutpostMarker = SettlementOwner & {
  id: string
  type: OutpostType
}

export interface DescribedSettlements {
  viewer: MarkerViewer
  cities: CityMarker[]
  outposts: OutpostMarker[]
}

/**
 * Owner, alliance tag, relation and size of settlements (slice 044) in grouped reads: players, alliance tags (with
 * the viewer's own alliance) and building level totals. No per-settlement query.
 */
export const describeSettlements = async ({
  repository,
  viewer_id,
  cities,
  outposts,
  sightings = [],
}: {
  repository: Repository
  viewer_id: string
  cities: CityInBounds[]
  outposts: OutpostInBounds[]
  /** Settlements known from the sightings only (slice 064): shown as they were seen. */
  sightings?: MapSighting[]
}): Promise<DescribedSettlements> => {
  const player_ids = [
    ...new Set([
      viewer_id,
      ...cities.map(({ city }) => city.player_id),
      ...outposts.map(({ outpost }) => outpost.player_id),
      ...sightings.map(sighting => sighting.owner_player_id),
    ])
  ]

  const [
    players,
    tags,
    levels
  ] = await Promise.all([
    repository.player.listByIds(player_ids),
    repository.alliance.listTagsByPlayerIds(player_ids),
    repository.building.sumLevelsByCityIds(cities.map(({ city }) => city.id))
  ])

  const player_by_id = new Map(players.map(player => [
    player.id,
    player
  ]))
  const tag_by_player_id = new Map(tags.map(entry => [
    entry.player_id,
    entry
  ]))
  const total_by_city_id = new Map(levels.map(entry => [
    entry.city_id,
    entry.total
  ]))

  const viewer_player = player_by_id.get(viewer_id) ?? await repository.player.get(viewer_id)
  const viewer: MarkerViewer = {
    player_id: viewer_id,
    faction_code: viewer_player.faction_code,
    alliance_id: tag_by_player_id.get(viewer_id)?.alliance_id ?? null
  }

  const describeOwner = (player_id: string, coordinates: Coordinates, seen_at: number | null = null): SettlementOwner | null => {
    const owner = player_by_id.get(player_id)
    if (!owner) {
      return null
    }
    const tag = tag_by_player_id.get(player_id) ?? null
    return {
      player_id,
      owner_name: owner.name,
      faction_code: owner.faction_code,
      alliance_tag: tag?.tag ?? null,
      relation: WorldMarkerService.getRelation({
        viewer,
        owner: {
          player_id,
          faction_code: owner.faction_code,
          alliance_id: tag?.alliance_id ?? null,
          system_controlled: owner.system_controlled
        }
      }),
      coordinates,
      seen_at,
      stale: seen_at !== null,
    }
  }

  const city_markers: CityMarker[] = []
  for (const {
    city, coordinates
  } of cities) {
    const owner = describeOwner(city.player_id, coordinates)
    if (owner) {
      city_markers.push({
        ...owner,
        id: city.id,
        name: city.name,
        size: WorldMarkerService.getCitySize(total_by_city_id.get(city.id) ?? 0)
      })
    }
  }

  const outpost_markers: OutpostMarker[] = []
  for (const {
    outpost, coordinates
  } of outposts) {
    const owner = describeOwner(outpost.player_id, coordinates)
    if (owner) {
      outpost_markers.push({
        ...owner,
        id: outpost.id,
        type: outpost.type
      })
    }
  }

  for (const sighting of sightings) {
    const owner = describeOwner(sighting.owner_player_id, sighting.coordinates, sighting.seen_at)
    if (!owner) {
      continue
    }
    if (sighting.kind === 'city') {
      city_markers.push({
        ...owner,
        id: sighting.settlement_id,
        name: sighting.city_name ?? '',
        size: sighting.city_size ?? 1,
      })
    } else if (sighting.outpost_type) {
      outpost_markers.push({
        ...owner,
        id: sighting.settlement_id,
        type: sighting.outpost_type,
      })
    }
  }

  return {
    viewer,
    cities: city_markers,
    outposts: outpost_markers
  }
}

const cellKey = ({
  x, y
}: Coordinates): string => `${x}:${y}`

/**
 * What the viewer may see of the settlements in bounds (slice 064 §6): live on En vue cells and their own (and
 * allies') wherever they stand; on other Cartographié cells the latest sighting of the viewer and their allies;
 * nothing on Inconnu cells. Everything live when the viewer ignores the fog.
 */
export const filterSettlementsForViewer = async ({
  viewer,
  cities,
  outposts,
  bounds,
}: {
  viewer: ViewerKnowledge
  cities: CityInBounds[]
  outposts: OutpostInBounds[]
  bounds: { min_x: number, max_x: number, min_y: number, max_y: number }
}): Promise<{ cities: CityInBounds[], outposts: OutpostInBounds[], sightings: MapSighting[] }> => {
  if (viewer.knowledge === null) {
    return {
      cities,
      outposts,
      sightings: [],
    }
  }
  const members = new Set(viewer.member_ids)
  const live = (player_id: string, coordinates: Coordinates) => members.has(player_id) || isInViewOf(viewer, coordinates)
  const sightings = (await viewer.sightings(bounds)).filter(sighting => isKnownTo(viewer, sighting.coordinates)
    && !isInViewOf(viewer, sighting.coordinates)
    && !members.has(sighting.owner_player_id))
  const live_cities = cities.filter(entry => live(entry.city.player_id, entry.coordinates))
  const live_outposts = outposts.filter(entry => live(entry.outpost.player_id, entry.coordinates))
  // A member's settlement standing where a sighting remembers another one: the live one wins.
  const live_cells = new Set([
    ...live_cities.map(entry => cellKey(entry.coordinates)),
    ...live_outposts.map(entry => cellKey(entry.coordinates)),
  ])
  return {
    cities: live_cities,
    outposts: live_outposts,
    sightings: sightings.filter(sighting => !live_cells.has(cellKey(sighting.coordinates))),
  }
}

/**
 * The occupier and the répit of the live markers (slice 070 §11): one port read for the viewport, then the occupiers'
 * names and their relation to the viewer. Snapshots keep neither: what was seen then is all they show.
 */
export const markOccupations = async ({
  repository,
  described,
  at,
}: {
  repository: Repository
  described: DescribedSettlements
  at: number
}): Promise<DescribedSettlements> => {
  const places = [
    ...described.cities.filter(city => city.seen_at === null).map(city => ({ kind: 'city' as const, id: city.id })),
    ...described.outposts.filter(outpost => outpost.seen_at === null && outpost.type === OutpostType.PERMANENT)
      .map(outpost => ({ kind: 'outpost' as const, id: outpost.id })),
  ]
  const marks = await Factory.getOccupationPort().mapMarks({ places, at })
  if (marks.length === 0) {
    return described
  }
  const occupier_ids = [ ...new Set(marks.flatMap(mark => mark.occupier_player_id ? [ mark.occupier_player_id ] : [])) ]
  const [
    players,
    tags,
  ] = occupier_ids.length > 0
    ? await Promise.all([
      repository.player.listByIds(occupier_ids),
      repository.alliance.listTagsByPlayerIds(occupier_ids),
    ])
    : [ [], [] ]
  const player_by_id = new Map(players.map(player => [ player.id, player ]))
  const alliance_by_id = new Map(tags.map(entry => [ entry.player_id, entry.alliance_id ]))
  const mark_by_key = new Map(marks.map(mark => [ `${mark.kind}:${mark.id}`, mark ]))
  const occupationOf = (occupier_id: string | null): SettlementOccupationMark | null => {
    const occupier = occupier_id ? player_by_id.get(occupier_id) : undefined
    if (!occupier_id || !occupier) {
      return null
    }
    return {
      occupier_id,
      occupier_name: occupier.name,
      relation: WorldMarkerService.getRelation({
        viewer: described.viewer,
        owner: {
          player_id: occupier_id,
          faction_code: occupier.faction_code,
          alliance_id: alliance_by_id.get(occupier_id) ?? null,
          system_controlled: occupier.system_controlled,
        },
      }),
    }
  }
  const withMark = <T extends { id: string }>(kind: 'city' | 'outpost', marker: T): T => {
    const mark = mark_by_key.get(`${kind}:${marker.id}`)
    return mark
      ? { ...marker, occupation: occupationOf(mark.occupier_player_id), occupation_immune_until: mark.immune_until }
      : marker
  }
  return {
    ...described,
    cities: described.cities.map(city => withMark('city', city)),
    outposts: described.outposts.map(outpost => withMark('outpost', outpost)),
  }
}

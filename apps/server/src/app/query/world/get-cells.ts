import { Factory } from '#adapter/factory'
import { listVisibleWorldSites } from '#app/query/world/sites'
import type { WorldSite } from '@eoneom/api-client/src/endpoints/world/sites'
import { CellEntity } from '#core/world/cell/entity'
import { isKnownTo } from '#app/port/fog'
import { CityInBounds } from '#app/port/repository/city'
import type { MapSighting } from '#app/port/repository/map-knowledge'
import { OutpostInBounds } from '#app/port/repository/outpost'
import { filterSettlementsForViewer } from '#app/query/world/settlements'
import { GenericQuery } from '#query/generic'
import { MAX_VIEWPORT_SIDE } from '#core/world/constant/size'
import { assertWorldBounds } from '#app/query/world/bounds'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { Coordinates } from '#core/world/value/coordinates'
import {
  type TerritoryOwnerView,
  visibleTerritoryAt,
} from '#app/query/world/territory'

type WorldGetCellsDetail = 'terrain' | 'full'

interface WorldGetCellsQueryRequest {
  min_x: number
  max_x: number
  min_y: number
  max_y: number
  player_id: string
  detail?: WorldGetCellsDetail
}

export interface WorldMapCityMarker {
  id: string
  name: string
  player_id: string
  faction_code: FactionCode
  /** Owner's alliance tag (slice 033). */
  alliance_tag: string | null
  coordinates: Coordinates
  /** `null` when seen live; otherwise the date of the latest sighting (slice 064). */
  seen_at: number | null
}

export interface WorldMapOutpostMarker {
  id: string
  player_id: string
  faction_code: FactionCode
  alliance_tag: string | null
  type: OutpostType
  coordinates: Coordinates
  seen_at: number | null
}

export interface WorldGetCellsQueryResponse {
  cells: CellEntity[]
  /** Cells in bounds Cartographié for the viewer (own ∪ allies, slice 064). */
  known_cell_ids: string[]
  viewer_faction_code: FactionCode
  settlements: {
    cities: WorldMapCityMarker[]
    outposts: WorldMapOutpostMarker[]
  }
  /** Sites visible to the viewer in the bounds (slice 049). */
  sites: WorldSite[]
  /** The visible territory per cell, keyed `x:y` (slice 065); free or hidden cells are absent. */
  territory: Map<string, TerritoryOwnerView>
}

/**
 * A rectangle of the world as the viewer knows it (slices 005 / 064): cells with whether they are known, the
 * settlements as the markers show them (live on En vue cells, sightings elsewhere on known cells, none on Inconnu
 * cells) and the visible sites. The handler strips unknown cells down to their coordinates.
 */
export class WorldGetCellsQuery extends GenericQuery<WorldGetCellsQueryRequest, WorldGetCellsQueryResponse> {
  constructor() {
    super({ name: 'world:cells:get' })
  }

  protected async get({
    min_x,
    max_x,
    min_y,
    max_y,
    player_id,
  }: WorldGetCellsQueryRequest): Promise<WorldGetCellsQueryResponse> {
    assertWorldBounds({
      min_x,
      max_x,
      min_y,
      max_y
    }, MAX_VIEWPORT_SIDE)

    const bounds = {
      min_x,
      max_x,
      min_y,
      max_y
    }

    const [
      cells,
      player,
      knowledge,
      all_cities,
      all_outposts,
    ] = await Promise.all([
      this.repository.cell.getByBounds(bounds),
      this.repository.player.get(player_id),
      Factory.getFogPort().viewer(player_id),
      this.repository.city.listInBounds(bounds),
      this.repository.outpost.listInBounds(bounds),
    ])

    const {
      cities,
      outposts,
      sightings,
    } = await filterSettlementsForViewer({
      viewer: knowledge,
      cities: all_cities,
      outposts: all_outposts,
      bounds,
    })

    return {
      cells,
      known_cell_ids: cells.filter(cell => isKnownTo(knowledge, cell.coordinates)).map(cell => cell.id),
      viewer_faction_code: player.faction_code,
      settlements: await this.mapSettlements({
        cities_in_bounds: cities,
        outposts_in_bounds: outposts,
        sightings,
      }),
      // The send wizard reads the destination's site from this 1 × 1 read (slice 049).
      sites: await listVisibleWorldSites({
        player_id,
        bounds,
        viewer: knowledge,
      }),
      // The send wizard and the cell drawer read the claimant (slice 065).
      territory: await visibleTerritoryAt({
        viewer_id: player_id,
        cells: cells.map(cell => cell.coordinates),
      }),
    }
  }

  private async mapSettlements({
    cities_in_bounds,
    outposts_in_bounds,
    sightings,
  }: {
    cities_in_bounds: CityInBounds[]
    outposts_in_bounds: OutpostInBounds[]
    sightings: MapSighting[]
  }): Promise<WorldGetCellsQueryResponse['settlements']> {
    const player_ids = [
      ...new Set([
        ...cities_in_bounds.map(({ city }) => city.player_id),
        ...outposts_in_bounds.map(({ outpost }) => outpost.player_id),
        ...sightings.map(sighting => sighting.owner_player_id),
      ])
    ]

    const [
      owners,
      tags
    ] = await Promise.all([
      this.repository.player.listByIds(player_ids),
      this.repository.alliance.listTagsByPlayerIds(player_ids),
    ])
    const faction_by_player_id = new Map(
      owners.map(player => [ player.id, player.faction_code ]),
    )
    const tag_by_player_id = new Map(tags.map(entry => [
      entry.player_id,
      entry.tag
    ]))

    const cities: WorldMapCityMarker[] = cities_in_bounds.map(({ city, coordinates }) => ({
      id: city.id,
      name: city.name,
      player_id: city.player_id,
      faction_code: faction_by_player_id.get(city.player_id) as FactionCode,
      alliance_tag: tag_by_player_id.get(city.player_id) ?? null,
      coordinates,
      seen_at: null,
    }))

    const outposts: WorldMapOutpostMarker[] = outposts_in_bounds.map(({ outpost, coordinates }) => ({
      id: outpost.id,
      player_id: outpost.player_id,
      faction_code: faction_by_player_id.get(outpost.player_id) as FactionCode,
      alliance_tag: tag_by_player_id.get(outpost.player_id) ?? null,
      type: outpost.type,
      coordinates,
      seen_at: null,
    }))

    for (const sighting of sightings) {
      const faction_code = faction_by_player_id.get(sighting.owner_player_id)
      if (!faction_code) {
        continue
      }
      const owner = {
        id: sighting.settlement_id,
        player_id: sighting.owner_player_id,
        faction_code: faction_code as FactionCode,
        alliance_tag: tag_by_player_id.get(sighting.owner_player_id) ?? null,
        coordinates: sighting.coordinates,
        seen_at: sighting.seen_at,
      }
      if (sighting.kind === 'city') {
        cities.push({
          ...owner,
          name: sighting.city_name ?? '',
        })
      } else if (sighting.outpost_type) {
        outposts.push({
          ...owner,
          type: sighting.outpost_type,
        })
      }
    }

    return {
      cities,
      outposts
    }
  }
}

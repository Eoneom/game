import { GenericResponse } from '../../response'

import { FactionCode } from '@server-core/faction/constant/code'
import { OutpostType } from '@server-core/outpost/constant/type'
import { Terrain } from '@server-core/world/value/terrain'

import { Coordinates } from '../shared/coordinates'
import type { WorldSite } from './sites'

export type WorldGetCellsDetail = 'terrain' | 'full'

export interface WorldGetCellsRequest {
  min_x: number
  max_x: number
  min_y: number
  max_y: number
  detail?: WorldGetCellsDetail
}

export interface WorldMapCityMarker {
  id: string
  name: string
  player_id: string
  faction_code: FactionCode
  /** Owner's alliance tag, shown as `[TAG]` before the label (slice 033). */
  alliance_tag: string | null
  coordinates: Coordinates
  /** `null` when seen live; otherwise when the viewer or an ally last saw it (slice 064). */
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

/** A Cartographié cell (own or allies' map, slice 064). */
export interface WorldKnownCell {
  coordinates: Coordinates
  known: true
  /** Landscape (slice 055). */
  terrain: Terrain
  /** 0–255. */
  altitude: number
  /** `Feature` bit flags. */
  features: number
  /** `full` detail only. */
  characteristic?: {
    resource_coefficient: {
      plastic: number
      mushroom: number
      /** Water purifier coefficient (slice 055). */
      water: number
    }
    solar_coefficient: number
  }
}

export interface WorldGetCellsDataResponse {
  viewer: {
    player_id: string
    faction_code: FactionCode
  }
  /** An Inconnu cell (slice 064) carries its coordinates only. */
  cells: (WorldKnownCell | { coordinates: Coordinates, known: false })[]
  settlements: {
    cities: WorldMapCityMarker[]
    outposts: WorldMapOutpostMarker[]
  }
  /** Sites visible to the viewer in the bounds (slice 049). */
  sites: WorldSite[]
}

export type WorldGetCellsResponse = GenericResponse<WorldGetCellsDataResponse>

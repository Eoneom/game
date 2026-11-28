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
}

export interface WorldMapOutpostMarker {
  id: string
  player_id: string
  faction_code: FactionCode
  alliance_tag: string | null
  type: OutpostType
  coordinates: Coordinates
}

export interface WorldGetCellsDataResponse {
  viewer: {
    player_id: string
    faction_code: FactionCode
  }
  cells: {
    coordinates: Coordinates
    /** Landscape (slice 055). */
    terrain: Terrain
    /** 0–255. */
    altitude: number
    /** `Feature` bit flags. */
    features: number
    explored: boolean
    characteristic?: {
      resource_coefficient: {
        plastic: number
        mushroom: number
        /** Water purifier coefficient (slice 055). */
        water: number
      }
      solar_coefficient: number
    }
  }[]
  settlements: {
    cities: WorldMapCityMarker[]
    outposts: WorldMapOutpostMarker[]
  }
  /** Sites visible to the viewer in the bounds (slice 049). */
  sites: WorldSite[]
}

export type WorldGetCellsResponse = GenericResponse<WorldGetCellsDataResponse>

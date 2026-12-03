import { GenericResponse } from '../../response'

import { FactionCode } from '@server-core/faction/constant/code'
import { OutpostType } from '@server-core/outpost/constant/type'

import { Coordinates } from '../shared/coordinates'

export interface WorldMarkersRequest {
  min_x: number
  max_x: number
  min_y: number
  max_y: number
}

/** Owner seen from the viewer, first match wins: mine > ally (same alliance) > system > faction (same faction) > enemy. */
export type WorldMarkerRelation = 'mine' | 'ally' | 'faction' | 'enemy' | 'system'

/** Slice 070: the occupier of a live marker and their relation to the viewer (the ring and flag colour). */
export interface WorldMarkerOccupation {
  occupier_id: string
  occupier_name: string
  relation: WorldMarkerRelation
}

export interface WorldMarkerCity {
  id: string
  name: string
  player_id: string
  owner_name: string
  faction_code: FactionCode
  alliance_tag: string | null
  relation: WorldMarkerRelation
  /** `null` when seen live (En vue, own or allied); otherwise the date of the latest sighting (slice 064). */
  seen_at: number | null
  /** A snapshot: the situation may have changed since. */
  stale: boolean
  /** Bucket of the city's total building levels: 1 (0–19), 2 (20–49), 3 (50–79), 4 (≥ 80). */
  size: 1 | 2 | 3 | 4
  coordinates: Coordinates
  /** Slice 070: set while occupied (live markers only). */
  occupation?: WorldMarkerOccupation
  /** Slice 070 §7: end of the répit, while it lasts (live markers only). */
  occupation_immune_until?: number
}

export interface WorldMarkerOutpost {
  id: string
  player_id: string
  owner_name: string
  faction_code: FactionCode
  alliance_tag: string | null
  relation: WorldMarkerRelation
  /** `null` when seen live (En vue, own or allied); otherwise the date of the latest sighting (slice 064). */
  seen_at: number | null
  /** A snapshot: the situation may have changed since. */
  stale: boolean
  type: OutpostType
  coordinates: Coordinates
  occupation?: WorldMarkerOccupation
  occupation_immune_until?: number
}

/**
 * `GET /world/markers` (slices 044 / 064): settlements in bounds (side ≤ 100) with relation and size, live on En vue
 * cells, from the sightings on other known cells, none on Inconnu cells.
 */
export interface WorldMarkersDataResponse {
  viewer: { player_id: string, faction_code: FactionCode, alliance_id: string | null }
  cities: WorldMarkerCity[]
  outposts: WorldMarkerOutpost[]
}

export type WorldMarkersResponse = GenericResponse<WorldMarkersDataResponse>

import type { MapKnowledge } from '#core/world/fog/knowledge'
import type { ReportMap } from '#core/world/fog/report'
import type { Coordinates } from '#core/world/value/coordinates'
import type { OutpostType } from '#core/outpost/constant/type'
import type { CitySize } from '#core/world/marker'
import type { FactionCode } from '#core/faction/constant/code'

/** A player's `player_map` row (slice 064 §3); an absent row reads as an empty map at revision 0. */
export interface StoredMap {
  player_id: string
  knowledge: MapKnowledge
  mapped_count: number
  revision: number
  /** Player of the alpha who has not seen the fog fall yet (slice 064 §13). */
  fog_notice: boolean
}

/** A settlement as a player last saw it (`map_sighting`). */
export interface MapSighting {
  player_id: string
  coordinates: Coordinates
  kind: 'city' | 'outpost'
  settlement_id: string
  owner_player_id: string
  city_name: string | null
  city_size: CitySize | null
  outpost_type: OutpostType | null
  seen_at: number
}

export interface PlayerContact {
  player_id: string
  other_player_id: string
  first_seen_at: number
  coordinates: Coordinates
}

export type {
  ReportMap,
  ReportMapContact,
  ReportMapSite,
} from '#core/world/fog/report'

/** A `contact` report (`report_contact`). */
export interface ReportContact {
  other_player_id: string | null
  coordinates: Coordinates
  kind: 'city' | 'outpost'
  faction_code: FactionCode
}

type Bounds = { min_x: number, max_x: number, min_y: number, max_y: number }

/** Map knowledge of slice 064: bitmaps, sightings, first contacts and report map blocks. */
export interface MapKnowledgeRepository {
  get(player_id: string): Promise<StoredMap>
  getMany(player_ids: string[]): Promise<StoredMap[]>
  /** `player_map.revision` per player (0 when absent): the terrain ETag. */
  listRevisions(player_ids: string[]): Promise<Map<string, number>>
  /** Reads the row `FOR UPDATE`, sets the bits and writes it back; `newly` are the indices that were unknown. */
  reveal(args: { player_id: string, indices: number[], at: number }): Promise<{ newly: number[], revision: number, mapped_count: number }>
  listSightings(args: { player_ids: string[], bounds?: Bounds }): Promise<MapSighting[]>
  /** Replaces the player's sightings on these cells by `rows` (a cell seen empty keeps none). */
  replaceSightingsAt(args: { player_id: string, cells: Coordinates[], rows: MapSighting[] }): Promise<void>
  /** Upsert keeping the latest `seen_at` (alliance copy). */
  upsertSightings(rows: MapSighting[]): Promise<void>
  /** Inserts the contacts not yet known; returns the inserted rows. */
  insertContacts(rows: PlayerContact[]): Promise<PlayerContact[]>
  listContactOtherIds(args: { player_id: string, other_player_ids: string[] }): Promise<Set<string>>
  saveReportMap(args: { report_id: string, map: ReportMap }): Promise<void>
  getReportMap(report_id: string): Promise<ReportMap | null>
  saveContactReport(args: { report_id: string, contact: ReportContact }): Promise<void>
  getContactReport(report_id: string): Promise<ReportContact | null>
}

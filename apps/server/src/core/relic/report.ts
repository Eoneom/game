import type { RelicCode } from '#core/journal/constant/arc'
import type { TroopCode } from '#core/troop/constant/code'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'

/** What a `relic` report tells (slice 050 « `relic` report »). */
export type RelicReportEvent =
  | 'rebuilt'
  | 'excavated'
  | 'stolen'
  | 'evacuated'
  | 'dispersed'
  | 'transferred'
  | 'awakened'
  | 'power_revealed'
  | 'world_effect'

export type RelicDispersalReason =
  | 'thief_cannot_hold'
  | 'no_city_left'
  | 'rebuild_city_captured'
  | 'admin'

export interface RelicReportCity {
  id: string
  name: string
  coordinates: Coordinates
}

/** `report_relic.metadata_json`. */
export interface ReportRelicMetadata {
  event: RelicReportEvent
  relic: { code: RelicCode, name: string }
  copy_index: number
  /** The city concerned: holding, rebuilding, captured or arrival city. */
  city: RelicReportCity | null
  from_city?: RelicReportCity | null
  to_city?: RelicReportCity | null
  /** Theft: the reader's side and the roll. */
  theft?: {
    role: 'thief' | 'victim'
    battle_report_id: string | null
    p_theft: number
    roll: number
    /** `true` when the defender had no other city (« Plus aucun refuge »). */
    no_refuge: boolean
  }
  reason?: RelicDispersalReason
  by?: 'world_effect' | 'study' | 'admin' | 'use' | 'trigger'
  power?: { id: string, name: string } | null
  /** What a power did when it fired. */
  effects?: {
    revealed_cells?: number
    sites_spawned?: number
    copies_awakened?: number
    resources?: Partial<Resource>
    troops_lost?: { code: TroopCode, count: number }[]
    world_event_triggered?: boolean
  }
}

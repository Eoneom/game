import type { RelicCode } from '@server-core/journal/constant/arc'
import type { TroopCode } from '@server-core/troop/constant/code'
import { Coordinates } from '../endpoints/shared/coordinates'
import { Resource } from '../endpoints/shared/resource'

export type ReportRelicEvent =
  | 'rebuilt'
  | 'excavated'
  | 'stolen'
  | 'evacuated'
  | 'dispersed'
  | 'transferred'
  | 'awakened'
  | 'power_revealed'
  | 'world_effect'

type ReportRelicCity = { id: string; name: string; coordinates: Coordinates }

/** `relic` report details (slice 050). */
export type ReportRelicMetadata = {
  event: ReportRelicEvent
  relic: { code: RelicCode; name: string }
  copy_index: number
  city: ReportRelicCity | null
  from_city?: ReportRelicCity | null
  to_city?: ReportRelicCity | null
  theft?: {
    role: 'thief' | 'victim'
    battle_report_id: string | null
    p_theft: number
    roll: number
    no_refuge: boolean
  }
  reason?: 'thief_cannot_hold' | 'no_city_left' | 'rebuild_city_captured' | 'admin'
  by?: 'world_effect' | 'study' | 'admin' | 'use' | 'trigger'
  power?: { id: string; name: string } | null
  effects?: {
    revealed_cells?: number
    sites_spawned?: number
    copies_awakened?: number
    resources?: Partial<Resource>
    troops_lost?: { code: TroopCode; count: number }[]
    world_event_triggered?: boolean
  }
}

/** One relic line of a battle report outcome (slice 050). */
export type ReportBattleRelic = {
  code: RelicCode
  name: string
  result: 'stolen' | 'evacuated' | 'dispersed'
  p_theft: number
  roll: number
}

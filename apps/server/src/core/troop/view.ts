/** What the reads send about troop upkeep (slice 077). Relative imports only: re-exported by the API client. */
import type { Coordinates } from '../world/value/coordinates'
import type { TroopCode } from './constant/code'

/**
 * The upkeep status of a Player (§3.1): `free` before `charge_from`; `fed` when production covers the Upkeep;
 * `deficit` when stocks pay the rest; `shortage` once it goes unpaid; `desertion` after 6 game hours of Shortage.
 */
export type UpkeepStatus = 'free' | 'fed' | 'deficit' | 'shortage' | 'desertion'

/** One city's Upkeep share. */
export interface UpkeepCityView {
  city_id: string
  name: string
  coordinates: Coordinates
  /** Mushroom per game hour this city pays. */
  share_per_hour: number
  refectory_level: number
}

/** `GET /troop/upkeep`. Rates are mushroom per game hour. */
export interface UpkeepView {
  status: UpkeepStatus
  /** When the Upkeep starts being charged (ms). */
  charge_from: number
  rate_per_hour: number
  /** Before every reduction. */
  raw_rate_per_hour: number
  en_ville_per_hour: number
  en_campagne_per_hour: number
  /** `ΣP`: gross mushroom production of the Player's cities per game hour. */
  mushroom_production_per_hour: number
  /** `U / ΣP`; 0 without production and upkeep, `null` when there is upkeep but no production. */
  share: number | null
  /** `ΣS / D` in game hours, only in deficit. */
  reserves_hours: number | null
  shortage_since: number | null
  /** When the first desertion can happen (ms), during a Shortage. */
  desertion_from: number | null
  /** Share of the stationed units lost per game hour at the last coverage, during Desertion. */
  desertion_rate_per_hour: number | null
  reductions: { rationing_level: number, field_rations_level: number }
  cities: UpkeepCityView[]
}

/** The four kinds of `upkeep` report (§7). */
export type UpkeepReportKind = 'low_reserves' | 'shortage' | 'desertion' | 'restored'

/** Units lost to Desertion on one place, by code. */
export interface DesertionLoss {
  code: TroopCode
  count: number
  coordinates: Coordinates
}

/** `report_upkeep.metadata_json`. Rates are mushroom per game hour. */
export interface ReportUpkeepMetadata {
  kind: UpkeepReportKind
  rate_per_hour: number
  mushroom_production_per_hour: number
  /** `U − ΣP`, 0 when production covers it. */
  deficit_per_hour: number
  /** Game hours of stock left, `null` outside a deficit. */
  reserves_hours: number | null
  shortage_since: number | null
  /** `shortage`: when the first desertion can happen. */
  desertion_from: number | null
  /** `desertion`: units lost over the period, per code and place. */
  losses: DesertionLoss[]
  /** `desertion`: coverage of each hungry hour of the period, 0 to 1. */
  coverages: number[]
  period_start: number | null
  period_end: number | null
  /** `desertion`: the share of stationed units lost per hour at the last coverage. */
  desertion_rate_per_hour: number | null
  /** `restored`: units lost over the whole Shortage. */
  total_deserted: number
}

/** `upkeep:updated` WebSocket payload. */
export interface UpkeepUpdatedPayload {
  status: UpkeepStatus
  rate_per_hour: number
  share: number | null
  /** Units that deserted at this tick, 0 otherwise. */
  deserted: number
  /** A radio line for this Player, or `null` for a plain refresh. */
  alert: 'charged' | 'low_reserves' | 'shortage' | 'desertion' | 'restored' | null
  report_id: string | null
  reserves_hours: number | null
}

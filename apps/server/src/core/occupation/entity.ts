import type { CombatStrategy } from '../combat/value/combat-strategy'
import type { TroopCode } from '../troop/constant/code'
import type { Coordinates } from '../world/value/coordinates'
import type {
  OccupationEndReason,
  OccupationLocationKind,
  OccupationPolicy,
  TributeStock,
} from './constant'

/**
 * One occupation (slice 070 §3): a hostile garrison holding a city or a permanent outpost. The place keeps its owner.
 * At most one open occupation per place (`ended_at` null). Relative imports only: read by the API client.
 */
export interface Occupation {
  id: string
  location_kind: OccupationLocationKind
  location_id: string
  cell_id: string
  coordinates: Coordinates
  owner_player_id: string
  occupier_player_id: string
  started_at: number
  /** 0–100, as of `resistance_at`. */
  resistance: number
  resistance_at: number
  policy: OccupationPolicy
  /** The garrison's strategy: the « Occuper » attack's, changeable by the occupier. */
  combat_strategy: CombatStrategy
  tribute: TributeStock
  /** Fraction of a combat unit sabotage still owes (carried over between ticks). */
  sabotage_carry: number
  /** Losses to sabotage since the last sabotage report, by unit. */
  sabotage_pending: Partial<Record<TroopCode, number>>
  sabotage_reported_at: number
  /** Resistance when the last sabotage report was written (trend). */
  sabotage_reported_resistance: number
  revolt_cooldown_until: number | null
  /** Tribute hauled away over the whole occupation (end report). */
  tribute_hauled: number
  /** The battle that started it (report link). */
  start_battle_id: string | null
  ended_at: number | null
  end_reason: OccupationEndReason | null
}

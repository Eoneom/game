import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'
import type {
  FieldPostKind,
  FieldPostResume,
  FieldPostStance,
} from '#core/troop/post/constant'

/**
 * A `field_post` row (slices 064 / 068): the player's stationary troops on `cell_id` are the post's troops. One per
 * player and cell; it holds one movement slot until it leaves or expires.
 */
export interface FieldPost {
  id: string
  player_id: string
  cell_id: string
  coordinates: Coordinates
  kind: FieldPostKind
  stance: FieldPostStance
  /** For `ambush` and `intercept` posts (slice 068); `null` otherwise. */
  combat_strategy: CombatStrategy | null
  /** The movement an `intercept` post waits for, and its expected entry time (slice 068 §6.3). */
  intercept_movement_id: string | null
  intercept_meet_at: number | null
  /** Cargo held by the post's carriers (slice 068); always empty for a reconnaissance. */
  cargo: Resource
  /** The halted movement's order, for « Reprendre » (slice 068 §4.1). */
  resume: FieldPostResume | null
  arrived_at: number
  expires_at: number
}

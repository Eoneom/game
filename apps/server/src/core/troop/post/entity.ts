import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'
import type {
  FieldPostKind,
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
  /** Cargo held by the post's carriers (slice 068); always empty for a reconnaissance. */
  cargo: Resource
  arrived_at: number
  expires_at: number
}

import type { ArrivalMap } from '#core/world/fog/report'
import type { FactionCode } from '#core/faction/constant/code'
import type {
  ArcId,
  ChainId,
} from '#core/journal/constant/arc'
import type { TroopCode } from '#core/troop/constant/code'
import type { TroopRole } from '#core/troop/constant/role'

/** What the player knows of the story, read before drawing an event or a lore fragment (slice 049). */
export interface StoryContext {
  faction_code: FactionCode
  owned_fragment_ids: ReadonlySet<string>
  /** Owned fragments per arc. */
  fragment_counts: Partial<Record<ArcId, number>>
  /** Last owned step per chain. */
  chain_steps: Partial<Record<ChainId, number>>
  /** Chains whose `chain_progress` is `completed`. */
  completed_chains: ReadonlySet<ChainId>
}

/** The expedition's troops at arrival, stored in `site_event.profile_json`. */
export interface TroopProfile {
  troops: { code: TroopCode, count: number }[]
  roles: Partial<Record<TroopRole, number>>
  /** Attack strength as in the spy estimate (`IntelService.estimateStrength`). */
  combat_attack: number
  /** With the faction logistics bonus on carriers. */
  transport_capacity: number
  /** What the arrival mapped (slice 064), for the report written at resolution. */
  arrival_map?: ArrivalMap
}

/**
 * A relic dig of a dig site event (slice 050 « Excavation »): claimed, no copy left, or blocked by the holding limits
 * (consolation outcome either way).
 */
export type RelicDigResult = 'claimed' | 'none_left' | 'blocked'

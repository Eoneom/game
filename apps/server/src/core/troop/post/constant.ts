/**
 * Field posts (slices 064 / 068): a player's troops kept on a field cell on purpose. Slice 064 makes reconnaissances
 * (`kind: 'reconnaissance'`, `stance: 'hold'`); slice 068 adds halts, ambushes and interceptions on the same row.
 * Relative imports only: re-exported by the API client.
 */
import type { CombatStrategy } from '../../combat/value/combat-strategy'
import type { Stance } from '../../expedition/constant/stance'
import type { Coordinates } from '../../world/value/coordinates'
import type { MovementAction } from '../constant/movement-action'

export type FieldPostKind = 'reconnaissance' | 'halt'

export type FieldPostStance = 'hold' | 'ambush' | 'intercept'

/**
 * The order a halted movement had (slice 068 §4.1), kept on its post for « Reprendre ». `origin` is the movement's
 * original origin, for reports and 024 retreats.
 */
export interface FieldPostResume {
  action: MovementAction
  destination: Coordinates
  combat_strategy: CombatStrategy | null
  site_id: string | null
  site_stance: Stance | null
  origin: Coordinates
}

/** Stay of every post (not scaled: a human delay), reset by « Prolonger » or a merging arrival. */
export const FIELD_POST_MAX_STAY_MS = 24 * 60 * 60 * 1000

/** An expedition launched on the post's own cell (its site), before game time scaling. */
export const FIELD_POST_LOCAL_EXPLORE_MS = 10 * 60 * 1000

/** Pause before a redirected movement sets off again (slice 068 §5), before game time scaling. No redirection limit. */
export const REDIRECT_REGROUP_MS = 30 * 1000

/** Delay of a movement that survives a field encounter (slice 068 §8.3), before game time scaling. */
export const FIELD_BATTLE_DELAY_MS = 5 * 60 * 1000

/** Effective Détection needed to see another player's ambush in sightings (slice 068 §7.3). */
export const AMBUSH_SIGHTING_DETECTION = 3

/** Vision of a post holding at least one scout-role unit; 0 (its own cell) otherwise (slice 068 §4.2). */
export const POST_SCOUT_VISION_RADIUS = 1

/** Stationing alerts about the same post owner are grouped in one unread report this long (game time, §4.4). */
export const TERRITORY_POST_GROUP_WINDOW_MS = 15 * 60 * 1000

/** Posts listed in one grouped stationing report at most (§4.4). */
export const TERRITORY_POST_GROUP_MAX = 20

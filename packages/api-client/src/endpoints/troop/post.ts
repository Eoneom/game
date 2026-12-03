import type { TroopCode } from '@server-core/troop/constant/code'
import type { Stance } from '@server-core/expedition/constant/stance'
import type { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import type {
  FieldPostKind,
  FieldPostResume,
  FieldPostStance,
} from '@server-core/troop/post/constant'
import type { Resource } from '../shared/resource'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'
import type { WorldSite } from '../world/sites'

/** A field post of the player (slices 064 / 068): a reconnaissance, a halt, an ambush or an interception waiting. */
export interface TroopPost {
  id: string
  kind: FieldPostKind
  stance: FieldPostStance
  coordinates: Coordinates
  troops: { code: TroopCode, count: number }[]
  /** What the post's carriers hold (slice 068). */
  cargo: Resource
  /** The halted order « Reprendre » sends again; `null` without one. */
  resume: FieldPostResume | null
  /** Strategy of an `ambush` or `intercept` post. */
  combat_strategy: CombatStrategy | null
  /** When the target of an `intercept` post is expected. */
  intercept: { meet_at: number } | null
  arrived_at: number
  /** The troops head home on their own at this time unless « Prolonger » is used. */
  expires_at: number
  /** The site visible to the player on the post's cell, if any. */
  site: WorldSite | null
  /** En vue radius around the post (1 with a scout, else 0: its own cell). */
  vision_radius: number
}

/** `GET /troop/post`. */
export interface TroopPostListDataResponse {
  posts: TroopPost[]
}

export type TroopPostListResponse = GenericResponse<TroopPostListDataResponse>

/** `POST /troop/post/:post_id/advance`: an explore from the post's cell, the whole stack by default. */
export interface TroopPostAdvanceRequest {
  post_id: string
  destination: Coordinates
  troops?: { code: TroopCode, count: number }[]
  site_stance?: Stance
}

/** `POST /troop/post/:post_id/return`: home to the chosen city or outpost, the nearest city by default. */
export interface TroopPostReturnRequest {
  post_id: string
  location_id?: string
}

export type TroopPostMovementResponse = GenericResponse<{ movement_id: string | null }>

/** `POST /troop/post/:post_id/resume`: « Reprendre » the halted order (slice 068 §4.3). */
export interface TroopPostResumeRequest {
  post_id: string
}

/** `POST /troop/post/:post_id/ambush`: « Embuscade » on or off (slice 068 §7.1). */
export interface TroopPostAmbushRequest {
  post_id: string
  enabled: boolean
  /** Required to turn the ambush on. */
  combat_strategy?: CombatStrategy
}

export type TroopPostAmbushResponse = GenericResponse<{ post: { id: string, stance: FieldPostStance, combat_strategy: CombatStrategy | null } }>

/** `POST /troop/post/:post_id/extend`. */
export interface TroopPostExtendRequest {
  post_id: string
}

export type TroopPostExtendResponse = GenericResponse<{ post: { id: string, expires_at: number } }>

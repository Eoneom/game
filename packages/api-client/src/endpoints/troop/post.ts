import type { TroopCode } from '@server-core/troop/constant/code'
import type { Stance } from '@server-core/expedition/constant/stance'
import type {
  FieldPostKind,
  FieldPostStance,
} from '@server-core/troop/post/constant'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'
import type { WorldSite } from '../world/sites'

/** A field post of the player (slices 064 / 068): a reconnaissance holding the cell. */
export interface TroopPost {
  id: string
  kind: FieldPostKind
  stance: FieldPostStance
  coordinates: Coordinates
  troops: { code: TroopCode, count: number }[]
  arrived_at: number
  /** The scouts head home on their own at this time unless « Prolonger » is used. */
  expires_at: number
  /** The site visible to the player on the post's cell, if any. */
  site: WorldSite | null
  /** En vue radius around the post (1 with a scout). */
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

/** `POST /troop/post/:post_id/extend`. */
export interface TroopPostExtendRequest {
  post_id: string
}

export type TroopPostExtendResponse = GenericResponse<{ post: { id: string, expires_at: number } }>

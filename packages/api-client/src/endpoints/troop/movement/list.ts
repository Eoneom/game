import { TroopCode } from '@server-core/troop/constant/code'
import { MovementAction } from '@server-core/troop/constant/movement-action'
import { MovementKind } from '@server-core/troop/constant/movement-kind'
import { GenericResponse } from '../../../response'
import { Coordinates } from '../../shared/coordinates'
import { Resource } from '../../shared/resource'
import type { SiteKind } from '@server-core/site/constant/type'

/** The site an expedition targets (slice 049). */
export interface MovementSite {
  id: string
  name: string
  kind: SiteKind
}

/** The site event of a waiting expedition (slice 049). */
export interface MovementSiteEvent {
  id: string
  status: 'pending' | 'resolved' | 'expired'
  expires_at: number
}

export interface TroopListMovementDataResponse {
  movements: {
    id: string
    action: MovementAction
    /** Movements page tab (slice 045): `convoy` for exchange convoys, `return` for trips home, else `outgoing`. */
    kind: MovementKind
    origin: Coordinates
    destination: Coordinates
    /** Turn points [x, y] of the route the movement follows, origin and destination included (slice 055); always sent. */
    path?: [number, number][]
    /** Departure time (ms), from `movement.started_at` (slice 044). */
    departure_at: number
    /** Arrival time (ms); the battle start while `battle_id` is set. */
    arrive_at: number
    /** Set while an arrived attack is in battle. */
    battle_id: string | null
    /** The resource route of a trip or of its carriers' return trip (slice 061). */
    route_id: string | null
    resources: Resource
    troops: {
      code: TroopCode
      count: number
    }[]
    /** Expedition target (slice 049). */
    site: MovementSite | null
    /** Set once the expedition reached its site; `pending` while it waits for a choice. */
    site_event: MovementSiteEvent | null
  }[]
}

export type TroopListMovementResponse = GenericResponse<TroopListMovementDataResponse>

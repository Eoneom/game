import { TroopCode } from '@server-core/troop/constant/code'
import { MovementAction } from '@server-core/troop/constant/movement-action'
import { MovementKind } from '@server-core/troop/constant/movement-kind'
import { GenericResponse } from '../../../response'
import { Coordinates } from '../../shared/coordinates'
import { Resource } from '../../shared/resource'
import type { SiteKind } from '@server-core/site/constant/type'
import type { MovementControlBlocker } from '@server-core/troop/movement/control'

/** « Halte » and « Modifier » availability (slice 068 §3.1). */
export interface MovementControls {
  can_halt: boolean
  can_redirect: boolean
  reason: MovementControlBlocker | null
}

/** Current leg fields (slice 068 §2.3). */
export interface MovementLegFields {
  /** When the current leg sets off: departure, end of a regrouping or of a field battle delay. */
  leg_departure_at: number
  /** Index of the leg's anchor cell in the stored path (0 for a new path); `path` starts at that cell. */
  leg_start_index: number
  /** Set while the troops wait on their anchor cell (regrouping, battle delay). */
  paused_until: number | null
  /** The movement an `intercept` hunts. */
  target_movement_id: string | null
  controls: MovementControls
}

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
  movements: (MovementLegFields & {
    id: string
    action: MovementAction
    /** Movements page tab (slice 045): `convoy` for exchange convoys, `return` for trips home, else `outgoing`. */
    kind: MovementKind
    origin: Coordinates
    destination: Coordinates
    /** Turn points [x, y] of the current leg, from its anchor cell to the destination (slices 055 / 068); always sent. */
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
  })[]
}

export type TroopListMovementResponse = GenericResponse<TroopListMovementDataResponse>

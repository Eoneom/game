import type { AttackMode } from '@server-core/occupation/constant'
import { TroopCode } from '@server-core/troop/constant/code'
import { MovementAction } from '@server-core/troop/constant/movement-action'
import { MovementKind } from '@server-core/troop/constant/movement-kind'
import { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import { GenericResponse } from '../../../response'
import { Coordinates } from '../../shared/coordinates'
import { Resource } from '../../shared/resource'
import type { MovementLegFields, MovementSite, MovementSiteEvent } from './list'

export interface TroopGetMovementRequest {
  movement_id: string
}

export interface TroopGetMovementDataResponse extends MovementLegFields {
  action: MovementAction
  /** Movements page tab (slice 045). */
  kind: MovementKind
  /** Attack strategy; `null` for every other action. */
  combat_strategy: CombatStrategy | null
  /** Slice 070: « Piller » or « Occuper » for an attack on a settlement; `null` otherwise (and for older attacks). */
  attack_mode?: AttackMode | null
  /** Set while an arrived attack movement is in battle; `arrive_at` is then the battle start. */
  battle_id: string | null
  /** The resource route of a trip or of its carriers' return trip (slice 061). */
  route_id: string | null
  origin: Coordinates
  destination: Coordinates
  /** Turn points [x, y] of the route the movement follows, origin and destination included (slice 055); always sent. */
  path?: [number, number][]
  /** Departure time (ms), from `movement.started_at` (slice 044). */
  departure_at: number
  arrive_at: number
  resources: Resource
  troops: {
    code: TroopCode
    count: number
  }[]
  /** Expedition target (slice 049). */
  site: MovementSite | null
  site_event: MovementSiteEvent | null
  /** The last cell entered and its path index (slice 068 §2.3). */
  current: { coordinates: Coordinates, index: number } | null
}

export type TroopGetMovementResponse = GenericResponse<TroopGetMovementDataResponse>

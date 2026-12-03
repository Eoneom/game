import { Coordinates, MovementAction, MovementKind, TroopIncomingMovement } from '@eoneom/api-client'

import { MovementItem } from '#types'
import { formatDuration } from '#helpers/duration'

/**
 * A movement on the map (slice 044): own movements, and incoming attacks once Détection reveals the origin. Drawn as a
 * token along its path since slice 057 (`#map/token`).
 */
export interface MapArrow {
  id: string
  source: 'own' | 'incoming'
  /** Style key: the action, `base` for return trips, `incoming` for attacks against the player. */
  style: MovementAction | 'incoming'
  origin: Coordinates
  destination: Coordinates
  departure_at: number
  arrive_at: number
  /** Arrived attack still in battle: the dot stays on the destination. */
  inBattle: boolean
  /** Expedition waiting at its site for a choice (slice 049): the dot stays on the destination, « Sur site ». */
  onSite?: boolean
  /** Turn points of the route it follows (slice 055): the token travels along it (slice 057). */
  path?: [number, number][]
}

/** Incoming attack at Détection 1: target ring and ETA only. */
export interface MapIncomingRing {
  id: string
  destination: Coordinates
  arrive_at: number
}

export const toMapArrows = ({
  own,
  incoming,
}: {
  own: MovementItem[]
  incoming: TroopIncomingMovement[]
}): { arrows: MapArrow[]; rings: MapIncomingRing[] } => {
  const arrows: MapArrow[] = own.map(movement => ({
    id: movement.id,
    source: 'own',
    style: movement.kind === MovementKind.RETURN ? MovementAction.BASE : movement.action,
    origin: movement.origin,
    destination: movement.destination,
    // Slice 068: the token waits on its anchor cell (regrouping, battle delay) and runs the current leg only.
    departure_at: movement.leg_departure_at ?? movement.departure_at,
    arrive_at: movement.arrive_at,
    inBattle: movement.battle_id !== null,
    onSite: movement.site_event?.status === 'pending',
    path: movement.path,
  }))
  const rings: MapIncomingRing[] = []
  for (const attack of incoming) {
    if (attack.origin && attack.departure_at !== undefined) {
      arrows.push({
        id: attack.id,
        source: 'incoming',
        style: 'incoming',
        origin: attack.origin,
        destination: attack.target.coordinates,
        departure_at: attack.departure_at,
        arrive_at: attack.arrive_at,
        inBattle: false,
        path: attack.path,
      })
    } else {
      rings.push({ id: attack.id, destination: attack.target.coordinates, arrive_at: attack.arrive_at })
    }
  }
  return { arrows, rings }
}

/** Countdown of a map token: « 12:04 », « 1:02:09 », « 2 j 04:12 » (the `clock` style, slice 067). */
export const formatCountdown = (seconds: number): string => formatDuration(seconds, 'clock')

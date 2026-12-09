import { Factory } from '#app/factory'
import {
  departureSpeed,
  durationOf,
} from '#app/command/troop/movement/speed'
import { loadPathKnowledge } from '#app/command/troop/movement/route'
import { loadMovementTimeline } from '#app/command/troop/movement/timeline'
import { isMovementVisibleTo } from '#app/query/world/sightings'
import { CombatError } from '#core/combat/error'
import {
  INTERCEPT_MAX_CANDIDATES,
  INTERCEPT_MAX_DISTANCE,
} from '#core/troop/interception/constant'
import { InterceptError } from '#core/troop/interception/error'
import {
  findMeetingCell,
  type MeetingCell,
} from '#core/troop/interception/meeting'
import type { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { MovementTimeline } from '#core/troop/movement/timeline'
import type { MapKnowledge } from '#core/world/fog/knowledge'
import { FIELD_POST_MAX_STAY_MS } from '#core/troop/post/constant'
import type { Coordinates } from '#core/world/value/coordinates'

const key = ({
  x, y,
}: Coordinates): string => `${x}:${y}`

/** The movement in flight, or `null` (arrived, gone). */
export async function findMovementInFlight(movement_id: string, at: number): Promise<MovementEntity | null> {
  try {
    const movement = await Factory.getRepository().movement.getById(movement_id)
    return movement.arrive_at !== null && movement.arrive_at > at ? movement : null
  } catch (err) {
    if ((err as Error).message === TroopError.MOVEMENT_NOT_FOUND) {
      return null
    }
    throw err
  }
}

/** Exchange convoys and their carriers (035) and hordes (053) are never intercepted nor ambushed (§6.1, §7.2). */
export const isProtectedMovement = (movement: Pick<MovementEntity, 'action' | 'exchange_trade_id' | 'world_event_id'>): boolean =>
  movement.action === MovementAction.EXCHANGE || movement.exchange_trade_id !== null || movement.world_event_id !== null

/**
 * The checks of an interception's target (§6.1): in flight and not in a battle (`intercept:target-not-found`),
 * visible to the sender now (`intercept:target-not-visible`, checked before anything that would reveal the
 * movement), hostile (`combat:same-faction-attack`) and not protected (`intercept:target-protected`).
 */
export async function resolveInterceptTarget({
  player_id,
  target_movement_id,
  at,
}: {
  player_id: string
  target_movement_id: string | null | undefined
  at: number
}): Promise<MovementEntity> {
  if (!target_movement_id) {
    throw new Error(InterceptError.TARGET_NOT_FOUND)
  }
  const repository = Factory.getRepository()
  const target = await findMovementInFlight(target_movement_id, at)
  if (!target || target.player_id === player_id) {
    throw new Error(InterceptError.TARGET_NOT_FOUND)
  }
  if (target.action === MovementAction.ATTACK && await repository.battle.getByMovementId(target.id)) {
    throw new Error(InterceptError.TARGET_NOT_FOUND)
  }
  if (!await isMovementVisibleTo({
    viewer_id: player_id,
    movement: target,
    at,
  })) {
    throw new Error(InterceptError.TARGET_NOT_VISIBLE)
  }
  const [
    sender,
    owner,
  ] = await Promise.all([
    repository.player.get(player_id),
    repository.player.get(target.player_id),
  ])
  if (sender.faction_code === owner.faction_code) {
    throw new Error(CombatError.SAME_FACTION_ATTACK)
  }
  if (isProtectedMovement(target)) {
    throw new Error(InterceptError.TARGET_PROTECTED)
  }
  return target
}

/**
 * Cells where a post of `player_id` could not stand among `cells` (§3.2): a settlement, or another player's stationary
 * troops. One read per kind over the cells' bounding box.
 */
async function blockedCells(player_id: string, cells: Coordinates[]): Promise<Set<string>> {
  const blocked = new Set<string>()
  if (cells.length === 0) {
    return blocked
  }
  const repository = Factory.getRepository()
  const bounds = {
    min_x: Math.min(...cells.map(cell => cell.x)),
    max_x: Math.max(...cells.map(cell => cell.x)),
    min_y: Math.min(...cells.map(cell => cell.y)),
    max_y: Math.max(...cells.map(cell => cell.y)),
  }
  const [
    cities,
    outposts,
    stacks,
  ] = await Promise.all([
    repository.city.listInBounds(bounds),
    repository.outpost.listInBounds(bounds),
    repository.troop.listFieldStacks(),
  ])
  for (const entry of [
    ...cities,
    ...outposts,
  ]) {
    blocked.add(key(entry.coordinates))
  }
  for (const troop of stacks) {
    if (troop.player_id !== player_id) {
      blocked.add(key(troop.coordinates))
    }
  }
  return blocked
}

export interface PlannedInterception {
  target: MovementEntity
  timeline: MovementTimeline
  meeting: MeetingCell
}

/**
 * The meeting cell of an interception (§6.2), recomputed on every call: the target's timeline, the interceptor's
 * speed from `origin` (every modifier of a departure; storm and mist per candidate) and one bounded Dijkstra
 * (`RoutePort.reach`, cached). `null` when the interceptor is too slow. The Dijkstra uses the interceptor's known
 * cells (slice 064), as the path to the meeting cell will.
 */
export async function planInterception({
  player_id,
  origin,
  troop_codes,
  target,
  at,
  known,
}: {
  player_id: string
  origin: Coordinates
  troop_codes: TroopCode[]
  target: MovementEntity
  at: number
  /** The interceptor's known cells, when the caller has already read them. */
  known?: MapKnowledge | null
}): Promise<PlannedInterception | null> {
  const known_cells = known !== undefined ? known : await loadPathKnowledge(player_id)
  const timeline = await loadMovementTimeline(target)
  const speed = await departureSpeed({
    player_id,
    origin,
    destination: target.destination,
    troop_codes,
  })
  const UNIT = 1_000_000
  const ms_per_cost = (cell: Coordinates) => durationOf({
    speed,
    troop_codes,
    distance: UNIT,
    origin,
    destination: cell,
    at,
  }) / UNIT
  const blocked = await blockedCells(player_id, timeline.remaining(at).map(entry => entry.cell))
  const meeting = await findMeetingCell({
    target: timeline,
    now: at,
    origin,
    ms_per_cost,
    reach: max_distance => Factory.getRoutePort().reach({
      origin,
      max_distance,
      known: known_cells,
    }),
    isFree: cell => !blocked.has(key(cell)),
    max_distance: INTERCEPT_MAX_DISTANCE,
    max_candidates: INTERCEPT_MAX_CANDIDATES,
    max_wait_ms: FIELD_POST_MAX_STAY_MS,
  })
  return meeting
    ? {
      target,
      timeline,
      meeting,
    }
    : null
}

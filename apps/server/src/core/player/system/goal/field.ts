import { SYSTEM_DEFENSE_THREAT_MULTIPLIER } from '#core/player/system/constants'
import { winningStrategy } from '#core/player/system/goal/battle'
import { armyPower } from '#core/player/system/goal/pacing'
import { gameHoursMs } from '#core/player/system/goal/roster'
import type {
  AiMoveTroops,
  AiTroops,
} from '#core/player/system/goal/type'
import type { SystemPlayerMemory } from '#core/player/system/memory'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import { RankingService } from '#core/ranking/service'
import type { TroopCode } from '#core/troop/constant/code'
import { TroopService } from '#core/troop/service'
import type { Coordinates } from '#core/world/value/coordinates'

/** Slice 068 §12.1: one interception evaluation per incoming attack at most this often (game minutes). */
const AI_INTERCEPT_EVALUATION_MINUTES = 15

/** Slice 068 §12.1: interceptions an AI keeps open at most. */
export const AI_MAX_OPEN_INTERCEPTIONS = 2

/** Slice 068 §12.1: the ambush goal looks at the map at most once per game hour. */
export const AI_AMBUSH_EVALUATION_HOURS = 1

/** Slice 068 §12.1: an ambush cell lies this many Manhattan steps from the target settlement. */
const AI_AMBUSH_MIN_STEPS = 3
const AI_AMBUSH_MAX_STEPS = 5

/** Reason of an ambush goal skipped by its hourly cadence: the memory keeps the previous evaluation time. */
export const AMBUSH_CADENCE_REASON = 'prochaine évaluation dans moins d\'une heure'

const manhattan = (left: Coordinates, right: Coordinates): number => Math.abs(left.x - right.x) + Math.abs(left.y - right.y)

const valueOf = (troops: AiMoveTroops): number => troops.reduce((sum, troop) => sum + RankingService.troopValue(troop), 0)

/** Idle combat units of a garrison as a move list. */
export function combatTroopsOf(garrison: AiTroops): AiMoveTroops {
  return Object.entries(garrison)
    .filter(([
      code,
      count,
    ]) => (count ?? 0) > 0 && TroopService.hasCombatUnit([ code as TroopCode ]))
    .map(([
      code,
      count,
    ]) => ({
      code: code as TroopCode,
      count: count ?? 0,
    }))
}

/**
 * The part of `combat` that may leave while what stays still holds against the strongest threat of 7 days × 1.2
 * (058's defense ratio), scaled down stack by stack; empty when nothing can leave.
 */
export function spareTroops({
  combat,
  strongest_threat_value,
}: {
  combat: AiMoveTroops
  strongest_threat_value: number
}): AiMoveTroops {
  const total = valueOf(combat)
  const keep = strongest_threat_value * SYSTEM_DEFENSE_THREAT_MULTIPLIER
  if (total <= keep || total <= 0) {
    return []
  }
  const share = keep > 0 ? (total - keep) / total : 1
  return combat
    .map(troop => ({
      code: troop.code,
      count: Math.floor(troop.count * share),
    }))
    .filter(troop => troop.count > 0)
}

/** Interceptions sent and still aimed at a movement in « Entrants ». */
export function openInterceptions(memory: SystemPlayerMemory, incoming_ids: ReadonlySet<string>): number {
  return memory.intercept_attempts.filter(attempt => attempt.sent && incoming_ids.has(attempt.movement_id)).length
}

/** The attack was not evaluated in the last 15 game minutes and no interception is already on its way. */
export function mayEvaluateInterception({
  memory,
  movement_id,
  now,
}: {
  memory: SystemPlayerMemory
  movement_id: string
  now: number
}): boolean {
  const since = now - gameHoursMs(AI_INTERCEPT_EVALUATION_MINUTES / 60)
  return !memory.intercept_attempts.some(attempt => attempt.movement_id === movement_id && (attempt.sent || attempt.at > since))
}

/**
 * A defensive interception (§12.1): the interceptor (attacker of the field battle) wins the simulation against the
 * attack's troops and its army power is at least `margin` × theirs. Returns the strategy, or `null`.
 */
export function interceptionStrategy({
  interceptor,
  attackers,
  margin,
}: {
  interceptor: AiMoveTroops
  attackers: AiMoveTroops
  margin: number
}): CombatStrategy | null {
  if (interceptor.length === 0 || attackers.length === 0) {
    return null
  }
  if (armyPower(interceptor) < margin * armyPower(attackers)) {
    return null
  }
  return winningStrategy({
    attackers: interceptor,
    defender_stacks: attackers,
  })
}

/**
 * The ambush cell on a recorded approach route (§12.1): counting back from the target settlement, the first cell 3 to
 * 5 Manhattan steps away from it that is free and passable.
 */
export function ambushCell({
  route,
  target,
  isFree,
}: {
  /** Origin → target, every cell. */
  route: readonly Coordinates[]
  target: Coordinates
  isFree: (cell: Coordinates) => boolean
}): Coordinates | null {
  for (let index = route.length - 1; index >= 0; index--) {
    const cell = route[index]
    const steps = manhattan(cell, target)
    if (steps >= AI_AMBUSH_MIN_STEPS && steps <= AI_AMBUSH_MAX_STEPS && isFree(cell)) {
      return cell
    }
  }
  return null
}

/** The ambush party: `share` of the city's combat units, never below what its defense ratio keeps. */
export function ambushParty({
  combat,
  share,
  strongest_threat_value,
}: {
  combat: AiMoveTroops
  share: number
  strongest_threat_value: number
}): AiMoveTroops {
  const spare = spareTroops({
    combat,
    strongest_threat_value,
  })
  return combat
    .map(troop => ({
      code: troop.code,
      count: Math.min(Math.floor(troop.count * share), spare.find(entry => entry.code === troop.code)?.count ?? 0),
    }))
    .filter(troop => troop.count > 0)
}

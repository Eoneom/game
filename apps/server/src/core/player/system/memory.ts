import type { Coordinates } from '#core/world/value/coordinates'

export type SystemPlayerMemoryCoordinates = {
  x: number
  y: number
}

/** One attack against the AI, kept 7 days (slice 058 §5). */
export type SystemPlayerThreatMemory = {
  movement_id: string
  attacker_player_id: string | null
  attacker_name: string | null
  origin: SystemPlayerMemoryCoordinates | null
  target: SystemPlayerMemoryCoordinates
  target_kind: 'city' | 'outpost' | 'field'
  target_id: string | null
  /** Resource value of the attacking troops (034 values), 0 when unknown. */
  strength: number
  arrive_at: number
  seen_at: number
  is_horde: boolean
}

/** An attacker of the last 7 days, summed from the threats (strike back, slice 058 §5). */
export type SystemPlayerAttackerMemory = {
  player_id: string
  name: string
  attacks: number
  last_at: number
  /** Took one of the AI's cities or outposts. */
  captured: boolean
}

export type SystemPlayerAbandonMemory = SystemPlayerMemoryCoordinates & {
  outpost_id: string
  reason: string
  at: number
}

/** One planner decision for the admin view: a committed step or a skipped attempt. */
export type SystemPlayerDecisionMemory = {
  at: number
  goal: string
  label: string
  result: 'success' | 'skipped'
  reason?: string
}

export type SystemPlayerGoalMemory = {
  code: string
  priority: number
  status: string
  reason: string
  next_step: string | null
  chain: { label: string, met: boolean, missing?: string }[]
}

export type SystemPlayerPacingMemory = {
  reference: {
    player_id: string
    name: string
    score: number
    cities: number
    building_levels: number
    army_power: number
  } | null
  cities: number
  outposts: number
  building_levels: number
  army_power: number
  computed_at: number
}

export type SystemPlayerCitySiteMemory = SystemPlayerMemoryCoordinates & {
  score: number
  reserved_at: number
}

/** The path of an attacker's latest incoming attack, seen from Détection 2 (slice 068 §12.1), kept 7 days. */
export type SystemPlayerApproachRouteMemory = {
  attacker_player_id: string
  /** Encoded path (`encodePath`), origin to target. */
  path: string
  target: SystemPlayerMemoryCoordinates
  at: number
}

/** An interception the AI evaluated or sent against one incoming attack (slice 068 §12.1). */
export type SystemPlayerInterceptAttemptMemory = {
  movement_id: string
  at: number
  sent: boolean
}

/** Cross-tick memory persisted per system-controlled player (`system_player_memory.memory_json`). */
export type SystemPlayerMemory = {
  failed_base_cells: SystemPlayerMemoryCoordinates[]
  failed_attack_targets: SystemPlayerMemoryCoordinates[]
  /** Consecutive ticks with `movement_used ≥ movement_limit − 1` (slice 028). */
  movement_saturated_ticks: number
  /** Last plan's goals (slice 058 §9). */
  goals: SystemPlayerGoalMemory[]
  /** Site chosen for the next city; outposts are not placed next to it. */
  reserved_city_site: SystemPlayerCitySiteMemory | null
  threats: SystemPlayerThreatMemory[]
  attackers: SystemPlayerAttackerMemory[]
  abandoned: SystemPlayerAbandonMemory[]
  /** The last 50 decisions, newest first. */
  decisions: SystemPlayerDecisionMemory[]
  pacing: SystemPlayerPacingMemory | null
  /** First time each own city / outpost was seen (founding time, outpost age). */
  city_seen_at: Record<string, number>
  outpost_seen_at: Record<string, number>
  /** Since when each permanent outpost has had no gatherer while gatherers were unlocked. */
  outpost_without_gatherer_since: Record<string, number>
  /** Spies sent and not yet reported: target cell and departure. */
  spy_requests: (SystemPlayerMemoryCoordinates & { at: number })[]
  /** Attacks launched: target cell and departure (raid cooldown). */
  raids: (SystemPlayerMemoryCoordinates & { at: number })[]
  /** Since when each resource has blocked the top goal (Bourse buys, slice 058 §4). */
  trade_blocked_since: Record<string, number>
  /** Slice 068 §12.1: attackers' approach routes, interception attempts, last ambush evaluation. */
  approach_routes: SystemPlayerApproachRouteMemory[]
  intercept_attempts: SystemPlayerInterceptAttemptMemory[]
  last_ambush_check_at: number | null
}

const SYSTEM_MEMORY_DECISION_LIMIT = 50

export const EMPTY_SYSTEM_PLAYER_MEMORY: SystemPlayerMemory = {
  failed_base_cells: [],
  failed_attack_targets: [],
  movement_saturated_ticks: 0,
  goals: [],
  reserved_city_site: null,
  threats: [],
  attackers: [],
  abandoned: [],
  decisions: [],
  pacing: null,
  city_seen_at: {},
  outpost_seen_at: {},
  outpost_without_gatherer_since: {},
  spy_requests: [],
  raids: [],
  trade_blocked_since: {},
  approach_routes: [],
  intercept_attempts: [],
  last_ambush_check_at: null,
}

function coordinatesKey(coords: SystemPlayerMemoryCoordinates): string {
  return `${coords.x},${coords.y}`
}

export function isCoordinatesBlocked(
  coords: Coordinates,
  blocked: readonly SystemPlayerMemoryCoordinates[],
): boolean {
  return blocked.some(cell => cell.x === coords.x && cell.y === coords.y)
}

export function appendFailedBaseCell(
  memory: SystemPlayerMemory,
  coords: Coordinates,
  max_entries = 32,
): SystemPlayerMemory {
  const key = coordinatesKey(coords)
  const without = memory.failed_base_cells.filter(cell => coordinatesKey(cell) !== key)
  return {
    ...memory,
    failed_base_cells: [
      {
        x: coords.x,
        y: coords.y,
      },
      ...without,
    ].slice(0, max_entries),
  }
}

export function appendFailedAttackTarget(
  memory: SystemPlayerMemory,
  coords: Coordinates,
  max_entries = 32,
): SystemPlayerMemory {
  const key = coordinatesKey(coords)
  const without = memory.failed_attack_targets.filter(cell => coordinatesKey(cell) !== key)
  return {
    ...memory,
    failed_attack_targets: [
      {
        x: coords.x,
        y: coords.y,
      },
      ...without,
    ].slice(0, max_entries),
  }
}

/** Newest first, capped at `SYSTEM_MEMORY_DECISION_LIMIT`. */
export function appendDecisions(
  memory: SystemPlayerMemory,
  decisions: SystemPlayerDecisionMemory[],
): SystemPlayerMemory {
  return {
    ...memory,
    decisions: [
      ...[ ...decisions ].reverse(),
      ...memory.decisions,
    ].slice(0, SYSTEM_MEMORY_DECISION_LIMIT),
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const isCoordinates = (value: unknown): value is SystemPlayerMemoryCoordinates => isRecord(value)
  && typeof value.x === 'number'
  && typeof value.y === 'number'

const arrayOf = <T>(value: unknown, guard: (entry: unknown) => entry is T): T[] => Array.isArray(value) ? value.filter(guard) : []

const numberRecord = (value: unknown): Record<string, number> => isRecord(value)
  ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === 'number'))
  : {}

/** Reads a stored memory row; unknown or missing fields fall back to the empty memory. */
export function parseSystemPlayerMemory(value: unknown): SystemPlayerMemory {
  if (!isRecord(value)) {
    return EMPTY_SYSTEM_PLAYER_MEMORY
  }
  return {
    failed_base_cells: arrayOf(value.failed_base_cells, isCoordinates).map(cell => ({
      x: cell.x,
      y: cell.y,
    })),
    failed_attack_targets: arrayOf(value.failed_attack_targets, isCoordinates).map(cell => ({
      x: cell.x,
      y: cell.y,
    })),
    movement_saturated_ticks: typeof value.movement_saturated_ticks === 'number' ? value.movement_saturated_ticks : 0,
    goals: arrayOf(value.goals, (entry): entry is SystemPlayerGoalMemory => isRecord(entry) && typeof entry.code === 'string'),
    reserved_city_site: isCoordinates(value.reserved_city_site)
      ? value.reserved_city_site as SystemPlayerCitySiteMemory
      : null,
    threats: arrayOf(value.threats, (entry): entry is SystemPlayerThreatMemory => isRecord(entry)
      && typeof entry.movement_id === 'string'
      && isCoordinates(entry.target)),
    attackers: arrayOf(value.attackers, (entry): entry is SystemPlayerAttackerMemory => isRecord(entry) && typeof entry.player_id === 'string'),
    abandoned: arrayOf(value.abandoned, (entry): entry is SystemPlayerAbandonMemory => isCoordinates(entry) && typeof (entry as Record<string, unknown>).outpost_id === 'string'),
    decisions: arrayOf(value.decisions, (entry): entry is SystemPlayerDecisionMemory => isRecord(entry) && typeof entry.label === 'string'),
    pacing: isRecord(value.pacing) && typeof value.pacing.computed_at === 'number'
      ? value.pacing as SystemPlayerPacingMemory
      : null,
    city_seen_at: numberRecord(value.city_seen_at),
    outpost_seen_at: numberRecord(value.outpost_seen_at),
    outpost_without_gatherer_since: numberRecord(value.outpost_without_gatherer_since),
    spy_requests: arrayOf(value.spy_requests, (entry): entry is SystemPlayerMemoryCoordinates & { at: number } => isCoordinates(entry)
      && typeof (entry as Record<string, unknown>).at === 'number'),
    raids: arrayOf(value.raids, (entry): entry is SystemPlayerMemoryCoordinates & { at: number } => isCoordinates(entry)
      && typeof (entry as Record<string, unknown>).at === 'number'),
    trade_blocked_since: numberRecord(value.trade_blocked_since),
    approach_routes: arrayOf(value.approach_routes, (entry): entry is SystemPlayerApproachRouteMemory => isRecord(entry)
      && typeof entry.attacker_player_id === 'string'
      && typeof entry.path === 'string'
      && isCoordinates(entry.target)
      && typeof entry.at === 'number'),
    intercept_attempts: arrayOf(value.intercept_attempts, (entry): entry is SystemPlayerInterceptAttemptMemory => isRecord(entry)
      && typeof entry.movement_id === 'string'
      && typeof entry.at === 'number'
      && typeof entry.sent === 'boolean'),
    last_ambush_check_at: typeof value.last_ambush_check_at === 'number' ? value.last_ambush_check_at : null,
  }
}

import {
  SYSTEM_ABANDON_NO_GATHERER_HOURS,
  SYSTEM_ABANDON_SCORE_RATIO,
  SYSTEM_OUTPOST_DEFENSIVE_FACTOR,
  SYSTEM_OUTPOST_FAR_FACTOR,
  SYSTEM_OUTPOST_NEAR_STEPS,
  SYSTEM_OUTPOST_ROAD_FACTOR,
  SYSTEM_OUTPOST_THREAT_FACTOR,
  SYSTEM_OUTPOST_THREAT_STEPS,
  SYSTEM_REACH_STEPS,
} from '#core/player/system/constants'
import type { AiDeficits } from '#core/player/system/goal/deficit'
import type {
  AiCell,
  AiKnownCell,
  AiOutpost,
} from '#core/player/system/goal/type'
import { gameHoursMs } from '#core/player/system/goal/roster'
import { isOutpostAllowedTerrain } from '#core/world/constant/terrain'
import { Terrain } from '#core/world/value/terrain'
import type { SystemPlayerMemoryCoordinates } from '#core/player/system/memory'

const DEFENSIVE_TERRAINS: ReadonlySet<Terrain> = new Set([
  Terrain.HILLS,
  Terrain.FOREST,
  Terrain.MOUNTAIN,
])

type GatherResource = 'plastic' | 'mushroom'

/** `1` up to 6 path steps, falling linearly to `0.3` at 25 steps, `0` beyond (slice 058 §2). */
export function outpostPathFactor(steps: number): number {
  if (steps <= SYSTEM_OUTPOST_NEAR_STEPS) {
    return 1
  }
  if (steps > SYSTEM_REACH_STEPS) {
    return 0
  }
  const progress = (steps - SYSTEM_OUTPOST_NEAR_STEPS) / (SYSTEM_REACH_STEPS - SYSTEM_OUTPOST_NEAR_STEPS)
  return 1 - (1 - SYSTEM_OUTPOST_FAR_FACTOR) * progress
}

/** `Σ need_r × coefficient_r` over plastic, mushroom, water and solar. */
function cellNeedValue(cell: AiCell, deficits: AiDeficits): number {
  return deficits.weights.plastic * cell.plastic
    + deficits.weights.mushroom * cell.mushroom
    + deficits.weights.water * cell.water
    + deficits.weights.solar * cell.solar
}

/** Outpost score of a cell: need value × path, road, defensive terrain and threat factors (§2). */
function outpostCellScore({
  cell,
  deficits,
}: {
  cell: Pick<AiKnownCell, keyof AiCell | 'steps' | 'road_near' | 'enemy_steps'>
  deficits: AiDeficits
}): number {
  const road = cell.road_near ? SYSTEM_OUTPOST_ROAD_FACTOR : 1
  const defensive = DEFENSIVE_TERRAINS.has(cell.terrain) ? SYSTEM_OUTPOST_DEFENSIVE_FACTOR : 1
  const threat = cell.enemy_steps !== null && cell.enemy_steps <= SYSTEM_OUTPOST_THREAT_STEPS ? SYSTEM_OUTPOST_THREAT_FACTOR : 1
  return cellNeedValue(cell, deficits) * outpostPathFactor(cell.steps) * road * defensive * threat
}

/** The resource the outpost's gatherer should collect: highest `need × coefficient` (plastic or mushroom). */
export function bestGatherResource(cell: AiCell, deficits: AiDeficits): GatherResource {
  return deficits.weights.mushroom * cell.mushroom > deficits.weights.plastic * cell.plastic ? 'mushroom' : 'plastic'
}

const chebyshev = (left: { x: number, y: number }, right: { x: number, y: number }): number => Math.max(Math.abs(left.x - right.x), Math.abs(left.y - right.y))

/**
 * Explored, outpost-allowed, unoccupied, not 8-adjacent to any settlement (016), within reach, not a public site,
 * not a blocked cell, not on or next to the reserved city site, not already targeted by a `base` movement.
 */
function isOutpostCandidate({
  cell,
  blocked,
  reserved_site,
  targeted,
}: {
  cell: AiKnownCell
  blocked: readonly SystemPlayerMemoryCoordinates[]
  reserved_site: SystemPlayerMemoryCoordinates | null
  targeted: ReadonlySet<string>
}): boolean {
  if (!cell.explored || cell.occupied || cell.adjacent_to_settlement || cell.public_site || cell.claimed_by_other) {
    return false
  }
  if (!isOutpostAllowedTerrain(cell.terrain) || cell.steps > SYSTEM_REACH_STEPS) {
    return false
  }
  if (targeted.has(`${cell.x},${cell.y}`) || blocked.some(entry => entry.x === cell.x && entry.y === cell.y)) {
    return false
  }
  if (reserved_site && chebyshev(cell, reserved_site) <= 1) {
    return false
  }
  return true
}

type ScoredCandidate = {
  cell: AiKnownCell
  score: number
  resource: GatherResource
}

/** Candidates best first; candidates next to a better one are kept (the base rule refuses them at claim time). */
export function rankOutpostCandidates({
  cells,
  deficits,
  blocked,
  reserved_site,
  targeted,
}: {
  cells: readonly AiKnownCell[]
  deficits: AiDeficits
  blocked: readonly SystemPlayerMemoryCoordinates[]
  reserved_site: SystemPlayerMemoryCoordinates | null
  targeted: ReadonlySet<string>
}): ScoredCandidate[] {
  return cells
    .filter(cell => isOutpostCandidate({
      cell,
      blocked,
      reserved_site,
      targeted,
    }))
    .map(cell => ({
      cell,
      score: outpostCellScore({
        cell,
        deficits,
      }),
      resource: bestGatherResource(cell, deficits),
    }))
    .filter(candidate => candidate.score > 0)
    .sort((left, right) => right.score - left.score || left.cell.x - right.cell.x || left.cell.y - right.cell.y)
}

/** Picks spread candidates: no two chosen cells 8-adjacent (both would be refused by the adjacency rule). */
export function spreadCandidates(candidates: readonly ScoredCandidate[], count: number): ScoredCandidate[] {
  const chosen: ScoredCandidate[] = []
  for (const candidate of candidates) {
    if (chosen.length >= count) {
      break
    }
    if (chosen.some(other => chebyshev(other.cell, candidate.cell) <= 1)) {
      continue
    }
    chosen.push(candidate)
  }
  return chosen
}

type AbandonDecision = {
  outpost_id: string
  reason: string
}

/**
 * At most one outpost to give up (§2): no gatherer for 48 game hours while gatherers were unlocked, or a score below
 * 40 % of the best open candidate when it is not the only source of its resource and the empire is at its outpost
 * target (otherwise claiming is enough).
 */
export function pickOutpostToAbandon({
  outposts,
  deficits,
  best_candidate_score,
  at_outpost_target,
  without_gatherer_since,
  gatherer_count,
  now,
}: {
  outposts: readonly AiOutpost[]
  deficits: AiDeficits
  best_candidate_score: number | null
  at_outpost_target: boolean
  without_gatherer_since: Readonly<Record<string, number>>
  /** Gatherers on (or travelling to) each outpost. */
  gatherer_count: (outpost: AiOutpost) => number
  now: number
}): AbandonDecision | null {
  const idle_limit = gameHoursMs(SYSTEM_ABANDON_NO_GATHERER_HOURS)
  const neglected = outposts
    .filter(outpost => gatherer_count(outpost) === 0)
    .filter(outpost => {
      const since = without_gatherer_since[outpost.id]
      return since !== undefined && now - since >= idle_limit
    })
    .sort((left, right) => (without_gatherer_since[left.id] ?? now) - (without_gatherer_since[right.id] ?? now))
  if (neglected[0]) {
    return {
      outpost_id: neglected[0].id,
      reason: 'sans collecteur depuis 48 h',
    }
  }
  if (!at_outpost_target || best_candidate_score === null || best_candidate_score <= 0) {
    return null
  }
  const scored = outposts.map(outpost => ({
    outpost,
    score: outpostCellScore({
      cell: {
        ...outpost.cell,
        steps: outpost.steps,
        road_near: outpost.road_near,
        enemy_steps: outpost.enemy_steps,
      },
      deficits,
    }),
    resource: bestGatherResource(outpost.cell, deficits),
  }))
  const sources = (resource: GatherResource) => scored.filter(entry => entry.resource === resource).length
  const poor = scored
    .filter(entry => entry.score < SYSTEM_ABANDON_SCORE_RATIO * best_candidate_score)
    .filter(entry => sources(entry.resource) > 1)
    // Young outposts get a day to prove themselves.
    .filter(entry => now - entry.outpost.seen_at >= gameHoursMs(12))
    .sort((left, right) => left.score - right.score)
  return poor[0]
    ? {
      outpost_id: poor[0].outpost.id,
      reason: 'score sous 40 % du meilleur emplacement',
    }
    : null
}

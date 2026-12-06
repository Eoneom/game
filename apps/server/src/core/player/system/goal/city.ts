import {
  SYSTEM_CITY_SITE_ENEMY_STEPS,
  SYSTEM_CITY_SITE_MAX_STEPS,
  SYSTEM_CITY_SITE_MIN_STEPS,
  SYSTEM_CITY_SITE_SOLAR_WEIGHT,
  SYSTEM_ESCORT_MIN_UNITS,
  SYSTEM_ESCORT_SHARE,
  SYSTEM_NEW_CITY_BUILD_ORDER,
  SYSTEM_NEW_CITY_HOURS,
} from '#core/player/system/constants'
import type { AiDeficits } from '#core/player/system/goal/deficit'
import type {
  AiCity,
  AiKnownCell,
  AiMoveTroops,
  AiTroops,
} from '#core/player/system/goal/type'
import { gameHoursMs } from '#core/player/system/goal/roster'
import { isLivableTerrain } from '#core/world/constant/terrain'
import type { BuildingCode } from '#core/building/constant/code'
import { isOutsideLevelCap } from '#core/building/constant/level-cap'
import { CombatRole } from '#core/troop/constant/combat-role'
import type { TroopCode } from '#core/troop/constant/code'
import { combatRoleFor } from '#core/combat/troop-combat'

const WATER_SOURCE_FACTOR = 1.2
const ROAD_ACCESS_FACTOR = 1.1

/** Explored livable cells 8–20 path steps from the cities, free, no known enemy within 8 steps (slice 058 §3). */
export function isCitySiteCandidate(cell: AiKnownCell): boolean {
  return cell.explored
    && !cell.occupied
    && !cell.adjacent_to_settlement
    && !cell.public_site
    // Slice 065: nobody but the owner settles on claimed land.
    && !cell.claimed_by_other
    && isLivableTerrain(cell.terrain)
    && cell.steps >= SYSTEM_CITY_SITE_MIN_STEPS
    && cell.steps <= SYSTEM_CITY_SITE_MAX_STEPS
    && (cell.enemy_steps === null || cell.enemy_steps > SYSTEM_CITY_SITE_ENEMY_STEPS)
}

/** Richness `plastic + mushroom + water + solar × 1.25` with the deficit weights, water source and road bonuses. */
function citySiteScore(cell: AiKnownCell, deficits: AiDeficits): number {
  const richness = cell.plastic * Math.max(1, deficits.weights.plastic)
    + cell.mushroom * Math.max(1, deficits.weights.mushroom)
    + cell.water
    + cell.solar * SYSTEM_CITY_SITE_SOLAR_WEIGHT
  return richness
    * (cell.water_near ? WATER_SOURCE_FACTOR : 1)
    * (cell.road_near ? ROAD_ACCESS_FACTOR : 1)
    // Slice 065: the city would claim only the free part of its diamond.
    * (cell.territory_share ?? 1)
}

export function pickCitySite(cells: readonly AiKnownCell[], deficits: AiDeficits): { cell: AiKnownCell, score: number } | null {
  let best: { cell: AiKnownCell, score: number } | null = null
  for (const cell of cells) {
    if (!isCitySiteCandidate(cell)) {
      continue
    }
    const score = citySiteScore(cell, deficits)
    if (!best || score > best.score || (score === best.score && (cell.x < best.cell.x || (cell.x === best.cell.x && cell.y < best.cell.y)))) {
      best = {
        cell,
        score,
      }
    }
  }
  return best
}

const combatUnits = (troops: AiTroops): number => Object.entries(troops)
  .filter(([ code ]) => combatRoleFor(code as TroopCode) === CombatRole.COMBAT)
  .reduce((sum, [
    , count 
  ]) => sum + (count ?? 0), 0)

/** Combat units escorting a founder: 30 % of the empire's idle combat units, at least 5 (§3). */
export function escortSize(idle_combat_units: number): number {
  return Math.max(SYSTEM_ESCORT_MIN_UNITS, Math.ceil(idle_combat_units * SYSTEM_ESCORT_SHARE))
}

/** The escort taken from one garrison, strongest stacks first; `null` when it cannot field `size` units. */
export function pickEscort(garrison: AiTroops, size: number): AiMoveTroops | null {
  if (combatUnits(garrison) < size) {
    return null
  }
  const stacks = Object.entries(garrison)
    .filter(([
      code,
      count 
    ]) => combatRoleFor(code as TroopCode) === CombatRole.COMBAT && (count ?? 0) > 0)
    .sort((left, right) => (right[1] ?? 0) - (left[1] ?? 0))
  const escort: AiMoveTroops = []
  let left = size
  for (const [
    code,
    count,
  ] of stacks) {
    if (left <= 0) {
      break
    }
    const taken = Math.min(left, count ?? 0)
    escort.push({
      code: code as TroopCode,
      count: taken,
    })
    left -= taken
  }
  return escort
}

/** A non-capital city younger than 72 game hours or below its build order follows it (§3). */
export function isGrowingCity(city: AiCity, now: number): boolean {
  if (city.is_capital) {
    return false
  }
  return now - city.founded_at < gameHoursMs(SYSTEM_NEW_CITY_HOURS) || nextBuildOrderItem(city) !== null
}

/** First build order entry the city (projected levels) has not reached. */
export function nextBuildOrderItem(city: Pick<AiCity, 'projected'>): { building: BuildingCode, level: number } | null {
  for (const item of SYSTEM_NEW_CITY_BUILD_ORDER) {
    if ((city.projected[item.building] ?? 0) < item.level) {
      return item
    }
  }
  return null
}

/**
 * Room and building slots of a city (slice 074): levels pending inside the cap take room, pending Enceinte and
 * Agrandissement levels do not. `building_queue_slots` ignores the room (constructions outside the cap),
 * `building_slots` stays within it.
 */
export function cityBuildingCapacity({
  maximum_building_levels,
  building_levels_used,
  running_code,
  queued_codes,
  queue_limit,
  queued_ahead,
}: {
  maximum_building_levels: number
  building_levels_used: number
  /** The building upgrading now, `null` when none. */
  running_code: BuildingCode | null
  queued_codes: BuildingCode[]
  queue_limit: number
  queued_ahead: number
}): { room: number, building_slots: number, building_queue_slots: number } {
  const pending_levels = [
    ...(running_code ? [ running_code ] : []),
    ...queued_codes,
  ].filter(code => !isOutsideLevelCap(code)).length
  const room = maximum_building_levels - building_levels_used - pending_levels
  const building_queue_slots = Math.max(0, (running_code ? 0 : 1) + Math.min(queued_ahead, queue_limit - queued_codes.length))
  return {
    room: Math.max(0, room),
    building_slots: Math.max(0, Math.min(room, building_queue_slots)),
    building_queue_slots,
  }
}

import { BuildingCode } from '#core/building/constant/code'
import type { SystemAiProfile } from '#core/player/system/ai-profile'
import {
  SYSTEM_ARMY_POWER_UNIT_VALUE,
  SYSTEM_PACING_EARLY_ARMY_RATIO,
  SYSTEM_PACING_EARLY_DAYS,
  SYSTEM_PACING_FALLBACK,
} from '#core/player/system/constants'
import type {
  AiPacingReference,
  AiPacingTargets,
} from '#core/player/system/goal/type'
import { RankingService } from '#core/ranking/service'
import { CombatRole } from '#core/troop/constant/combat-role'
import { TroopCode } from '#core/troop/constant/code'
import { combatRoleFor } from '#core/combat/troop-combat'
import { gameHoursMs } from '#core/player/system/goal/roster'

/**
 * Building levels the pacing counts (slice 074): every level but the Agrandissement's, which is not a building level.
 * A human's Agrandissement raises the targets through the ranking score only.
 */
export function pacingBuildingLevels(buildings: { code: BuildingCode, level: number }[]): number {
  return buildings.reduce((sum, building) => sum + (building.code === BuildingCode.CITY_EXTENSION ? 0 : building.level), 0)
}

/** Army power in « combat units »: resource value of combat troops / 2500 (slice 058 §7). */
export function armyPower(troops: { code: TroopCode, count: number }[]): number {
  const value = troops
    .filter(troop => troop.count > 0 && combatRoleFor(troop.code) === CombatRole.COMBAT)
    .reduce((sum, troop) => sum + RankingService.troopValue(troop), 0)
  return Math.round(value / SYSTEM_ARMY_POWER_UNIT_VALUE * 10) / 10
}

/** Outposts the AI aims for: `min(cap, 3 + 4 × cities)`. */
export function outpostTarget({
  cities,
  outpost_limit,
}: {
  cities: number
  outpost_limit: number
}): number {
  return Math.min(outpost_limit, 3 + 4 * cities)
}

/**
 * Targets from the strongest human (§7). Without a human the fixed early-game reference applies, growing to
 * 2 cities and 40 combat units of power by day 7 (the personality's city offset applies to a human reference only).
 */
export function pacingTargets({
  reference,
  profile,
  ai_cities,
  outpost_limit,
  city_limit,
  ai_age_ms,
  now,
}: {
  reference: AiPacingReference | null
  profile: SystemAiProfile
  ai_cities: number
  outpost_limit: number
  city_limit: number
  /** Time since the AI empire was created, real ms. */
  ai_age_ms: number
  now: number
}): AiPacingTargets {
  const age_days = ai_age_ms / gameHoursMs(24)
  const outposts = outpostTarget({
    cities: ai_cities,
    outpost_limit,
  })
  if (!reference) {
    const progress = Math.min(1, age_days / SYSTEM_PACING_FALLBACK.days)
    return {
      reference: null,
      // The second city from mid-way (day 3.5), so it stands by day 7.
      cities: Math.min(city_limit, Math.min(SYSTEM_PACING_FALLBACK.cities, 1 + Math.floor(progress * 2))),
      outposts,
      building_levels: Math.round(SYSTEM_PACING_FALLBACK.building_levels_start
        + (SYSTEM_PACING_FALLBACK.building_levels_day_7 - SYSTEM_PACING_FALLBACK.building_levels_start) * progress),
      army_power: Math.round(SYSTEM_PACING_FALLBACK.army_power * progress),
      computed_at: now,
    }
  }
  const army_ratio = age_days < SYSTEM_PACING_EARLY_DAYS ? SYSTEM_PACING_EARLY_ARMY_RATIO : profile.army_pacing_ratio
  return {
    reference,
    cities: Math.min(city_limit, Math.max(1, reference.cities + profile.city_target_offset)),
    outposts,
    building_levels: Math.round(reference.building_levels * profile.building_pacing_ratio),
    army_power: Math.round(reference.army_power * army_ratio * 10) / 10,
    computed_at: now,
  }
}


import type { FactionCode } from '#core/faction/constant/code'
import { RequirementService } from '#core/requirement/service'
import { BuildingCode } from '#core/building/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { troop_faction } from '#core/troop/constant/faction'
import {
  troop_role,
  TroopRole,
} from '#core/troop/constant/role'
import { gameTimeScale } from '#shared/game-time-scale'
import type { AiTroops } from '#core/player/system/goal/type'

/** One unit type per economic role and the combat units by tier, for one faction. */
export type AiRoster = {
  scout: TroopCode | null
  founder: TroopCode | null
  carrier: TroopCode | null
  cultivator: TroopCode | null
  salvager: TroopCode | null
  /** Combat units, lowest cloning factory requirement first. */
  combat: TroopCode[]
}

const factoryLevelOf = (code: TroopCode): number => RequirementService.getTroopRequirement({ troop_code: code })
  .buildings.find(requirement => requirement.code === BuildingCode.CLONING_FACTORY)?.level ?? 0

export function rosterFor(faction_code: FactionCode): AiRoster {
  const codes = Object.values(TroopCode).filter(code => troop_faction[code] === faction_code)
  const first = (role: TroopRole) => codes.find(code => troop_role[code] === role) ?? null
  return {
    scout: first(TroopRole.SCOUT),
    founder: first(TroopRole.FOUNDER),
    carrier: first(TroopRole.CARRIER),
    cultivator: first(TroopRole.CULTIVATOR),
    salvager: first(TroopRole.SALVAGER),
    combat: codes
      .filter(code => troop_role[code] === TroopRole.COMBAT)
      .sort((left, right) => factoryLevelOf(left) - factoryLevelOf(right)),
  }
}

export const countOf = (troops: AiTroops, code: TroopCode | null): number => code ? troops[code] ?? 0 : 0

export function addTroops(left: AiTroops, right: AiTroops): AiTroops {
  const sum: AiTroops = { ...left }
  for (const [
    code,
    count,
  ] of Object.entries(right)) {
    const key = code as TroopCode
    sum[key] = (sum[key] ?? 0) + (count ?? 0)
  }
  return sum
}

/** Game hours → real milliseconds (thresholds of slice 058 are in game time). */
export const gameHoursMs = (hours: number): number => hours * 3_600_000 / gameTimeScale

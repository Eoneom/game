import { BuildingCode } from '#core/building/constant/code'
import { PricingService } from '#core/pricing/service'
import { TechnologyCode } from '#core/technology/constant/code'
import type { TroopCode } from '#core/troop/constant/code'
import { CombatRole } from '#core/troop/constant/combat-role'
import { combatRoleFor } from '#core/combat/troop-combat'
import {
  isTroopUnlocked,
  type ChainLevels,
} from '#core/player/system/goal/chain'
import type {
  AiCity,
  AiState,
  AiTroops,
} from '#core/player/system/goal/type'
import type { Resource } from '#shared/resource'

/** Wanted share of each combat tier among the unlocked ones (lowest tier first). */
const TIER_SHARES = [
  0.4,
  0.3,
  0.2,
  0.1,
]

export function troopUnitCost(city: AiCity, state: AiState, code: TroopCode, count = 1): Resource {
  return PricingService.getTroopCost({
    code,
    count,
    cloning_factory_level: city.levels[BuildingCode.CLONING_FACTORY] ?? 0,
    replication_catalyst_level: state.technologies[TechnologyCode.REPLICATION_CATALYST] ?? 0,
  }).resource
}

/** How many units the budget pays for, capped by `max`. */
export function affordableUnits(budget: Resource, unit_cost: Resource, max: number): number {
  const fit = (key: keyof Resource) => unit_cost[key] > 0 ? Math.floor(budget[key] / unit_cost[key]) : Number.POSITIVE_INFINITY
  return Math.max(0, Math.min(max, fit('plastic'), fit('mushroom'), fit('plasma'), fit('water')))
}

export const combatUnitCount = (troops: AiTroops): number => Object.entries(troops)
  .filter(([ code ]) => combatRoleFor(code as TroopCode) === CombatRole.COMBAT)
  .reduce((sum, [
    , count 
  ]) => sum + (count ?? 0), 0)

/**
 * The combat unit to recruit next: among the unlocked tiers, the one furthest below its wanted share of the army
 * (40 / 30 / 20 / 10 % from the lowest tier), so the army keeps a mix of classes.
 */
export function pickCombatUnit({
  combat_roster,
  levels,
  army,
}: {
  combat_roster: readonly TroopCode[]
  levels: ChainLevels
  /** Every own combat unit of the empire by code. */
  army: AiTroops
}): TroopCode | null {
  const unlocked = combat_roster.filter(code => isTroopUnlocked(code, levels))
  if (unlocked.length === 0) {
    return null
  }
  const shares = unlocked.map((_, index) => TIER_SHARES[combat_roster.indexOf(unlocked[index])] ?? 0.1)
  const share_total = shares.reduce((sum, share) => sum + share, 0)
  const total = unlocked.reduce((sum, code) => sum + (army[code] ?? 0), 0)
  let best: TroopCode | null = null
  let best_gap = -Infinity
  unlocked.forEach((code, index) => {
    const wanted = shares[index] / share_total
    const actual = total > 0 ? (army[code] ?? 0) / total : 0
    const gap = wanted - actual
    if (gap > best_gap) {
      best_gap = gap
      best = code
    }
  })
  return best
}

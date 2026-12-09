import { RankingService } from '#core/ranking/service'
import { combatRoleFor } from '#core/combat/troop-combat'
import {
  AI_REFECTORY_UPKEEP_SHARE,
  AI_RATIONING_UPKEEP_SHARE,
  AI_UPKEEP_DISBAND_TARGET,
  AI_UPKEEP_SHARE_MAX,
  SYSTEM_ARMY_POWER_UNIT_VALUE,
  SYSTEM_DEFICIT_WEIGHT_MAX,
  SYSTEM_DEFICIT_WEIGHT_MIN,
} from '#core/player/system/constants'
import type {
  AiCandidateStep,
  AiCity,
  AiState,
  AiTroops,
  AiUpkeep,
} from '#core/player/system/goal/type'
import type { TroopCode } from '#core/troop/constant/code'
import { CombatRole } from '#core/troop/constant/combat-role'
import { TechnologyCode } from '#core/technology/constant/code'
import {
  TROOP_UPKEEP,
  TROOP_UPKEEP_RATE,
} from '#core/troop/constant/upkeep'

/** Raw upkeep of one « combat unit » of army power: 1 % of 2,500 per game hour. */
const RAW_UPKEEP_PER_POWER = SYSTEM_ARMY_POWER_UNIT_VALUE * TROOP_UPKEEP_RATE

/** `U / ΣP`: 0 without upkeep, `Infinity` with upkeep and no production. */
export function aiUpkeepShare(upkeep: AiUpkeep | undefined): number {
  if (!upkeep || upkeep.rate_per_hour <= 0) {
    return 0
  }
  return upkeep.mushroom_production_per_hour > 0 ? upkeep.rate_per_hour / upkeep.mushroom_production_per_hour : Number.POSITIVE_INFINITY
}

/** No recruitment from `deficit` on (slice 077 §6). */
export function recruitBlockedByUpkeep(upkeep: AiUpkeep | undefined): boolean {
  return upkeep?.status === 'deficit' || upkeep?.status === 'shortage' || upkeep?.status === 'desertion'
}

/** Effective upkeep of one power unit: the raw 25/h scaled by the empire's reductions (`U / U_raw`). */
function upkeepPerPower(upkeep: AiUpkeep): number {
  const ratio = upkeep.raw_rate_per_hour > 0 ? upkeep.rate_per_hour / upkeep.raw_rate_per_hour : 1
  return RAW_UPKEEP_PER_POWER * ratio
}

/**
 * `affordable` (§6): the army power whose upkeep would reach 50 % of the cities' mushroom production, from the army
 * the AI has now and the upkeep headroom left. `Infinity` without upkeep data (before the first tick, tests).
 */
export function affordableArmyPower(state: Pick<AiState, 'army_power' | 'upkeep'>): number {
  const upkeep = state.upkeep
  if (!upkeep) {
    return Number.POSITIVE_INFINITY
  }
  const headroom = AI_UPKEEP_SHARE_MAX * upkeep.mushroom_production_per_hour - upkeep.rate_per_hour
  return Math.max(0, Math.round((state.army_power + headroom / upkeepPerPower(upkeep)) * 10) / 10)
}

/**
 * The Réfectoire's economy weight (§6): from the minimum at 20 % of mushroom production to the maximum at 50 %, like a
 * producer under deficit. 0 up to 20 %: no Réfectoire step.
 */
export function refectoryWeight(upkeep: AiUpkeep | undefined): number {
  const share = aiUpkeepShare(upkeep)
  if (share <= AI_REFECTORY_UPKEEP_SHARE) {
    return 0
  }
  const ratio = Math.min(1, (share - AI_REFECTORY_UPKEEP_SHARE) / (AI_UPKEEP_SHARE_MAX - AI_REFECTORY_UPKEEP_SHARE))
  return SYSTEM_DEFICIT_WEIGHT_MIN + (SYSTEM_DEFICIT_WEIGHT_MAX - SYSTEM_DEFICIT_WEIGHT_MIN) * ratio
}

/** The city holding the largest garrison (ties: the first listed), where the Réfectoire goes. */
export function refectoryCity(state: Pick<AiState, 'cities'>): AiCity | null {
  let best: AiCity | null = null
  for (const city of state.cities) {
    if (!best || garrisonSize(city.garrison) > garrisonSize(best.garrison)) {
      best = city
    }
  }
  return best
}

/** Rationnement level the AI aims for once upkeep weighs more than 15 % of mushroom production. */
const AI_RATIONING_LEVEL = 3

/** The economy research order, with Rationnement after Agronomie 5 above 15 % of mushroom production (§6). */
export function aiResearchOrder(
  order: readonly { technology: TechnologyCode, level: number }[],
  upkeep: AiUpkeep | undefined,
): readonly { technology: TechnologyCode, level: number }[] {
  if (aiUpkeepShare(upkeep) <= AI_RATIONING_UPKEEP_SHARE) {
    return order
  }
  const agronomy = order.findIndex(entry => entry.technology === TechnologyCode.AGRONOMY && entry.level >= 5)
  const at = agronomy < 0 ? order.length : agronomy + 1
  return [
    ...order.slice(0, at),
    {
      technology: TechnologyCode.RATIONING,
      level: AI_RATIONING_LEVEL,
    },
    ...order.slice(at),
  ]
}

/** Power per upkeep of a combat code: what one unit brings for what it eats. */
const powerPerUpkeep = (code: TroopCode): number => RankingService.troopValue({
  code,
  count: 1,
}) / SYSTEM_ARMY_POWER_UNIT_VALUE / TROOP_UPKEEP[code]

/**
 * In `shortage` (and `desertion`) the AI disbands its combat units with the lowest power per upkeep first, from its city
 * garrisons, down to 90 % of `affordable` (§6). One `disband` step per city and code.
 */
export function disbandSteps(state: Pick<AiState, 'army_power' | 'upkeep' | 'cities'>): AiCandidateStep[] {
  const upkeep = state.upkeep
  if (!upkeep || (upkeep.status !== 'shortage' && upkeep.status !== 'desertion')) {
    return []
  }
  const target = AI_UPKEEP_DISBAND_TARGET * affordableArmyPower(state)
  let excess = state.army_power - target
  if (excess <= 0) {
    return []
  }
  const stacks = state.cities.flatMap(city => (Object.entries(city.garrison) as [TroopCode, number | undefined][])
    .filter(([
      code,
      count,
    ]) => (count ?? 0) > 0 && combatRoleFor(code) === CombatRole.COMBAT)
    .map(([
      code,
      count,
    ]) => ({
      city,
      code,
      count: count ?? 0,
    })))
    .sort((a, b) => powerPerUpkeep(a.code) - powerPerUpkeep(b.code) || a.code.localeCompare(b.code))
  const steps: AiCandidateStep[] = []
  for (const stack of stacks) {
    if (excess <= 0) {
      break
    }
    const unit_power = RankingService.troopValue({
      code: stack.code,
      count: 1,
    }) / SYSTEM_ARMY_POWER_UNIT_VALUE
    const count = Math.min(stack.count, Math.ceil(excess / unit_power))
    excess -= count * unit_power
    steps.push({
      step: {
        kind: 'disband',
        city_id: stack.city.id,
        troop: stack.code,
        count,
      },
      queue: { kind: 'instant' },
      uses_troops: {
        cell_id: stack.city.cell.id,
        troops: [
          {
            code: stack.code,
            count,
          },
        ],
      },
      label: `démobiliser ${count} × [u:${stack.code}] · ${stack.city.name} (entretien)`,
    })
  }
  return steps
}

/** Total units of a garrison, for the city holding the largest one. */
const garrisonSize = (garrison: AiTroops): number => Object.values(garrison).reduce<number>((sum, count) => sum + (count ?? 0), 0)

import type { BattleStack } from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { DefenseCode } from '#core/defense/constant/code'
import { defense_characteristics } from '#core/defense/constant/characteristic'
import {
  isRequirementMet,
  type ChainLevels,
} from '#core/player/system/goal/chain'
import {
  simulatedDefenderModifiers,
  winningStrategy,
} from '#core/player/system/goal/battle'
import {
  SYSTEM_DEFENSE_THREAT_MULTIPLIER,
  SYSTEM_THREAT_MEMORY_DAYS,
} from '#core/player/system/constants'
import type { SystemPlayerThreatMemory } from '#core/player/system/memory'
import { gameHoursMs } from '#core/player/system/goal/roster'
import { RequirementService } from '#core/requirement/service'
import type { FactionCode } from '#core/faction/constant/code'
import type { TroopCode } from '#core/troop/constant/code'
import type { Resource } from '#shared/resource'

/** Share of the city stock the AI may spend on one fortification batch (016, kept). */
const SYSTEM_DEFENSE_STOCK_SHARE = 0.5

/** Minefields built per batch once the rampart / turret mix is in place (016, kept). */
const SYSTEM_MINEFIELD_BATCH = 10

type SystemDefenseBuild = {
  code: DefenseCode
  count: number
}

function meetsDefenseRequirement(defense_code: DefenseCode, levels: ChainLevels): boolean {
  return isRequirementMet(RequirementService.getDefenseRequirement({ defense_code }), levels)
}

function affordableCount({
  stock,
  unit_cost,
}: {
  stock: Resource
  unit_cost: Resource
}): number {
  const budget = (key: keyof Resource): number => unit_cost[key] > 0
    ? Math.floor((stock[key] * SYSTEM_DEFENSE_STOCK_SHARE) / unit_cost[key])
    : Number.POSITIVE_INFINITY
  return Math.max(0, Math.min(budget('plastic'), budget('mushroom'), budget('plasma'), budget('water')))
}

/**
 * One city's fortification batch (029 policy, kept by slice 058): fill up to `fill_ratio` of the defense capacity
 * with ramparts and turrets in a 1 : 1 point ratio, then minefields when capacity is left and the city was attacked
 * recently. Plasma batteries and shields are not built.
 */
export function planSystemDefenseBuild({
  capacity,
  queued_points,
  defenses,
  fill_ratio,
  attacked_recently,
  levels,
  stock,
  unit_costs,
}: {
  capacity: number
  queued_points: number
  defenses: { code: DefenseCode, count: number }[]
  fill_ratio: number
  attacked_recently: boolean
  levels: ChainLevels
  stock: Resource
  unit_costs: Partial<Record<DefenseCode, Resource>>
}): SystemDefenseBuild | null {
  const points_of = (code: DefenseCode): number => {
    const count = defenses.find(defense => defense.code === code)?.count ?? 0
    return count * defense_characteristics[code].points
  }
  const used_points = defenses.reduce((sum, defense) => sum + defense.count * defense_characteristics[defense.code].points, 0)
  const free_points = capacity - used_points - queued_points
  if (free_points <= 0) {
    return null
  }

  const target_points = Math.floor(capacity * fill_ratio)
  const share_points = target_points / 2
  const mix_points = points_of(DefenseCode.RAMPART) + points_of(DefenseCode.TURRET) + queued_points

  const candidates: { code: DefenseCode, deficit_points: number }[] = []
  if (mix_points < target_points) {
    candidates.push(
      {
        code: DefenseCode.RAMPART,
        deficit_points: share_points - points_of(DefenseCode.RAMPART),
      },
      {
        code: DefenseCode.TURRET,
        deficit_points: share_points - points_of(DefenseCode.TURRET),
      },
    )
  } else if (attacked_recently) {
    candidates.push({
      code: DefenseCode.MINEFIELD,
      deficit_points: Math.min(free_points, SYSTEM_MINEFIELD_BATCH * defense_characteristics[DefenseCode.MINEFIELD].points),
    })
  }

  const sorted = candidates
    .filter(candidate => candidate.deficit_points > 0 && meetsDefenseRequirement(candidate.code, levels))
    .sort((a, b) => b.deficit_points - a.deficit_points)

  for (const candidate of sorted) {
    const unit_cost = unit_costs[candidate.code]
    if (!unit_cost) {
      continue
    }
    const points = defense_characteristics[candidate.code].points
    const room_points = candidate.code === DefenseCode.MINEFIELD
      ? free_points
      : Math.min(free_points, target_points - mix_points)
    const count = Math.min(
      Math.ceil(candidate.deficit_points / points),
      Math.floor(room_points / points),
      affordableCount({
        stock,
        unit_cost,
      }),
    )
    if (count >= 1) {
      return {
        code: candidate.code,
        count,
      }
    }
  }

  return null
}

/** Attacks of the last 7 game days, newest first. */
export function recentThreats(threats: readonly SystemPlayerThreatMemory[], now: number): SystemPlayerThreatMemory[] {
  const since = now - gameHoursMs(24 * SYSTEM_THREAT_MEMORY_DAYS)
  return threats.filter(threat => threat.seen_at >= since).sort((left, right) => right.seen_at - left.seen_at)
}

/**
 * Defense fill target (slice 058 §5): the strongest attack of 7 days (or the strongest army nearby) × 1.2, in defense
 * points at the rampart's value per point, capped by the capacity; the profile's base ratio without threats.
 */
export function defenseFillRatio({
  base_ratio,
  capacity,
  strongest_threat_value,
  value_per_point,
}: {
  base_ratio: number
  capacity: number
  strongest_threat_value: number
  value_per_point: number
}): number {
  if (capacity <= 0 || strongest_threat_value <= 0 || value_per_point <= 0) {
    return base_ratio
  }
  const needed_points = strongest_threat_value * SYSTEM_DEFENSE_THREAT_MULTIPLIER / value_per_point
  return Math.max(base_ratio, Math.min(1, needed_points / capacity))
}

type AttackReaction = 'hold' | 'intercept' | 'recall' | 'reinforce' | 'evacuate' | 'accept'

/**
 * What to do against one incoming attack (§5, slice 068 §12.1), from a simulation with what the AI knows: hold when
 * the garrison (plus defenses) of a city wins, intercept when an interception was found worth sending, hold an
 * outpost whose garrison wins, recall an own attack that gets back in time and turns the battle, reinforce when
 * another city's troops arrive in time and turn the battle, evacuate when the garrison can still leave, otherwise
 * accept the loss.
 */
export function reactToAttack({
  attackers,
  garrison,
  defenses,
  target_kind,
  faction_code,
  reinforcement,
  can_evacuate,
  can_intercept = false,
  recall = null,
}: {
  attackers: { code: TroopCode, count: number }[]
  garrison: { code: TroopCode, count: number }[]
  defenses: { code: DefenseCode, count: number }[]
  target_kind: 'city' | 'outpost' | 'field'
  faction_code: FactionCode
  /** Troops of another own location that arrive before the attack, if any. */
  reinforcement: { code: TroopCode, count: number }[] | null
  can_evacuate: boolean
  /** Slice 068: an interception that wins the field battle with the profile's margin is available. */
  can_intercept?: boolean
  /** Slice 068: the troops of an own attack from this city that would be back before the attack. */
  recall?: { code: TroopCode, count: number }[] | null
}): AttackReaction {
  const kind = target_kind === 'city' ? BattleTargetKind.CITY : target_kind === 'outpost' ? BattleTargetKind.OUTPOST : BattleTargetKind.FIELD
  const defender_modifiers = simulatedDefenderModifiers({
    target_kind: kind,
    defender_faction_code: faction_code,
  })
  const defenderStacks = (troops: { code: TroopCode, count: number }[]): BattleStack[] => [
    ...troops.filter(troop => troop.count > 0),
    ...(target_kind === 'city'
      ? defenses.filter(defense => defense.count > 0).map(defense => ({
        kind: 'defense' as const,
        code: defense.code,
        count: defense.count,
      }))
      : []),
  ]
  const attacker_wins = (troops: { code: TroopCode, count: number }[]) => attackers.length > 0 && winningStrategy({
    attackers,
    defender_stacks: defenderStacks(troops),
    defender_modifiers,
  }) !== null
  const holds = !attacker_wins(garrison)
  if (holds && target_kind === 'city') {
    return 'hold'
  }
  if (can_intercept) {
    return 'intercept'
  }
  if (holds) {
    return 'hold'
  }
  if (recall && recall.length > 0 && target_kind === 'city' && !attacker_wins([
    ...garrison,
    ...recall,
  ])) {
    return 'recall'
  }
  if (reinforcement && reinforcement.length > 0 && !attacker_wins([
    ...garrison,
    ...reinforcement,
  ])) {
    return 'reinforce'
  }
  return can_evacuate ? 'evacuate' : 'accept'
}

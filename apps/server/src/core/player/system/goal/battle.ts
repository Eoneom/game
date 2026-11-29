import { CombatService } from '#core/combat/combat-service'
import {
  combatRoleFor,
  combatTroopClassFor,
  lifeContribution,
} from '#core/combat/troop-combat'
import {
  type BattleStack,
  type CombatModifiers,
  isDefenseStack,
  isTroopStack,
  NEUTRAL_COMBAT_MODIFIERS,
} from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { CombatTroopClass } from '#core/combat/value/combat-troop-class'
import { DefenseService } from '#core/defense/service'
import type { FactionCode } from '#core/faction/constant/code'
import { FactionService } from '#core/faction/service'
import { CombatRole } from '#core/troop/constant/combat-role'
import type { TroopCode } from '#core/troop/constant/code'

/** Attacker strategy from the defender's composition: `opening_strike` vs war machines, `balanced` vs disruptors. */
export function pickAttackerStrategyForDefender(defender_stacks: BattleStack[]): CombatStrategy {
  const class_counts = new Map<CombatTroopClass, number>()
  for (const stack of defender_stacks) {
    if (stack.count <= 0 || isDefenseStack(stack) || combatRoleFor(stack.code) !== CombatRole.COMBAT) {
      continue
    }
    const combat_class = combatTroopClassFor(stack.code)
    if (!combat_class) {
      continue
    }
    class_counts.set(combat_class, (class_counts.get(combat_class) ?? 0) + stack.count)
  }
  const war_machine = class_counts.get(CombatTroopClass.WAR_MACHINE) ?? 0
  const disruptor = class_counts.get(CombatTroopClass.DISRUPTOR) ?? 0
  const legionnaire = class_counts.get(CombatTroopClass.LEGIONNAIRE) ?? 0
  const interceptor = class_counts.get(CombatTroopClass.INTERCEPTOR) ?? 0
  if (war_machine >= disruptor && war_machine >= legionnaire && war_machine >= interceptor) {
    return CombatStrategy.OPENING_STRIKE
  }
  if (disruptor >= legionnaire && disruptor >= interceptor) {
    return CombatStrategy.BALANCED
  }
  return CombatStrategy.HOLD_THE_LINE
}

/** `siege_assault` is considered when defense points exceed this share of the defender's combat troop life pool (029). */
const SYSTEM_SIEGE_ASSAULT_DEFENSE_SHARE = 0.3

/**
 * Siege when the target's defense points exceed 30 % of its combat troops' life pool
 * (any defense point counts when the city has no combat troops).
 */
export function shouldConsiderSiegeAssault(defender_stacks: BattleStack[]): boolean {
  const defense_points = DefenseService.getTotalPoints(defender_stacks.filter(isDefenseStack))
  if (defense_points <= 0) {
    return false
  }
  const combat_life = defender_stacks
    .filter(isTroopStack)
    .filter(stack => stack.count > 0 && combatRoleFor(stack.code) === CombatRole.COMBAT)
    .reduce((sum, stack) => sum + lifeContribution({
      code: stack.code,
      count: stack.count
    }), 0)
  return defense_points > combat_life * SYSTEM_SIEGE_ASSAULT_DEFENSE_SHARE
}

/** Strategies the AI simulates for a target, preferred first. */
export function attackStrategyCandidates(defender_stacks: BattleStack[]): CombatStrategy[] {
  const default_strategy = pickAttackerStrategyForDefender(defender_stacks)
  return shouldConsiderSiegeAssault(defender_stacks)
    ? [
      CombatStrategy.SIEGE_ASSAULT,
      default_strategy
    ]
    : [ default_strategy ]
}

/**
 * Simulates with the target's defenses included (city plasma unknown: batteries fire freely) and, for a city
 * target, the owner's garrison bonus (slice 037). The defender plays the strategy picked from its composition.
 */
export function simulateAttackCommit({
  move_troops,
  defender_stacks,
  attacker_strategy,
  defender_modifiers,
}: {
  move_troops: { code: TroopCode, count: number }[]
  defender_stacks: BattleStack[]
  attacker_strategy: CombatStrategy
  defender_modifiers?: CombatModifiers
}): BattleWinner | null {
  const result = CombatService.simulateBattle({
    attacker_stacks: move_troops,
    defender_stacks,
    attacker_strategy,
    defender_strategy: pickAttackerStrategyForDefender(defender_stacks),
    ...(defender_modifiers ? { defender_modifiers } : {}),
  })
  return result.winner
}

/** Neutral defender modifiers with the garrison bonus of a city target's owner (slice 037); `undefined` when neutral. */
export function simulatedDefenderModifiers({
  target_kind,
  defender_faction_code,
}: {
  target_kind: BattleTargetKind
  defender_faction_code: FactionCode
}): CombatModifiers | undefined {
  if (target_kind !== BattleTargetKind.CITY) {
    return undefined
  }
  const garrison = FactionService.getGarrisonLifeMultiplier(defender_faction_code)
  return garrison !== 1
    ? {
      ...NEUTRAL_COMBAT_MODIFIERS,
      garrison,
    }
    : undefined
}

/** The first strategy the attacker wins with, `null` when the simulation says it loses. */
export function winningStrategy({
  attackers,
  defender_stacks,
  defender_modifiers,
}: {
  attackers: { code: TroopCode, count: number }[]
  defender_stacks: BattleStack[]
  defender_modifiers?: CombatModifiers
}): CombatStrategy | null {
  if (defender_stacks.every(stack => stack.count <= 0)) {
    return pickAttackerStrategyForDefender(defender_stacks)
  }
  return attackStrategyCandidates(defender_stacks).find(strategy => simulateAttackCommit({
    move_troops: attackers,
    defender_stacks,
    attacker_strategy: strategy,
    defender_modifiers,
  }) === BattleWinner.ATTACKER) ?? null
}

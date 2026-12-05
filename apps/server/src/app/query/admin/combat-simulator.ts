import { simulateCombat } from '#command/combat/simulate'
import type {
  AdminCombatSimulatorResultStackWire,
  AdminCombatSimulatorView,
} from '#core/combat/simulator-view'
import {
  BattleStack,
  CombatModifiers,
  DefenseBattleStack,
  isDefenseStack,
  isMilitiaStack,
} from '#core/combat/type/battle-stack'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { TechnologyService } from '#core/technology/service'
import { TERRAIN_DEFENSE_MULTIPLIER } from '#core/world/constant/terrain'
import { Terrain } from '#core/world/value/terrain'

/** Arsenal levels of one side (slice 027); Fortification applies to the defender's defenses (slice 029). */
export interface CombatSimulatorTechnologyLevels {
  ballistic_alloys: number
  organic_plating: number
  fortification: number
}

/** A parsed `POST /admin/combat-simulator` body: the handler has checked every field. */
export interface CombatSimulatorInput {
  attacker_stacks: BattleStack[]
  defender_stacks: BattleStack[]
  /** City defenses joining the defender (slice 029). */
  defender_defense_stacks: DefenseBattleStack[]
  attacker_strategy: CombatStrategy
  defender_strategy: CombatStrategy
  attacker_technology_levels: CombatSimulatorTechnologyLevels
  defender_technology_levels: CombatSimulatorTechnologyLevels
  /** Militia units of each side (slice 070); 0 = none. */
  attacker_militia: number
  defender_militia: number
  /** Battle cell terrain (slice 055 §7): the defender's troop multiplier; `null` = neutral. */
  terrain: Terrain | null
  /** City plasma for plasma batteries; omitted = unlimited (slice 029). */
  defender_city_plasma?: number
}

/** The combat modifiers of one side's levels: Arsenal, plus Fortification when above 0. */
const combatModifiers = ({
  ballistic_alloys,
  organic_plating,
  fortification,
}: CombatSimulatorTechnologyLevels): CombatModifiers => {
  const modifiers = TechnologyService.getCombatModifiers({
    ballistic_alloys_level: ballistic_alloys,
    organic_plating_level: organic_plating,
  })
  return fortification > 0
    ? {
      ...modifiers,
      fortification: TechnologyService.getFortificationMultiplier({ fortification_level: fortification }),
    }
    : modifiers
}

const militiaStacks = (count: number): BattleStack[] => count > 0
  ? [ {
    kind: 'militia',
    count,
  } ]
  : []

function toWireStacks(stacks: BattleStack[]): AdminCombatSimulatorResultStackWire[] {
  return stacks.map((s): AdminCombatSimulatorResultStackWire => {
    if (isMilitiaStack(s)) {
      return {
        militia: true,
        count: s.count,
      }
    }
    return isDefenseStack(s)
      ? {
        defense_code: s.code,
        count: s.count,
      }
      : {
        troop_code: s.code,
        count: s.count,
      }
  })
}

function winnerWire(winner: BattleWinner | null): AdminCombatSimulatorView['winner'] {
  if (winner === null) {
    return null
  }
  return winner
}

/**
 * The admin combat simulator (slices 027, 029, 055, 070): builds each side's modifiers (Arsenal, Fortification, the
 * terrain multiplier of the defender), runs the battle and answers it round by round. Moved out of the handler in
 * slice 073.
 */
export function simulateAdminCombat(input: CombatSimulatorInput): AdminCombatSimulatorView {
  const terrain_multiplier = input.terrain ? TERRAIN_DEFENSE_MULTIPLIER[input.terrain] : 1
  const defender_modifiers = combatModifiers(input.defender_technology_levels)
  const result = simulateCombat({
    attacker_stacks: [
      ...input.attacker_stacks,
      ...militiaStacks(input.attacker_militia),
    ],
    defender_stacks: [
      ...input.defender_stacks,
      ...input.defender_defense_stacks,
      ...militiaStacks(input.defender_militia),
    ],
    attacker_strategy: input.attacker_strategy,
    defender_strategy: input.defender_strategy,
    attacker_modifiers: combatModifiers(input.attacker_technology_levels),
    defender_modifiers: terrain_multiplier !== 1
      ? {
        ...defender_modifiers,
        terrain: terrain_multiplier,
      }
      : defender_modifiers,
    ...(input.defender_city_plasma !== undefined ? { defender_plasma: input.defender_city_plasma } : {}),
  })

  return {
    winner: winnerWire(result.winner),
    round_summaries: result.round_summaries.map(summary => ({
      round: summary.round,
      attacker_attack_pool: summary.attacker_attack_pool,
      defender_attack_pool: summary.defender_attack_pool,
      attacker_life_pool: summary.attacker_life_pool,
      defender_life_pool: summary.defender_life_pool,
      attacker_losses: toWireStacks(summary.attacker_losses),
      defender_losses: toWireStacks(summary.defender_losses),
      ...(summary.defender_plasma_spent !== undefined ? { defender_plasma_spent: summary.defender_plasma_spent } : {}),
      ...(summary.shield_reduction !== undefined ? { shield_reduction: summary.shield_reduction } : {}),
      ...(summary.spore_reduction !== undefined ? { spore_reduction: summary.spore_reduction } : {}),
      ...(summary.barbed_wire_reduction !== undefined ? { barbed_wire_reduction: summary.barbed_wire_reduction } : {}),
      ...(summary.decoy_absorbed !== undefined ? { decoy_absorbed: summary.decoy_absorbed } : {}),
      ...(summary.railgun_doubled !== undefined ? { railgun_doubled: summary.railgun_doubled } : {}),
    })),
    final_attacker_stacks: toWireStacks(result.final_attacker_stacks),
    final_defender_stacks: toWireStacks(result.final_defender_stacks),
  }
}

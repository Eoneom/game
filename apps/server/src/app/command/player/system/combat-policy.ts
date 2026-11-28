import { RelicModifiers } from '#core/relic/modifiers'
import { AppService } from '#app/service'
import { simulateCombat } from '#app/command/combat/simulate'
import { resolveAttackTarget } from '#app/command/troop/movement/attack-target'
import { CityListQuery } from '#query/city/list'
import { CityGetQuery } from '#query/city/get'
import { OutpostListQuery } from '#query/outpost/list'
import { TroopListQuery } from '#query/troop/list'
import {
  getWorldViewportForOrigin,
  type SystemTickContext,
} from '#app/query/player/system/system-tick-context'
import { Factory } from '#adapter/factory'
import {
  combatRoleFor,
  combatTroopClassFor,
  countCombatStacks,
  lifeContribution,
} from '#core/combat/troop-combat'
import {
  BattleStack,
  CombatModifiers,
  isDefenseStack,
  isTroopStack,
  NEUTRAL_COMBAT_MODIFIERS,
} from '#core/combat/type/battle-stack'
import { DefenseService } from '#core/defense/service'
import { CombatRole } from '#core/troop/constant/combat-role'
import { TroopCode } from '#core/troop/constant/code'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { CombatTroopClass } from '#core/combat/value/combat-troop-class'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { FactionCode } from '#core/faction/constant/code'
import { FactionService } from '#core/faction/service'
import { TroopEntity } from '#core/troop/entity'
import { CellEntity } from '#core/world/cell/entity'
import { Coordinates } from '#core/world/value/coordinates'
import {
  isCoordinatesBlocked,
  type SystemPlayerMemoryCoordinates,
} from '#core/player/system/memory'
import {
  accumulateCombatArmyCounts,
  emptySystemCombatArmyCounts,
  isSystemCombatArmyReady,
  type SystemCombatArmyCounts,
} from '#command/player/system/troops'

export type { SystemCombatArmyCounts } from '#command/player/system/troops'
export {
  accumulateCombatArmyCounts,
  emptySystemCombatArmyCounts,
  isSystemCombatArmyReady,
} from '#command/player/system/troops'

export async function loadEmpireCombatArmyCounts(player_id: string): Promise<SystemCombatArmyCounts> {
  const counts = emptySystemCombatArmyCounts()
  const [
    { cities },
    { outposts },
  ] = await Promise.all([
    new CityListQuery().run({ player_id }),
    new OutpostListQuery().run({ player_id }),
  ])

  for (const city of cities) {
    const { troops } = await new TroopListQuery().run({
      player_id,
      location: {
        type: 'city',
        city_id: city.id,
      },
    })
    accumulateCombatArmyCounts(counts, troops)
  }

  for (const outpost of outposts) {
    const { troops } = await new TroopListQuery().run({
      player_id,
      location: {
        type: 'outpost',
        outpost_id: outpost.id,
      },
    })
    accumulateCombatArmyCounts(counts, troops)
  }

  return counts
}

function cellResourceScore(cell: CellEntity): number {
  return cell.resource_coefficient.plastic
    + cell.resource_coefficient.mushroom
    + cell.resource_coefficient.plasma * 2
}

export function scoreAttackTarget({
  target_kind,
  cell,
  defender_combat_count,
  defender_faction_code,
  human_target_score_bonus = 0,
  relic_aggression_bonus = 0,
}: {
  target_kind: BattleTargetKind
  cell: CellEntity
  defender_combat_count: number
  defender_faction_code?: FactionCode
  human_target_score_bonus?: number
  /** Relic `system_aggression` of the defender for this AI's faction (slice 050): cities only. */
  relic_aggression_bonus?: number
}): number {
  const kind_bonus = target_kind === BattleTargetKind.CITY
    ? 1000
    : target_kind === BattleTargetKind.OUTPOST
      ? 650
      : 200
  // Human targets first (slice 036): players of any playable faction, whatever it is.
  const faction_bonus = defender_faction_code !== undefined && FactionService.isPlayable(defender_faction_code)
    ? human_target_score_bonus
    : 0
  const relic_bonus = target_kind === BattleTargetKind.CITY ? relic_aggression_bonus : 0
  return kind_bonus + faction_bonus + relic_bonus + cellResourceScore(cell) * 12 - defender_combat_count * 8
}

export function combatStacksForAttack(troops: TroopEntity[]): { code: TroopCode; count: number }[] {
  return troops
    .filter(troop => troop.count > 0 && combatRoleFor(troop.code) === CombatRole.COMBAT)
    .map(troop => ({
      code: troop.code,
      count: troop.count,
    }))
}

export function pickAttackerStrategyForDefender(
  defender_stacks: BattleStack[],
): CombatStrategy {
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

/** `siege_assault` is considered when defense points exceed this share of the defender's combat troop life pool (slice 029). */
export const SYSTEM_SIEGE_ASSAULT_DEFENSE_SHARE = 0.3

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
 * target, the owner's garrison bonus (slice 037).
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
  const defender_strategy = pickAttackerStrategyForDefender(defender_stacks)
  const result = simulateCombat({
    attacker_stacks: move_troops,
    defender_stacks,
    attacker_strategy,
    defender_strategy,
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

type AttackCandidate = {
  origin: Coordinates
  destination: Coordinates
  score: number
  move_troops: { code: TroopCode; count: number }[]
  combat_strategy: CombatStrategy
}

async function defenderCombatStacksOnCell({
  cell_id,
  attacker_player_id,
  defender_player_id,
  city_id,
}: {
  cell_id: string
  attacker_player_id: string
  defender_player_id: string
  /** City target: its defenses join the defender (slice 029). */
  city_id: string | null
}): Promise<BattleStack[]> {
  const repository = Factory.getRepository()
  const stacks = await repository.troop.listAllInCell({ cell_id })
  const troops: BattleStack[] = stacks
    .filter(troop => troop.player_id !== attacker_player_id && troop.count > 0 && troop.movement_id === null)
    // Other owners' stacks (reinforcements) carry their `player_id`, so the garrison bonus skips them (slice 037).
    .map(troop => troop.player_id === defender_player_id
      ? {
        code: troop.code,
        count: troop.count,
      }
      : {
        code: troop.code,
        count: troop.count,
        player_id: troop.player_id,
      })
  if (!city_id) {
    return troops
  }
  const defenses = await repository.defense.listByCity({ city_id })
  return [
    ...troops,
    ...defenses
      .filter(defense => defense.count > 0)
      .map(defense => ({
        kind: 'defense' as const,
        code: defense.code,
        count: defense.count,
      })),
  ]
}

export async function pickSystemAttack({
  player_id,
  attacker_faction_code,
  army_counts,
  blocked_targets = [],
  human_target_score_bonus = 0,
  tick_context,
}: {
  player_id: string
  attacker_faction_code: FactionCode
  army_counts: SystemCombatArmyCounts
  blocked_targets?: readonly SystemPlayerMemoryCoordinates[]
  human_target_score_bonus?: number
  tick_context?: SystemTickContext
}): Promise<AttackCandidate | null> {
  if (!isSystemCombatArmyReady(army_counts)) {
    return null
  }

  const { cities } = await new CityListQuery().run({ player_id })
  const { outposts, cells: outpost_cells } = await new OutpostListQuery().run({ player_id })

  const origins: {
    coordinates: Coordinates
    location: { type: 'city', city_id: string } | { type: 'outpost', outpost_id: string }
  }[] = []

  for (const city of cities) {
    const details = await new CityGetQuery().run({
      city_id: city.id,
      player_id,
    })
    origins.push({
      coordinates: details.cell.coordinates,
      location: {
        type: 'city',
        city_id: city.id,
      },
    })
  }

  outposts.forEach((outpost, index) => {
    const cell = outpost_cells[index]
    if (!cell) {
      return
    }
    origins.push({
      coordinates: cell.coordinates,
      location: {
        type: 'outpost',
        outpost_id: outpost.id,
      },
    })
  })

  let best: AttackCandidate | null = null

  for (const origin of origins) {
    const { troops } = await new TroopListQuery().run({
      player_id,
      location: origin.location,
    })
    const move_troops = combatStacksForAttack(troops)
    if (move_troops.length === 0) {
      continue
    }

    const viewport = await getWorldViewportForOrigin({
      player_id,
      origin: origin.coordinates,
      context: tick_context,
    })

    for (const cell of viewport.cells) {
      if (cell.coordinates.x === origin.coordinates.x && cell.coordinates.y === origin.coordinates.y) {
        continue
      }
      if (isCoordinatesBlocked(cell.coordinates, blocked_targets)) {
        continue
      }

      try {
        const target = await resolveAttackTarget({
          attacker_player_id: player_id,
          attacker_faction_code,
          destination: cell.coordinates,
        })
        const defender_stacks = await defenderCombatStacksOnCell({
          cell_id: target.destination_cell_id,
          attacker_player_id: player_id,
          defender_player_id: target.defender_player_id,
          city_id: target.target_kind === BattleTargetKind.CITY ? target.target_id : null,
        })
        const defender_modifiers = simulatedDefenderModifiers({
          target_kind: target.target_kind,
          defender_faction_code: target.defender_faction_code,
        })
        const defender_combat_count = countCombatStacks(defender_stacks)
        const combat_strategy = attackStrategyCandidates(defender_stacks).find(strategy => simulateAttackCommit({
          move_troops,
          defender_stacks,
          attacker_strategy: strategy,
          defender_modifiers,
        }) === BattleWinner.ATTACKER)
        if (!combat_strategy) {
          continue
        }
        const relic_aggression_bonus = target.target_kind === BattleTargetKind.CITY
          ? RelicModifiers.systemAggression(await AppService.getRelicEffects({ player_id: target.defender_player_id }), attacker_faction_code)
          : 0
        const score = scoreAttackTarget({
          target_kind: target.target_kind,
          cell,
          defender_combat_count,
          defender_faction_code: target.defender_faction_code,
          human_target_score_bonus,
          relic_aggression_bonus,
        })
        if (!best || score > best.score) {
          best = {
            origin: origin.coordinates,
            destination: cell.coordinates,
            score,
            move_troops,
            combat_strategy,
          }
        }
      } catch {
        continue
      }
    }
  }

  return best
}

export const SYSTEM_ATTACK_COMBAT_STRATEGY = CombatStrategy.OPENING_STRIKE

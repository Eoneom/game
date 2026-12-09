import type { ReportBattleRelic } from '#core/relic/type'
import type { Terrain } from '#core/world/value/terrain'
import {
  BattleCasualtyLine,
  BattleRoundSummary,
  CombatModifiers,
} from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { Wreckage } from '#core/wreckage/type'
import { Resource } from '#shared/resource'
import type { BattleContext } from '#core/combat/entity/battle'
import type {
  AttackMode,
  OccupationEndReason,
  OccupationRefusal,
} from '#core/occupation/constant'

/** Wreckage block of a battle report (slice 048), per perspective; absent on older reports. */
export type ReportBattleWreckage = {
  /** This battle's wreckage (all perspectives). */
  created: Wreckage
  /** What the reader's side hauled; zeros for the loser and for reinforcements. */
  hauled: Wreckage
  hauled_to: 'location' | 'return_trip' | null
  /** Part of the haul that did not fit in the stock and went back to the cell. */
  returned_overflow: Wreckage
  /** Total left on the cell after the haul (all perspectives). */
  left: Wreckage
  /** Attacker perspective: the carriers' return trip with loot and haul, when one left. */
  return_movement_id?: string | null
}

export type ReportBattleOutcome = {
  occupied: boolean
  destroyed_temp_outpost: boolean
  loot_applied: boolean
  attacker_retreated: boolean
  /** Defender perspective only: defense units that grew back after the battle (mycelium walls, slice 036). */
  regrown_defenses?: { code: DefenseCode; count: number }[]
  /** Battle wreckage (slice 048); older reports lack it. */
  wreckage?: ReportBattleWreckage
  /** Relics of a captured city (slice 050): the attacker sees stolen / dispersed lines, the defender all of them. */
  relics?: ReportBattleRelic[]
  /** Horde battle of a world event (slice 053): « Nuit des cendres — vague k/n ». */
  world_event?: { id: string, wave: number, wave_count: number, label: string }
  /** Slice 070: what the battle did to an occupation, and the attack mode. */
  occupation?: ReportBattleOccupation
}

/** Slice 070: the occupation block of a battle report. */
export type ReportBattleOccupation = {
  /** The attack mode of an attack on a city or a permanent outpost; `null` for a revolt or a liberation. */
  mode: AttackMode | null
  /** An « Occuper » attack that resolved as a raid, and why (the place was in its répit). */
  raid_reason?: OccupationRefusal
  occupation_id?: string
  /** An occupation started (or passed on to the attacker). */
  started?: boolean
  /** How an occupation ended with this battle. */
  ended?: OccupationEndReason
  /** Every attacker survivor went home (a raid win). */
  survivors_home?: boolean
  /** Revolt: the resistance after the battle, and the next revolt allowed from. */
  resistance_after?: number
  cooldown_until?: number | null
}

/** The field encounter block of a battle report (slice 068 §10). */
export type ReportBattleEncounter = {
  /** The order of the movement that was met. */
  movement_action: string
  /** Its survivors went on toward their destination. */
  movement_continued: boolean
  /** Delay added to the movement (ms), 0 when it was wiped out. */
  delay_ms: number
  /** Cargo the post side took (100 % up to its free capacity). */
  cargo_looted: Resource
  /** Cargo left on the cell as wreckage (water is lost). */
  cargo_wrecked: Resource
}

export type ReportBattleMetadata = {
  battle_id: string
  movement_id: string
  perspective: ReportPerspective
  attacker_player_id: string
  defender_player_id: string
  attacker_faction_code: FactionCode
  defender_faction_code: FactionCode
  target_kind: BattleTargetKind
  target_id?: string | null
  winner: BattleWinner
  attacker_strategy: CombatStrategy
  defender_strategy: CombatStrategy
  rounds_played: number
  outcome: ReportBattleOutcome
  casualties_attacker: BattleCasualtyLine[]
  casualties_defender: BattleCasualtyLine[]
  round_summaries: BattleRoundSummary[]
  /** Defender perspective: resources the target city's underground shelter kept out of loot (zero otherwise). */
  sheltered: Resource
  /** Technology modifiers snapshotted at battle start (slice 027); read from `battle.state_json`. */
  attacker_modifiers?: CombatModifiers
  defender_modifiers?: CombatModifiers
  /** Terrain of the battle cell (slice 055), read from `battle.state_json`; absent on older battles. */
  terrain?: { id: Terrain, defense_multiplier: number }
  /** Slice 068: `attack` (024) or a field encounter; slice 070: a revolt or a liberation. Absent on older reports (= `attack`). */
  context?: BattleContext
  /** Slice 068: the encounter block of a field battle. */
  encounter?: ReportBattleEncounter
  /**
   * Slice 075, detail only: the target city's current name; `null` for an outpost, a field, a movement and a city that
   * no longer exists. Read at read time, never stored.
   */
  target_name?: string | null
  /**
   * Slice 075, detail only: the reader's own stacks at the battle end (troops, and the defender's defenses and militia);
   * `null` when the battle state has no stacks. Read at read time from `battle.state_json`, never stored.
   */
  own_survivors?: BattleCasualtyLine[] | null
}

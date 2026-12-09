import type { ReportBattleRelic } from './report-relic'
import { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import { DefenseCode } from '@server-core/defense/constant/code'
import { FactionCode } from '@server-core/faction/constant/code'
import { TroopCode } from '@server-core/troop/constant/code'
import type { Terrain } from '@server-core/world/value/terrain'
import type {
  AttackMode,
  OccupationEndReason,
  OccupationRefusal,
} from '@server-core/occupation/constant'

/** Plastic, mushroom and plasma left by destroyed units (slice 048); water is never wreckage. */
export type Wreckage = { plastic: number; mushroom: number; plasma: number }

/** Wreckage block of a battle report (slice 048), per perspective; older reports lack it. */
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
  /** Defender perspective: defense units that grew back after the battle (mycelium walls, slice 036). */
  regrown_defenses?: { code: DefenseCode; count: number }[]
  /** Battle wreckage (slice 048). */
  wreckage?: ReportBattleWreckage
  /** Relics of a captured city (slice 050): the attacker sees stolen / dispersed lines, the defender all of them. */
  relics?: ReportBattleRelic[]
  /** Horde battle of a world event (slice 053): « Nuit des cendres — vague k/n ». */
  world_event?: { id: string; wave: number; wave_count: number; label: string }
  /** Slice 070: what the battle did to an occupation, and the attack mode. */
  occupation?: ReportBattleOccupation
}

/** Slice 070: the occupation block of a battle report. */
type ReportBattleOccupation = {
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

type ReportBattleModifiers = {
  attack: number
  life: number
  /** Defender: Fortification multiplier of the city's defenses (slice 029); missing = 1. */
  fortification?: number
  /** Defender: garrison life multiplier of the city owner's own troops (slice 037, Bastion 1.15); missing = 1. */
  garrison?: number
  /** Defender: life multiplier of its troops from the battle cell's terrain (slice 055); missing = 1. */
  terrain?: number
}

/**
 * Loss line: troop lines may omit `kind`; city defense lines carry `kind: 'defense'` (slice 029).
 * Defender reinforcement lines carry their owner's `player_id` (slice 033).
 */
export type ReportBattleLossLine =
  | { kind?: 'troop'; code: TroopCode; count: number; player_id?: string }
  | { kind: 'defense'; code: DefenseCode; count: number }
  /** A settlement's militia (slice 070), shown as « Milice ». */
  | { kind: 'militia'; count: number }

export type ReportBattleMetadata = {
  battle_id: string
  movement_id: string
  /** `reinforcement`: an allied player whose troops were stationed in the attacked city (slice 033). */
  perspective: 'attacker' | 'defender' | 'reinforcement'
  attacker_player_id: string
  defender_player_id: string
  attacker_faction_code: FactionCode
  defender_faction_code: FactionCode
  /** `movement`: a field encounter, the post side met a movement (slice 068). */
  target_kind: 'field' | 'city' | 'outpost' | 'movement'
  target_id?: string | null
  winner: 'attacker' | 'defender' | 'draw'
  attacker_strategy: CombatStrategy
  defender_strategy: CombatStrategy
  rounds_played: number
  outcome: ReportBattleOutcome
  casualties_attacker: ReportBattleLossLine[]
  casualties_defender: ReportBattleLossLine[]
  round_summaries: {
    round: number
    attacker_attack_pool: number
    defender_attack_pool: number
    attacker_life_pool: number
    defender_life_pool: number
    attacker_losses: ReportBattleLossLine[]
    defender_losses: ReportBattleLossLine[]
    /** Plasma the defender's batteries spent this round (slice 029); absent on older reports. */
    defender_plasma_spent?: number
    /** Share of the attacker's attack pool absorbed by shield generators, 0–0.30 (slice 029). */
    shield_reduction?: number
    /** Share absorbed by spore clouds, 0–0.15; never above 0.40 with `shield_reduction` (slice 036). */
    spore_reduction?: number
    /** Share absorbed by barbed wire, 0–0.10 in round 1, 0–0.05 in round 2; within the 0.40 combined cap (slice 037). */
    barbed_wire_reduction?: number
    /** Defender losses absorbed by holo decoys, at most 30 % of the loss budget in rounds 1–2 (slice 039). */
    decoy_absorbed?: number
    /** The defender's railguns fired doubled: `siege_assault` or ≥ 50 % `war_machine` attack (slice 039). */
    railgun_doubled?: boolean
  }[]
  /** Defender perspective: resources the underground shelter kept out of loot (slice 028); zero otherwise. */
  sheltered: {
    plastic: number
    mushroom: number
    plasma: number
    water: number
  }
  /** Arsenal technology multipliers for each side's `combat`-role stacks (1 = no bonus). */
  attacker_modifiers?: ReportBattleModifiers
  defender_modifiers?: ReportBattleModifiers
  /** Terrain of the battle cell and the defender's troop multiplier (slice 055): « Terrain : Collines (défense ×1,15) ». */
  terrain?: { id: Terrain, defense_multiplier: number }
  /** Slice 068: `attack` (024) or a field encounter; slice 070: a revolt or a liberation. Absent on older reports (= `attack`). */
  context?: 'attack' | 'interception' | 'ambush' | 'revolt' | 'liberation'
  /** Slice 068: the field encounter block. */
  encounter?: ReportBattleEncounter
  /** Slice 075: the target city's current name; `null` for outposts, fields, movements and a city that is gone. */
  target_name?: string | null
  /**
   * Slice 075: the reader's own stacks at the battle end (troops, the defender's defenses and militia); `null` when the
   * battle state has no stacks. Engaged = survivors + losses. The enemy's stacks are never sent.
   */
  own_survivors?: ReportBattleLossLine[] | null
}

/** A field encounter (slice 068 §10): what happened to the movement that was met. */
export type ReportBattleEncounter = {
  movement_action: string
  /** Its survivors went on toward their destination (« Elles poursuivent leur route »). */
  movement_continued: boolean
  /** Delay added to the movement (ms); 0 when it was wiped out. */
  delay_ms: number
  /** Cargo the post side took. */
  cargo_looted: { plastic: number; mushroom: number; plasma: number; water: number }
  /** Cargo left on the cell as wreckage (water lost). */
  cargo_wrecked: { plastic: number; mushroom: number; plasma: number; water: number }
}

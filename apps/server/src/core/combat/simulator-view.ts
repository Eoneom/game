/** What the admin combat simulator sends. Relative imports only: re-exported by the API client (slice 073). */
import type { DefenseCode } from '../defense/constant/code'
import type { TroopCode } from '../troop/constant/code'

export type AdminCombatSimulatorStackWire = {
  troop_code: TroopCode
  count: number
}

/** City defense stack on the defender side (slice 029). */
export type AdminCombatSimulatorDefenseStackWire = {
  defense_code: DefenseCode
  count: number
}

/** A settlement's militia line (slice 070). */
export type AdminCombatSimulatorMilitiaStackWire = {
  militia: true
  count: number
}

/** Result line: troops carry `troop_code`, defenses `defense_code`, the militia `militia`. */
export type AdminCombatSimulatorResultStackWire =
  | AdminCombatSimulatorStackWire
  | AdminCombatSimulatorDefenseStackWire
  | AdminCombatSimulatorMilitiaStackWire

export type AdminCombatSimulatorRoundSummaryWire = {
  round: number
  attacker_attack_pool: number
  defender_attack_pool: number
  attacker_life_pool: number
  defender_life_pool: number
  attacker_losses: AdminCombatSimulatorResultStackWire[]
  defender_losses: AdminCombatSimulatorResultStackWire[]
  defender_plasma_spent?: number
  shield_reduction?: number
  /** Spore clouds (slice 036), 0–0.15; never above 0.40 with `shield_reduction`. */
  spore_reduction?: number
  /** Barbed wire (slice 037), 0–0.10 in round 1 and 0–0.05 in round 2; within the 0.40 combined cap. */
  barbed_wire_reduction?: number
  /** Defender losses absorbed by holo decoys (slice 039), rounds 1–2 only. */
  decoy_absorbed?: number
  /** The defender's railguns fired doubled against a siege (slice 039). */
  railgun_doubled?: boolean
}

/** Arsenal levels applied to one side's `combat`-role stacks (slice 027); omitted = 0. */
export type AdminCombatSimulatorTechnologyLevelsWire = {
  ballistic_alloys?: number
  organic_plating?: number
  /** Defender defenses only (slice 029). */
  fortification?: number
}

/** `POST /admin/combat-simulator`: the battle result, round by round. */
export type AdminCombatSimulatorView = {
  winner: 'attacker' | 'defender' | 'draw' | null
  round_summaries: AdminCombatSimulatorRoundSummaryWire[]
  final_attacker_stacks: AdminCombatSimulatorResultStackWire[]
  final_defender_stacks: AdminCombatSimulatorResultStackWire[]
}

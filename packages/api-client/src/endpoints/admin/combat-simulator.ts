import { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import type { Terrain } from '@server-core/world/value/terrain'
import type {
  AdminCombatSimulatorDefenseStackWire,
  AdminCombatSimulatorStackWire,
  AdminCombatSimulatorTechnologyLevelsWire,
  AdminCombatSimulatorView,
} from '@server-core/combat/simulator-view'
import { GenericResponse } from '../../response'

/** The combat simulator read models live in the server core (slice 073). */
export type {
  AdminCombatSimulatorDefenseStackWire,
  AdminCombatSimulatorMilitiaStackWire,
  AdminCombatSimulatorResultStackWire,
  AdminCombatSimulatorRoundSummaryWire,
  AdminCombatSimulatorStackWire,
  AdminCombatSimulatorTechnologyLevelsWire,
} from '@server-core/combat/simulator-view'

export type AdminCombatSimulatorRequest = {
  attacker_stacks: AdminCombatSimulatorStackWire[]
  defender_stacks: AdminCombatSimulatorStackWire[]
  /** City defenses joining the defender (slice 029); omitted = none. */
  defender_defense_stacks?: AdminCombatSimulatorDefenseStackWire[]
  attacker_strategy: CombatStrategy
  defender_strategy: CombatStrategy
  attacker_technology_levels?: AdminCombatSimulatorTechnologyLevelsWire
  defender_technology_levels?: AdminCombatSimulatorTechnologyLevelsWire
  /** Terrain of the battle cell (slice 055 §7): multiplies the defender's troop life; omitted = neutral. */
  terrain?: Terrain
  /** City plasma available to plasma batteries for the whole battle; omitted = unlimited. */
  defender_city_plasma?: number
  /** Militia units on the defender side (slice 070); omitted = none. */
  defender_militia?: number
  /** Militia units on the attacker side, as in a revolt (slice 070); omitted = none. */
  attacker_militia?: number
}

export type AdminCombatSimulatorDataResponse = AdminCombatSimulatorView

export type AdminCombatSimulatorResponse =
  GenericResponse<AdminCombatSimulatorDataResponse>

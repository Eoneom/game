import type { MilitiaView } from '@server-core/city/militia'
import type { OccupationView } from '@server-core/occupation/view'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'
import { OutpostType } from '@server-core/outpost/constant/type'
import { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import type { ProductionWorldEventLine } from '../city/get'

export interface OutpostGetRequest {
  outpost_id: string
}

export interface OutpostGetDataResponse {
  /** Slice 070: the militia (current, full, full again at), the open occupation as the viewer sees it, the répit. */
  militia?: MilitiaView
  occupation?: OccupationView | null
  occupation_immune_until?: number | null
  id: string
  coordinates: Coordinates
  type: OutpostType
  /** Strategy the garrison uses when defending (balanced when never set). */
  default_combat_strategy: CombatStrategy
  plastic: number
  mushroom: number
  plasma: number
  earnings_per_second: {
    plastic: number
    mushroom: number
    plasma: number
  }
  pre_cell_earnings_per_second: {
    plastic: number
    mushroom: number
    plasma: number
  }
  cell_resource_coefficient: {
    plastic: number
    mushroom: number
  }
  /** Économie technology multipliers (`advanced_recycling`, `agronomy`, `plasma_containment`); 1 = no bonus. */
  technology_production_multiplier: {
    plastic: number
    mushroom: number
    plasma: number
  }
  /** Faction production modifier (slice 036), stacked as `rate × faction × (1 + tech)`; 1 = neutral. */
  faction_production_multiplier: {
    plastic: number
    mushroom: number
  }
  /** World events over the outpost (slice 076), plastic and mushroom only; not in `earnings_per_second`. */
  world_events?: ProductionWorldEventLine[]
  warehouses_capacity: {
    plastic: number
    mushroom: number
  }
  warehouse_full_in_seconds: {
    plastic: number
    mushroom: number
  }
}

export type OutpostGetResponse = GenericResponse<OutpostGetDataResponse>

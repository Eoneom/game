import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'
import { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import type { MilitiaView } from '@server-core/city/militia'
import type { OccupationView } from '@server-core/occupation/view'

export interface CityGetRequest {
  city_id: string
}

export interface CityGetDataResponse {
  /** Slice 070: the militia (current, full, full again at), the open occupation as the viewer sees it, the répit. */
  militia?: MilitiaView
  occupation?: OccupationView | null
  occupation_immune_until?: number | null
  id: string
  name: string
  /** Strategy the garrison uses when defending (balanced when never set). */
  default_combat_strategy: CombatStrategy
  plastic: number
  mushroom: number
  plasma: number
  water: number
  maximum_building_levels: number
  building_levels_used: number
  coordinates: Coordinates
  earnings_per_second: {
    plastic: number
    mushroom: number
    plasma: number
    water: number
  }
  pre_cell_earnings_per_second: {
    plastic: number
    mushroom: number
    plasma: number
    water: number
  }
  cell_resource_coefficient: {
    plastic: number
    mushroom: number
    /** Water purifier coefficient (slice 055), effective with terraforming (slice 060). */
    water?: number
  }
  /** Économie technology multipliers (`advanced_recycling`, `agronomy`, `plasma_containment`); 1 = no bonus (always 1 for water). */
  technology_production_multiplier: {
    plastic: number
    mushroom: number
    plasma: number
    water: number
  }
  /** Faction production modifier (slice 036), stacked as `rate × faction × (1 + tech)`; 1 = neutral. */
  faction_production_multiplier: {
    plastic: number
    mushroom: number
  }
  /**
   * « Relique » lines of the production breakdown (slice 050), present when relic effects touch this city. `name` is
   * `null` for a hidden power the player has not revealed (« Influence inconnue »).
   */
  /**
   * World events over the city (slices 053, 076), one line each: the storm with its effective multiplier on all four
   * resources and the Coupole antiradiations level, each Embellie with its multipliers (clear sky: solar factor).
   */
  world_events?: ProductionWorldEventLine[]
  relic_production_lines?: {
    relic_code: string
    power_id: string
    name: string | null
    resource: 'plastic' | 'mushroom' | 'plasma' | 'water'
    multiplier: number
  }[]
  /**
   * Slice 077: the city's Upkeep share per real second. `earnings_per_second` stays gross; the HUD subtracts this once
   * `charged` (before, it is shown as « prélevé à partir du … »).
   */
  upkeep?: { mushroom_per_second: number, charged: boolean }
  warehouses_capacity: {
    plastic: number
    mushroom: number
  }
  warehouse_space_remaining: {
    plastic: number
    mushroom: number
  }
  warehouse_full_in_seconds: {
    plastic: number
    mushroom: number
  }
  energy: number
  pre_cell_energy: number
  neutral_photovoltaic_energy: number
  cell_solar_coefficient: number
  photovoltaic_optimization_level: number
  energy_consumption: number
  production_energy_ratio: number
}

export type CityGetResponse = GenericResponse<CityGetDataResponse>

/** One world event line of a production breakdown (slice 076). */
export type ProductionWorldEventLine = {
  code: string
  multipliers: Partial<Record<'plastic' | 'mushroom' | 'plasma' | 'water', number>>
  solar_multiplier?: number
  dome_level?: number
}

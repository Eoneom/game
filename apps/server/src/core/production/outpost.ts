import type { FactionCode } from '#core/faction/constant/code'
import { OutpostService } from '#core/outpost/service'
import { TechnologyCode } from '#core/technology/constant/code'
import type { TroopCode } from '#core/troop/constant/code'
import { TroopService } from '#core/troop/service'
import type {
  Resource,
  WarehouseCapacity,
} from '#shared/resource'
import {
  NEUTRAL_RESOURCE_MULTIPLIER,
  productionFactionMultipliers,
  productionTechnologyMultipliers,
  type ProductionWorldEventLine,
  productionWorldEvents,
  technologyLevel,
  type TechnologyLevels,
  type WorldEventProductionModifiers,
  worldEventResourceMultiplier,
} from '#core/production/multipliers'

/** The first stack of each producing role on the outpost's cell. */
type ProducingStack = { code: TroopCode, count: number }

/** Everything an outpost's production depends on (slice 072 §4.2). */
export interface OutpostProductionInput {
  /** Only permanent outposts produce; a temporary camp reads zero. */
  permanent: boolean
  /** Technologies of the outpost's owner. */
  technology_levels: TechnologyLevels
  faction_code: FactionCode
  guild_water_production: number
  /** Effective coefficients of the outpost's cell (slice 060). */
  cell: { resource_coefficient: Resource }
  cultivator: ProducingStack | undefined
  salvager: ProducingStack | undefined
  /** World events over the cell at the instant read (slices 053, 071, 076); the Coupole is a city building. */
  world_event: WorldEventProductionModifiers
}

export interface OutpostProductionBreakdown {
  /** Without the world events: the outpost page shows them apart. */
  earnings_per_second: Resource
  pre_cell_earnings_per_second: Resource
  cell_resource_coefficient: Resource
  technology_production_multiplier: Resource
  faction_production_multiplier: Resource
  /** One line per world event over the outpost (slice 076), plastic and mushroom only; not in `earnings_per_second`. */
  world_events?: ProductionWorldEventLine[]
}

const NOTHING: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

export const outpostProductionBreakdown = (input: OutpostProductionInput): OutpostProductionBreakdown => {
  const cell_resource_coefficient = input.cell.resource_coefficient
  if (!input.permanent) {
    return {
      earnings_per_second: { ...NOTHING },
      pre_cell_earnings_per_second: { ...NOTHING },
      cell_resource_coefficient,
      technology_production_multiplier: NEUTRAL_RESOURCE_MULTIPLIER,
      faction_production_multiplier: NEUTRAL_RESOURCE_MULTIPLIER,
    }
  }
  const technology_production_multiplier = productionTechnologyMultipliers(input.technology_levels)
  const faction_production_multiplier = productionFactionMultipliers(input)
  const {
    cultivator,
    salvager,
  } = input
  return {
    earnings_per_second: {
      plastic: salvager
        ? TroopService.getEarningsBySecond({
          code: salvager.code,
          count: salvager.count,
          coefficients: cell_resource_coefficient,
          technology_multiplier: technology_production_multiplier.plastic,
          faction_multiplier: faction_production_multiplier.plastic,
        })
        : 0,
      mushroom: cultivator
        ? TroopService.getEarningsBySecond({
          code: cultivator.code,
          count: cultivator.count,
          coefficients: cell_resource_coefficient,
          technology_multiplier: technology_production_multiplier.mushroom,
          faction_multiplier: faction_production_multiplier.mushroom,
        })
        : 0,
      plasma: 0,
      water: 0,
    },
    pre_cell_earnings_per_second: {
      plastic: salvager
        ? TroopService.getEarningsBySecond({
          code: salvager.code,
          count: salvager.count,
          coefficients: NEUTRAL_RESOURCE_MULTIPLIER,
        })
        : 0,
      mushroom: cultivator
        ? TroopService.getEarningsBySecond({
          code: cultivator.code,
          count: cultivator.count,
          coefficients: NEUTRAL_RESOURCE_MULTIPLIER,
        })
        : 0,
      plasma: 0,
      water: 0,
    },
    cell_resource_coefficient,
    technology_production_multiplier,
    faction_production_multiplier,
    world_events: productionWorldEvents(input.world_event, {
      resources: [
        'plastic',
        'mushroom',
      ],
      solar: false,
    }),
  }
}

/**
 * What the outpost gathers per second: the breakdown's rates × the world events (storm 0.70, Embellies per resource)
 * unless `world_events` is false.
 */
export const outpostEarningsPerSecond = (input: OutpostProductionInput, { world_events = true }: { world_events?: boolean } = {}): Resource => {
  const breakdown = outpostProductionBreakdown(input)
  if (!world_events) {
    return breakdown.earnings_per_second
  }
  const multiplier = worldEventResourceMultiplier(input.world_event)
  return {
    plastic: breakdown.earnings_per_second.plastic * multiplier.plastic,
    mushroom: breakdown.earnings_per_second.mushroom * multiplier.mushroom,
    plasma: breakdown.earnings_per_second.plasma * multiplier.plasma,
    water: breakdown.earnings_per_second.water * multiplier.water,
  }
}

/** Outpost warehouses follow the owner's « Logistique d'avant-poste ». */
export const outpostWarehousesCapacity = (technology_levels: TechnologyLevels): WarehouseCapacity => OutpostService.getWarehousesCapacity({ logistics_level: technologyLevel(technology_levels, TechnologyCode.OUTPOST_LOGISTICS) })

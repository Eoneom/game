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
  productionWorldEvent,
  technologyLevel,
  type TechnologyLevels,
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
  /** « Tempête radioactive » multiplier over the cell at the instant read (slices 053, 071); 1 outside. */
  storm_multiplier: number
}

export interface OutpostProductionBreakdown {
  /** Without the storm: the outpost page shows it apart. */
  earnings_per_second: Resource
  pre_cell_earnings_per_second: Resource
  cell_resource_coefficient: Resource
  technology_production_multiplier: Resource
  faction_production_multiplier: Resource
  /** A world event over the outpost (slice 053); its multiplier is not in `earnings_per_second`. */
  world_event?: { code: string, multiplier: number } | null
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
    world_event: productionWorldEvent(input.storm_multiplier),
  }
}

/** What the outpost gathers per second: the breakdown's rates × the storm unless `world_events` is false. */
export const outpostEarningsPerSecond = (input: OutpostProductionInput, { world_events = true }: { world_events?: boolean } = {}): Resource => {
  const breakdown = outpostProductionBreakdown(input)
  const multiplier = world_events ? breakdown.world_event?.multiplier ?? 1 : 1
  return multiplier === 1 ? breakdown.earnings_per_second : {
    plastic: breakdown.earnings_per_second.plastic * multiplier,
    mushroom: breakdown.earnings_per_second.mushroom * multiplier,
    plasma: breakdown.earnings_per_second.plasma * multiplier,
    water: breakdown.earnings_per_second.water * multiplier,
  }
}

/** Outpost warehouses follow the owner's « Logistique d'avant-poste ». */
export const outpostWarehousesCapacity = (technology_levels: TechnologyLevels): WarehouseCapacity => OutpostService.getWarehousesCapacity({ logistics_level: technologyLevel(technology_levels, TechnologyCode.OUTPOST_LOGISTICS) })

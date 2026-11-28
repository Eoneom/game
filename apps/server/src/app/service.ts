import { Factory } from '#adapter/factory'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingService } from '#core/building/service'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { CityService } from '#core/city/service'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostError } from '#core/outpost/error'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostService } from '#core/outpost/service'
import {
  Levels,
  RequirementService
} from '#core/requirement/service'
import { RequirementValue } from '#core/requirement/value/requirement'
import { CombatModifiers } from '#core/combat/type/battle-stack'
import { FactionLogisticsModifier } from '#core/faction/constant/logistics-modifier'
import { FactionService } from '#core/faction/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyService } from '#core/technology/service'
import { TroopCode } from '#core/troop/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import { TroopService } from '#core/troop/service'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { CellEntity } from '#core/world/cell/entity'
import { WORLD_SIZE } from '#core/world/constant/size'
import { WorldError } from '#core/world/error'
import { WorldService } from '#core/world/service'
import { Coordinates } from '#core/world/value/coordinates'
import { Resource, WarehouseCapacity } from '#shared/resource'
import { now } from '#shared/time'
import {
  RelicModifiers,
  type RelicProductionLine
} from '#core/relic/modifiers'
import type { ActiveRelicEffect } from '#core/relic/type'
import type { GuildBonuses } from '#core/guild/type'
import { RELAY_SPEED_PER_LEVEL } from '#core/guild/constant/rules'

const multiply = (left: Resource, right: Resource): Resource => ({
  plastic: left.plastic * right.plastic,
  mushroom: left.mushroom * right.mushroom,
  plasma: left.plasma * right.plasma,
  water: left.water * right.water
})

const uniform = (value: number): Resource => ({
  plastic: value,
  mushroom: value,
  plasma: value,
  water: value,
})

export const NEUTRAL_CELL_COEFFICIENTS: Resource = {
  plastic: 1,
  mushroom: 1,
  plasma: 1,
  water: 1
}

export const NEUTRAL_SOLAR_COEFFICIENT = 1

const NEUTRAL_TECHNOLOGY_PRODUCTION_MULTIPLIER: Resource = {
  plastic: 1,
  mushroom: 1,
  plasma: 1,
  water: 1
}

const NEUTRAL_FACTION_PRODUCTION_MULTIPLIER: Resource = {
  plastic: 1,
  mushroom: 1,
  plasma: 1,
  water: 1
}

export class AppService {
  static async getExploredCellIds({ coordinates }: { coordinates: Coordinates }): Promise<string[]> {
    const repository = Factory.getRepository()
    const cell = await repository.cell.getCell({ coordinates })
    return [ cell.id ]
  }

  static async getCityMaximumBuildingLevels({ city_id }: { city_id: string }): Promise<number> {
    const repository = Factory.getRepository()
    await repository.city.get(city_id)
    return CityService.getMaximumBuildingLevels()
  }

  static async getCityEarningsBySecond({
    city_id,
    player_id,
    world_events = true,
  }: {
    city_id: string
    player_id: string
    /** Apply world event regions (slice 053 storm); rewards based on production ignore them. */
    world_events?: boolean
  }): Promise<Resource> {
    const {
      mushroom_farm_level,
      recycling_plant_level,
      central_inductor_level,
      water_purifier_level,
      city_cell
    } = await this.loadCityBuildingLevels(city_id)

    const [
      coefficients,
      { production_energy_ratio },
      technology_multiplier,
      own_faction_multiplier,
      relic_effects
    ] = await Promise.all([
      Promise.resolve(city_cell.resource_coefficient),
      this.getCityEnergyConsumptionBreakdown({
        city_id,
        player_id
      }),
      this.getProductionTechnologyMultipliers({ player_id }),
      this.getProductionFactionMultipliers({ player_id }),
      this.getRelicEffects({ player_id })
    ])
    // Relic production multipliers stack multiplicatively with technologies and the faction (slice 050), and so does a
    // « Tempête radioactive » over the city (slice 053).
    const storm = world_events ? Factory.getWorldEventService().getProductionMultiplier(city_cell.coordinates, Date.now()) : 1
    const faction_multiplier = multiply(multiply(own_faction_multiplier, RelicModifiers.production(relic_effects, city_id)), uniform(storm))

    const plastic = BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: recycling_plant_level,
      coefficients,
      technology_multiplier: technology_multiplier.plastic,
      faction_multiplier: faction_multiplier.plastic,
    }) * production_energy_ratio

    const mushroom = BuildingService.getEarningsBySecond({
      level: mushroom_farm_level,
      code: BuildingCode.MUSHROOM_FARM,
      coefficients,
      technology_multiplier: technology_multiplier.mushroom,
      faction_multiplier: faction_multiplier.mushroom,
    }) * production_energy_ratio

    const plasma = BuildingService.getEarningsBySecond({
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: central_inductor_level,
      coefficients,
      technology_multiplier: technology_multiplier.plasma,
      faction_multiplier: faction_multiplier.plasma,
    }) * production_energy_ratio

    const water = BuildingService.getEarningsBySecond({
      code: BuildingCode.WATER_PURIFIER,
      level: water_purifier_level,
      coefficients,
      faction_multiplier: faction_multiplier.water,
    }) * production_energy_ratio

    return {
      plastic: Math.round(plastic * 100) / 100,
      mushroom: Math.round(mushroom * 100) / 100,
      plasma: Math.round(plasma * 100) / 100,
      water: Math.round(water * 100) / 100
    }
  }

  static async getCityProductionBreakdown({
    city_id,
    player_id
  }: {
    city_id: string
    player_id: string
  }): Promise<{
    earnings_per_second: Resource
    pre_cell_earnings_per_second: Resource
    cell_resource_coefficient: Resource
    technology_production_multiplier: Resource
    /** Faction production modifier (slice 036); neutral (1) for most factions. */
    faction_production_multiplier: Resource
    /** Product of the relic production multipliers of this city (slice 050); neutral (1) without relics. */
    relic_production_multiplier: Resource
    /** One « Relique » line per relic effect on this city's production. */
    relic_production_lines: RelicProductionLine[]
    /** A world event over the city (slice 053 « Tempête radioactive »), `null` otherwise. */
    world_event: { code: string, multiplier: number } | null
    production_energy_ratio: number
  }> {
    const {
      mushroom_farm_level,
      recycling_plant_level,
      central_inductor_level,
      water_purifier_level,
      city_cell
    } = await this.loadCityBuildingLevels(city_id)

    const cell_resource_coefficient = city_cell.resource_coefficient

    const [
      { production_energy_ratio },
      technology_production_multiplier,
      faction_production_multiplier,
      relic_effects
    ] = await Promise.all([
      this.getCityEnergyConsumptionBreakdown({
        city_id,
        player_id
      }),
      this.getProductionTechnologyMultipliers({ player_id }),
      this.getProductionFactionMultipliers({ player_id }),
      this.getRelicEffects({ player_id })
    ])
    const relic_production_multiplier = RelicModifiers.production(relic_effects, city_id)
    const relic_production_lines = RelicModifiers.productionLines(relic_effects, city_id)
    const world_event = Factory.getWorldEventService().getProductionEvent(city_cell.coordinates, Date.now())
    const owner_multiplier = multiply(multiply(faction_production_multiplier, relic_production_multiplier), uniform(world_event?.multiplier ?? 1))

    const plastic = BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: recycling_plant_level,
      coefficients: cell_resource_coefficient,
      technology_multiplier: technology_production_multiplier.plastic,
      faction_multiplier: owner_multiplier.plastic,
    }) * production_energy_ratio

    const mushroom = BuildingService.getEarningsBySecond({
      level: mushroom_farm_level,
      code: BuildingCode.MUSHROOM_FARM,
      coefficients: cell_resource_coefficient,
      technology_multiplier: technology_production_multiplier.mushroom,
      faction_multiplier: owner_multiplier.mushroom,
    }) * production_energy_ratio

    const plasma = BuildingService.getEarningsBySecond({
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: central_inductor_level,
      coefficients: cell_resource_coefficient,
      technology_multiplier: technology_production_multiplier.plasma,
      faction_multiplier: owner_multiplier.plasma,
    }) * production_energy_ratio

    const water = BuildingService.getEarningsBySecond({
      code: BuildingCode.WATER_PURIFIER,
      level: water_purifier_level,
      coefficients: cell_resource_coefficient,
      faction_multiplier: owner_multiplier.water,
    }) * production_energy_ratio

    const pre_cell_plastic = BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: recycling_plant_level,
      coefficients: NEUTRAL_CELL_COEFFICIENTS,
    })

    const pre_cell_mushroom = BuildingService.getEarningsBySecond({
      level: mushroom_farm_level,
      code: BuildingCode.MUSHROOM_FARM,
      coefficients: NEUTRAL_CELL_COEFFICIENTS,
    })

    const pre_cell_plasma = BuildingService.getEarningsBySecond({
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: central_inductor_level,
      coefficients: NEUTRAL_CELL_COEFFICIENTS,
    })

    const pre_cell_water = BuildingService.getEarningsBySecond({
      code: BuildingCode.WATER_PURIFIER,
      level: water_purifier_level,
      coefficients: NEUTRAL_CELL_COEFFICIENTS,
    })

    return {
      earnings_per_second: {
        plastic: Math.round(plastic * 100) / 100,
        mushroom: Math.round(mushroom * 100) / 100,
        plasma: Math.round(plasma * 100) / 100,
        water: Math.round(water * 100) / 100
      },
      pre_cell_earnings_per_second: {
        plastic: pre_cell_plastic,
        mushroom: pre_cell_mushroom,
        plasma: pre_cell_plasma,
        water: pre_cell_water
      },
      cell_resource_coefficient,
      technology_production_multiplier,
      faction_production_multiplier,
      relic_production_multiplier,
      relic_production_lines,
      world_event,
      production_energy_ratio
    }
  }

  static async getCityEnergyConsumptionBreakdown({
    city_id,
    player_id
  }: {
    city_id: string
    player_id: string
  }): Promise<{
    energy_consumption: number
    non_production_consumption: number
    production_consumption: number
    production_energy_ratio: number
    energy_supply: number
  }> {
    const levels = await this.loadCityBuildingLevels(city_id)
    // Relic energy consumption multipliers of this city (slice 050), on every consuming building.
    const relic_energy = RelicModifiers.energyConsumption(await this.getRelicEffects({ player_id }), city_id)
    const raw_consumption = this.computeEnergyConsumptionFromLevels(levels)
    const consumption = relic_energy === 1
      ? raw_consumption
      : {
        energy_consumption: raw_consumption.energy_consumption * relic_energy,
        non_production_consumption: raw_consumption.non_production_consumption * relic_energy,
        production_consumption: raw_consumption.production_consumption * relic_energy
      }
    const energy_breakdown = await this.getCityEnergyBreakdown({
      city_id,
      player_id,
      solar_panel_level: levels.solar_panel_level
    })
    const production_energy_ratio = BuildingService.getProductionEnergyRatio({
      supply: energy_breakdown.energy,
      non_production_consumption: consumption.non_production_consumption,
      production_consumption: consumption.production_consumption
    })

    return {
      ...consumption,
      production_energy_ratio,
      energy_supply: energy_breakdown.energy
    }
  }

  static async getCityEnergyBreakdown({
    city_id,
    player_id,
    solar_panel_level
  }: {
    city_id: string
    player_id: string
    solar_panel_level: number
  }): Promise<{
    energy: number
    pre_cell_energy: number
    neutral_photovoltaic_energy: number
    cell_solar_coefficient: number
    photovoltaic_optimization_level: number
  }> {
    const repository = Factory.getRepository()
    const city = await repository.city.get(city_id)
    const [
      city_cell,
      photovoltaic_optimization
    ] = await Promise.all([
      repository.cell.getById(city.cell_id),
      repository.technology.get({
        player_id,
        code: TechnologyCode.PHOTOVOLTAIC_OPTIMIZATION
      })
    ])
    const cell_solar_coefficient = city_cell.solar_coefficient
    const efficiency_level = photovoltaic_optimization.level

    const energy = BuildingService.getEnergy({
      level: solar_panel_level,
      coefficient: cell_solar_coefficient,
      efficiency_level
    })

    const pre_cell_energy = BuildingService.getEnergy({
      level: solar_panel_level,
      coefficient: NEUTRAL_SOLAR_COEFFICIENT,
      efficiency_level
    })

    const neutral_photovoltaic_energy = BuildingService.getEnergy({
      level: solar_panel_level,
      coefficient: NEUTRAL_SOLAR_COEFFICIENT,
      efficiency_level: 0
    })

    return {
      energy,
      pre_cell_energy,
      neutral_photovoltaic_energy,
      cell_solar_coefficient,
      photovoltaic_optimization_level: efficiency_level
    }
  }

  static async getCityWarehousesCapacity({ city_id }: { city_id: string }): Promise<WarehouseCapacity> {
    const repository = Factory.getRepository()
    const city = await repository.city.get(city_id)
    const [
      mushroom_warehouse_level,
      plastic_warehouse_level,
      { [TechnologyCode.STORAGE_COMPRESSION]: storage_compression_level }
    ] = await Promise.all([
      repository.building.getLevel({
        city_id,
        code: BuildingCode.MUSHROOM_WAREHOUSE
      }),
      repository.building.getLevel({
        city_id,
        code: BuildingCode.PLASTIC_WAREHOUSE
      }),
      this.getTechnologyLevels({
        player_id: city.player_id,
        codes: [ TechnologyCode.STORAGE_COMPRESSION ]
      })
    ])

    const compression_multiplier = TechnologyService.getBonusMultiplier({
      code: TechnologyCode.STORAGE_COMPRESSION,
      level: storage_compression_level
    })

    return {
      mushroom: BuildingService.getWarehouseCapacity({
        level: mushroom_warehouse_level,
        code: BuildingCode.MUSHROOM_WAREHOUSE
      }) * compression_multiplier,
      plastic: BuildingService.getWarehouseCapacity({
        level: plastic_warehouse_level,
        code: BuildingCode.PLASTIC_WAREHOUSE
      }) * compression_multiplier
    }
  }

  /** Levels for `codes`; a missing technology row counts as level 0. */
  static async getTechnologyLevels<C extends TechnologyCode>({
    player_id,
    codes
  }: {
    player_id: string
    codes: C[]
  }): Promise<Record<C, number>> {
    const repository = Factory.getRepository()
    const technologies = await repository.technology.list({
      player_id,
      codes
    })

    return codes.reduce((acc, code) => ({
      ...acc,
      [code]: technologies.find(technology => technology.code === code)?.level ?? 0
    }), {} as Record<C, number>)
  }

  /** `advanced_recycling` / `agronomy` / `plasma_containment` multipliers (slice 027). */
  static async getProductionTechnologyMultipliers({ player_id }: { player_id: string }): Promise<Resource> {
    const levels = await this.getTechnologyLevels({
      player_id,
      codes: [
        TechnologyCode.ADVANCED_RECYCLING,
        TechnologyCode.AGRONOMY,
        TechnologyCode.PLASMA_CONTAINMENT
      ]
    })

    return TechnologyService.getProductionMultipliers({
      advanced_recycling_level: levels[TechnologyCode.ADVANCED_RECYCLING],
      agronomy_level: levels[TechnologyCode.AGRONOMY],
      plasma_containment_level: levels[TechnologyCode.PLASMA_CONTAINMENT]
    })
  }

  /** The player's faction production modifier (slice 036), applied on top of the Économie multipliers. */
  static async getProductionFactionMultipliers({ player_id }: { player_id: string }): Promise<Resource> {
    const [
      player,
      guild_bonuses
    ] = await Promise.all([
      Factory.getRepository().player.get(player_id),
      this.getGuildBonuses({ player_id })
    ])
    const faction = FactionService.getProductionMultipliers(player.faction_code)
    // The Marchands boost multiplies water production; shown with the owner's production modifier (slice 056).
    return guild_bonuses.water_production === 1
      ? faction
      : {
        ...faction,
        water: faction.water * guild_bonuses.water_production
      }
  }

  /**
   * Relic speed multiplier of a movement the player sends from `origin` (slice 050): `player` effects, and `city`
   * effects when the origin is the holding city; snapshotted at creation like Propulsion.
   */
  static async getRelicSpeedMultiplier({
    player_id,
    origin,
    troop_codes
  }: {
    player_id: string
    origin: Coordinates
    troop_codes: TroopCode[]
  }): Promise<number> {
    const effects = await this.getRelicEffects({ player_id })
    if (effects.length === 0) {
      return 1
    }
    return RelicModifiers.movementSpeed(effects, {
      origin_city_id: await this.getOwnCityIdAt({
        player_id,
        coordinates: origin
      }),
      has_combat: TroopService.hasCombatUnit(troop_codes)
    })
  }

  /** The player's city on that cell, `null` otherwise (relic `city` scope effects, slice 050). */
  static async getOwnCityIdAt({
    player_id,
    coordinates
  }: {
    player_id: string
    coordinates: Coordinates
  }): Promise<string | null> {
    try {
      const repository = Factory.getRepository()
      const cell = await repository.cell.getCell({ coordinates })
      const city = await repository.city.searchByCell({ cell_id: cell.id })
      return city?.isOwnedBy(player_id) ? city.id : null
    } catch {
      return null
    }
  }

  /** The multipliers of the player's guild (slice 056); neutral without guild. */
  static async getGuildBonuses({ player_id }: { player_id: string }): Promise<GuildBonuses> {
    return Factory.getGuildPort().bonuses({ player_id })
  }

  /**
   * Guild speed of a movement (slice 056), snapshotted at creation like the relic speed: the Convoyeurs boost on
   * movements without combat units, their passive on returning carriers, and the Relais routier at either end.
   */
  static async getGuildSpeedMultiplier({
    player_id,
    origin,
    destination,
    troop_codes,
    is_return = false,
  }: {
    player_id: string
    origin: Coordinates
    destination: Coordinates
    troop_codes: TroopCode[]
    is_return?: boolean
  }): Promise<number> {
    const bonuses = await this.getGuildBonuses({ player_id })
    if (bonuses.guild_code === null) {
      return 1
    }
    let multiplier = 1
    if (!TroopService.hasCombatUnit(troop_codes)) {
      multiplier *= bonuses.non_combat_speed
    }
    if (is_return && troop_codes.some(code => TroopService.roleFor(code) === TroopRole.CARRIER)) {
      multiplier *= bonuses.return_carrier_speed
    }
    const relay = await Factory.getGuildPort().relayLevel({
      player_id,
      origin,
      destination,
    })
    return multiplier * (1 + RELAY_SPEED_PER_LEVEL * relay)
  }

  /** Relic effects applying to the player now (slice 050): passives of awake held copies and live active effects. */
  static async getRelicEffects({ player_id }: { player_id: string }): Promise<ActiveRelicEffect[]> {
    return Factory.getRelicPort().activeEffects({
      player_id,
      at: now()
    })
  }

  /**
   * The player's faction logistics modifier (slice 039): carrier capacity and non-combat movement speed. Relic carrier
   * capacity multipliers stack on the capacity (slice 050).
   */
  static async getLogisticsModifier({ player_id }: { player_id: string }): Promise<FactionLogisticsModifier> {
    const [
      player,
      relic_effects,
      guild_bonuses
    ] = await Promise.all([
      Factory.getRepository().player.get(player_id),
      this.getRelicEffects({ player_id }),
      this.getGuildBonuses({ player_id })
    ])
    const faction = FactionService.getLogisticsModifier(player.faction_code)
    // The Convoyeurs' +20 % stacks with relics (slice 056).
    const relic_capacity = RelicModifiers.carrierCapacity(relic_effects) * guild_bonuses.carrier_capacity
    return relic_capacity === 1
      ? faction
      : {
        ...faction,
        transport_capacity: faction.transport_capacity * relic_capacity
      }
  }

  /** Arsenal attack / life multipliers for `combat`-role stacks (slice 027). */
  static async getCombatModifiers({ player_id }: { player_id: string }): Promise<CombatModifiers> {
    const [
      levels,
      guild_bonuses
    ] = await Promise.all([
      this.getTechnologyLevels({
        player_id,
        codes: [
          TechnologyCode.BALLISTIC_ALLOYS,
          TechnologyCode.ORGANIC_PLATING
        ]
      }),
      this.getGuildBonuses({ player_id })
    ])

    const arsenal = TechnologyService.getCombatModifiers({
      ballistic_alloys_level: levels[TechnologyCode.BALLISTIC_ALLOYS],
      organic_plating_level: levels[TechnologyCode.ORGANIC_PLATING]
    })
    // The Armée boost multiplies troop attack (slice 056).
    return guild_bonuses.troop_attack === 1
      ? arsenal
      : {
        ...arsenal,
        attack: arsenal.attack * guild_bonuses.troop_attack
      }
  }

  /** `fortification` multiplier for the player's defenses (slice 029), snapshotted at battle start. */
  static async getFortificationMultiplier({ player_id }: { player_id: string }): Promise<number> {
    const [
      levels,
      guild_bonuses
    ] = await Promise.all([
      this.getTechnologyLevels({
        player_id,
        codes: [ TechnologyCode.FORTIFICATION ]
      }),
      this.getGuildBonuses({ player_id })
    ])
    // The Gardiens boost multiplies defense structure and damage, like Fortification (slice 056).
    return TechnologyService.getFortificationMultiplier({ fortification_level: levels[TechnologyCode.FORTIFICATION] }) * guild_bonuses.defense_power
  }

  /** `tactical_propulsion` level read when a movement is created (slice 027). */
  static async getTacticalPropulsionLevel({ player_id }: { player_id: string }): Promise<number> {
    const levels = await this.getTechnologyLevels({
      player_id,
      codes: [ TechnologyCode.TACTICAL_PROPULSION ]
    })
    return levels[TechnologyCode.TACTICAL_PROPULSION]
  }

  /** Movements the player owns (`used`) against the command-center cap (`limit`), slice 028. */
  static async getMovementCapacity({ player_id }: { player_id: string }): Promise<{ used: number, limit: number }> {
    const repository = Factory.getRepository()
    const [
      used,
      command_center_levels
    ] = await Promise.all([
      repository.movement.countByPlayer({ player_id }),
      repository.building.getTotalLevelForPlayer({
        player_id,
        code: BuildingCode.COMMAND_CENTER
      })
    ])

    // The Armée get one more movement (slice 056).
    const { movement_cap_extra } = await this.getGuildBonuses({ player_id })
    return {
      used,
      limit: TroopService.getMovementLimit({ command_center_levels }) + movement_cap_extra
    }
  }

  /**
   * Rejects a new movement once the player is at the cap.
   * `replaced_movement_count` excludes movements deleted by the same command (a rebase replaces its inbound movement).
   */
  static async assertMovementCapacity({
    player_id,
    replaced_movement_count = 0
  }: {
    player_id: string
    replaced_movement_count?: number
  }): Promise<void> {
    const {
      used,
      limit
    } = await this.getMovementCapacity({ player_id })
    TroopService.assertMovementCapacity({
      used: used - replaced_movement_count,
      limit
    })
  }

  static async getOutpostWarehousesCapacity({ player_id }: { player_id: string }): Promise<WarehouseCapacity> {
    const repository = Factory.getRepository()
    const logistics_level = await repository.technology.getLevel({
      player_id,
      code: TechnologyCode.OUTPOST_LOGISTICS
    })

    return OutpostService.getWarehousesCapacity({ logistics_level })
  }

  static async getOutpostExpansionLevel({ player_id }: { player_id: string }): Promise<number> {
    const repository = Factory.getRepository()
    return repository.technology.getLevel({
      player_id,
      code: TechnologyCode.OUTPOST_EXPANSION
    })
  }

  static async getOutpostEarningsBySecond({
    outpost_id,
    world_events = true,
  }: {
    outpost_id: string
    /** Apply world event regions (slice 053 storm); rewards based on production ignore them. */
    world_events?: boolean
  }): Promise<Resource> {
    const breakdown = await this.getOutpostProductionBreakdown({ outpost_id })
    const multiplier = world_events ? breakdown.world_event?.multiplier ?? 1 : 1
    return multiplier === 1 ? breakdown.earnings_per_second : {
      plastic: breakdown.earnings_per_second.plastic * multiplier,
      mushroom: breakdown.earnings_per_second.mushroom * multiplier,
      plasma: breakdown.earnings_per_second.plasma * multiplier,
      water: breakdown.earnings_per_second.water * multiplier,
    }
  }

  static async getOutpostProductionBreakdown({ outpost_id }: { outpost_id: string }): Promise<{
    earnings_per_second: Resource
    pre_cell_earnings_per_second: Resource
    cell_resource_coefficient: Resource
    technology_production_multiplier: Resource
    faction_production_multiplier: Resource
    /** A world event over the outpost (slice 053); its multiplier is not in `earnings_per_second`. */
    world_event?: { code: string, multiplier: number } | null
  }> {
    const {
      outpost,
      cell,
      cultivator,
      salvager
    } = await this.loadOutpostProductionInputs(outpost_id)

    if (outpost.type !== OutpostType.PERMANENT) {
      return {
        earnings_per_second: {
          plastic: 0,
          mushroom: 0,
          plasma: 0,
          water: 0
        },
        pre_cell_earnings_per_second: {
          plastic: 0,
          mushroom: 0,
          plasma: 0,
          water: 0
        },
        cell_resource_coefficient: cell.resource_coefficient,
        technology_production_multiplier: NEUTRAL_TECHNOLOGY_PRODUCTION_MULTIPLIER,
        faction_production_multiplier: NEUTRAL_FACTION_PRODUCTION_MULTIPLIER
      }
    }

    const cell_resource_coefficient = cell.resource_coefficient
    const [
      technology_production_multiplier,
      faction_production_multiplier
    ] = await Promise.all([
      this.getProductionTechnologyMultipliers({ player_id: outpost.player_id }),
      this.getProductionFactionMultipliers({ player_id: outpost.player_id })
    ])

    const plastic = salvager
      ? TroopService.getEarningsBySecond({
        code: salvager.code,
        count: salvager.count,
        coefficients: cell_resource_coefficient,
        technology_multiplier: technology_production_multiplier.plastic,
        faction_multiplier: faction_production_multiplier.plastic,
      })
      : 0

    const mushroom = cultivator
      ? TroopService.getEarningsBySecond({
        code: cultivator.code,
        count: cultivator.count,
        coefficients: cell_resource_coefficient,
        technology_multiplier: technology_production_multiplier.mushroom,
        faction_multiplier: faction_production_multiplier.mushroom,
      })
      : 0

    const pre_cell_plastic = salvager
      ? TroopService.getEarningsBySecond({
        code: salvager.code,
        count: salvager.count,
        coefficients: NEUTRAL_CELL_COEFFICIENTS,
      })
      : 0

    const pre_cell_mushroom = cultivator
      ? TroopService.getEarningsBySecond({
        code: cultivator.code,
        count: cultivator.count,
        coefficients: NEUTRAL_CELL_COEFFICIENTS,
      })
      : 0

    return {
      earnings_per_second: {
        plastic,
        mushroom,
        plasma: 0,
        water: 0
      },
      pre_cell_earnings_per_second: {
        plastic: pre_cell_plastic,
        mushroom: pre_cell_mushroom,
        plasma: 0,
        water: 0
      },
      cell_resource_coefficient,
      technology_production_multiplier,
      faction_production_multiplier,
      world_event: Factory.getWorldEventService().getProductionEvent(cell.coordinates, Date.now()),
    }
  }

  static assertOutpostResourceStockContext({
    outpost,
    cell,
    stock,
    player_id
  }: {
    outpost: OutpostEntity
    cell: CellEntity
    stock: ResourceStockEntity
    player_id: string
  }): void {
    if (!outpost.isOwnedBy(player_id)) {
      throw new Error(OutpostError.NOT_OWNER)
    }
    if (outpost.cell_id !== cell.id || stock.cell_id !== cell.id) {
      throw new Error(WorldError.CELL_OUTPOST_MISMATCH)
    }
  }

  static async getBuildingRequirementLevels({
    city_id,
    player_id,
    building_code
  }: {
    city_id: string
    player_id: string
    building_code: BuildingCode
  }): Promise<Levels> {
    const requirement = RequirementService.getBuildingRequirement({ building_code })
    return this.getRequirementLevels({
      city_id,
      player_id,
      requirement
    })
  }

  static async getTechnologyRequirementLevels({
    city_id,
    player_id,
    technology_code,
    technology_level
  }: {
    city_id: string
    player_id: string
    technology_code: TechnologyCode
    technology_level: number
  }): Promise<Levels> {
    const requirement = RequirementService.getTechnologyRequirement({
      technology_code,
      technology_level
    })
    return this.getRequirementLevels({
      city_id,
      player_id,
      requirement
    })
  }

  static async getTroopRequirementLevels({
    city_id,
    player_id,
    troop_code
  }: {
    city_id: string
    player_id: string
    troop_code: TroopCode
  }): Promise<Levels> {
    const requirement = RequirementService.getTroopRequirement({ troop_code })
    return this.getRequirementLevels({
      city_id,
      player_id,
      requirement
    })
  }

  static async getDefenseRequirementLevels({
    city_id,
    player_id,
    defense_code
  }: {
    city_id: string
    player_id: string
    defense_code: DefenseCode
  }): Promise<Levels> {
    const requirement = RequirementService.getDefenseRequirement({ defense_code })
    return this.getRequirementLevels({
      city_id,
      player_id,
      requirement
    })
  }

  static manhattanDistance(left: Coordinates, right: Coordinates): number {
    return Math.abs(left.x - right.x) + Math.abs(left.y - right.y)
  }

  static async selectCityFirstCell({
    min_manhattan_distance_from = [],
  }: {
    min_manhattan_distance_from?: {
      coordinates: Coordinates
      distance: number
    }[]
  } = {}): Promise<CellEntity> {
    const repository = Factory.getRepository()
    for (;;) {
      const random_coordinates = WorldService.getRandomCoordinates()
      const satisfies_distance = min_manhattan_distance_from.every(({ coordinates, distance }) =>
        AppService.manhattanDistance(random_coordinates, coordinates) >= distance
      )
      if (!satisfies_distance) {
        continue
      }
      const cell = await repository.cell.getCell({ coordinates: random_coordinates })
      // Spawns stand on a livable cell (slice 055 §5): no sea, lake, peak, mountain nor drowned city.
      if (!cell.isLivable()) {
        continue
      }
      const city_on_cell = await repository.city.searchByCell({ cell_id: cell.id })
      if (!city_on_cell) {
        return cell
      }
    }
  }

  static async getCellsAround({ coordinates }: { coordinates: Coordinates }): Promise<CellEntity[]> {
    const repository = Factory.getRepository()
    const candidates: Coordinates[] = [
      {
        x: coordinates.x - 1,
        y: coordinates.y
      },
      {
        x: coordinates.x,
        y: coordinates.y - 1
      },
      {
        x: coordinates.x + 1,
        y: coordinates.y
      },
      {
        x: coordinates.x,
        y: coordinates.y + 1
      }
    ]
    const all_coordinates = candidates.filter(cell_coordinates =>
      cell_coordinates.x >= 1
      && cell_coordinates.x <= WORLD_SIZE
      && cell_coordinates.y >= 1
      && cell_coordinates.y <= WORLD_SIZE
    )

    return Promise.all(all_coordinates.map(cell_coordinates => repository.cell.getCell({ coordinates: cell_coordinates })))
  }

  static assertResourceStockMatchesCityCell({
    city,
    city_cell,
    stock
  }: {
    city: CityEntity
    city_cell: CellEntity
    stock: ResourceStockEntity
  }): void {
    if (city.cell_id !== city_cell.id || stock.cell_id !== city_cell.id) {
      throw new Error(WorldError.CELL_CITY_MISMATCH)
    }
  }

  static assertCityResourceStockContext({
    city,
    city_cell,
    stock,
    player_id
  }: {
    city: CityEntity
    city_cell: CellEntity
    stock: ResourceStockEntity
    player_id: string
  }): void {
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }
    AppService.assertResourceStockMatchesCityCell({
      city,
      city_cell,
      stock 
    })
  }

  private static async loadOutpostProductionInputs(outpost_id: string): Promise<{
    outpost: OutpostEntity
    cell: CellEntity
    cultivator: { code: TroopCode; count: number } | undefined
    salvager: { code: TroopCode; count: number } | undefined
  }> {
    const repository = Factory.getRepository()
    const outpost = await repository.outpost.getById(outpost_id)
    const [
      cell,
      troops
    ] = await Promise.all([
      repository.cell.getById(outpost.cell_id),
      repository.troop.listInCell({
        cell_id: outpost.cell_id,
        player_id: outpost.player_id
      })
    ])

    return {
      outpost,
      cell,
      cultivator: TroopService.findByRole({
        troops,
        role: TroopRole.CULTIVATOR
      }),
      salvager: TroopService.findByRole({
        troops,
        role: TroopRole.SALVAGER
      })
    }
  }

  private static computeEnergyConsumptionFromLevels({
    recycling_plant_level,
    mushroom_farm_level,
    central_inductor_level,
    water_purifier_level,
    research_lab_level,
    cloning_factory_level,
    command_center_level,
    reliquary_level = 0
  }: {
    recycling_plant_level: number
    mushroom_farm_level: number
    central_inductor_level: number
    water_purifier_level: number
    research_lab_level: number
    cloning_factory_level: number
    command_center_level: number
    /** Slice 050; missing in older callers = 0. */
    reliquary_level?: number
  }): {
    energy_consumption: number
    non_production_consumption: number
    production_consumption: number
  } {
    const recycling_plant = BuildingService.getEnergyConsumption({
      code: BuildingCode.RECYCLING_PLANT,
      level: recycling_plant_level
    })
    const mushroom_farm = BuildingService.getEnergyConsumption({
      code: BuildingCode.MUSHROOM_FARM,
      level: mushroom_farm_level
    })
    const central_inductor = BuildingService.getEnergyConsumption({
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: central_inductor_level
    })
    const water_purifier = BuildingService.getEnergyConsumption({
      code: BuildingCode.WATER_PURIFIER,
      level: water_purifier_level
    })
    const research_lab = BuildingService.getEnergyConsumption({
      code: BuildingCode.RESEARCH_LAB,
      level: research_lab_level
    })
    const cloning_factory = BuildingService.getEnergyConsumption({
      code: BuildingCode.CLONING_FACTORY,
      level: cloning_factory_level
    })
    const command_center = BuildingService.getEnergyConsumption({
      code: BuildingCode.COMMAND_CENTER,
      level: command_center_level
    })
    const reliquary = BuildingService.getEnergyConsumption({
      code: BuildingCode.RELIQUARY,
      level: reliquary_level
    })

    const production_consumption = recycling_plant + mushroom_farm + central_inductor + water_purifier
    const non_production_consumption = research_lab + cloning_factory + command_center + reliquary

    return {
      energy_consumption: production_consumption + non_production_consumption,
      non_production_consumption,
      production_consumption
    }
  }

  private static async loadCityBuildingLevels(city_id: string): Promise<{
    mushroom_farm_level: number
    recycling_plant_level: number
    central_inductor_level: number
    water_purifier_level: number
    research_lab_level: number
    cloning_factory_level: number
    command_center_level: number
    reliquary_level: number
    solar_panel_level: number
    city_cell: CellEntity
  }> {
    const repository = Factory.getRepository()
    const city = await repository.city.get(city_id)
    const [
      mushroom_farm_level,
      recycling_plant_level,
      central_inductor_level,
      water_purifier_level,
      research_lab_level,
      cloning_factory_level,
      command_center_level,
      reliquary_level,
      solar_panel_level,
      city_cell
    ] = await Promise.all([
      repository.building.getLevel({
        city_id,
        code: BuildingCode.MUSHROOM_FARM
      }),
      repository.building.getLevel({
        city_id,
        code: BuildingCode.RECYCLING_PLANT
      }),
      repository.building.getLevel({
        city_id,
        code: BuildingCode.CENTRAL_INDUCTOR
      }),
      repository.building.getLevel({
        city_id,
        code: BuildingCode.WATER_PURIFIER
      }),
      repository.building.getLevel({
        city_id,
        code: BuildingCode.RESEARCH_LAB
      }),
      repository.building.getLevel({
        city_id,
        code: BuildingCode.CLONING_FACTORY
      }),
      repository.building.getLevel({
        city_id,
        code: BuildingCode.COMMAND_CENTER
      }),
      repository.building.getLevel({
        city_id,
        code: BuildingCode.RELIQUARY
      }),
      repository.building.getLevel({
        city_id,
        code: BuildingCode.SOLAR_PANEL
      }),
      repository.cell.getById(city.cell_id)
    ])

    return {
      mushroom_farm_level,
      recycling_plant_level,
      central_inductor_level,
      water_purifier_level,
      research_lab_level,
      cloning_factory_level,
      command_center_level,
      reliquary_level,
      solar_panel_level,
      city_cell
    }
  }

  private static async getRequirementLevels({
    city_id,
    player_id,
    requirement
  }: {
    city_id: string
    player_id: string
    requirement: RequirementValue
  }): Promise<Levels> {
    const repository = Factory.getRepository()
    const required_building_codes = requirement.buildings.map(req => req.code)
    const required_technology_codes = requirement.technologies.map(req => req.code)
    const [
      buildings,
      technologies
    ] = await Promise.all([
      repository.building.list({
        city_id,
        codes: required_building_codes
      }),
      repository.technology.list({
        player_id,
        codes: required_technology_codes
      })
    ])

    const building_levels: Record<BuildingCode, number> = buildings.reduce((acc, building) => {
      return {
        ...acc,
        [building.code]: building.level
      }
    }, {} as Record<BuildingCode, number>)

    const technology_levels: Record<TechnologyCode, number> = technologies.reduce((acc, technology) => {
      return {
        ...acc,
        [technology.code]: technology.level
      }
    }, {} as Record<TechnologyCode, number>)

    return {
      building: building_levels,
      technology: technology_levels
    }
  }
}

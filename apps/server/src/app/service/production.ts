import { Factory } from '#adapter/factory'
import type { CityEntity } from '#core/city/entity'
import type { FactionCode } from '#core/faction/constant/code'
import type { OutpostEntity } from '#core/outpost/entity'
import { OutpostType } from '#core/outpost/constant/type'
import { PlayerError } from '#core/player/error'
import {
  cityEarningsPerSecond,
  cityEnergyBreakdown,
  cityEnergyConsumptionBreakdown,
  cityProductionBreakdown,
  cityWarehousesCapacity,
  type BuildingLevels,
  type CityEnergyBreakdown,
  type CityEnergyConsumptionBreakdown,
  type CityProductionBreakdown,
  type CityProductionInput,
} from '#core/production/city'
import {
  productionFactionMultipliers,
  productionTechnologyMultipliers,
  technologyLevel,
  type TechnologyLevels,
} from '#core/production/multipliers'
import {
  outpostEarningsPerSecond,
  outpostProductionBreakdown,
  outpostWarehousesCapacity,
  type OutpostProductionBreakdown,
  type OutpostProductionInput,
} from '#core/production/outpost'
import type { ActiveRelicEffect } from '#core/relic/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import { TroopService } from '#core/troop/service'
import type { CellEntity } from '#core/world/cell/entity'
import { WorldError } from '#core/world/error'
import type {
  Resource,
  WarehouseCapacity,
} from '#shared/resource'
import { now } from '#shared/time'

/** A city whose production is read for `player_id` (its owner, except for a few reads on someone else's behalf). */
interface CityProductionTarget {
  city: CityEntity
  player_id: string
}

/** What a player brings to production: technologies, faction, guild water boost and relic effects. */
interface PlayerProductionInputs {
  technology_levels: TechnologyLevels
  faction_code: FactionCode
  guild_water_production: number
  relic_effects: ActiveRelicEffect[]
}

/** Everything the city page shows of production, energy and warehouses, from one load. */
interface CityProduction {
  city: CityEntity
  cell: CellEntity
  breakdown: CityProductionBreakdown
  energy_consumption: CityEnergyConsumptionBreakdown
  energy: CityEnergyBreakdown
  warehouses_capacity: WarehouseCapacity
}

const unique = (values: string[]): string[] => [ ...new Set(values) ]

/**
 * Technologies, factions, guild bonuses and (for cities) relic effects of these players, with one query per kind of
 * data whatever their number (slice 072 §4.2). Players without a `player` row are left out.
 */
async function loadPlayerProductionInputs({
  player_ids,
  at,
  relics,
}: {
  player_ids: string[]
  at: number
  relics: boolean
}): Promise<Map<string, PlayerProductionInputs>> {
  const ids = unique(player_ids)
  const repository = Factory.getRepository()
  const [
    technologies,
    players,
  ] = await Promise.all([
    repository.technology.listByPlayerIds(ids),
    repository.player.listByIds(ids),
  ])
  const technology_levels = new Map<string, TechnologyLevels>(ids.map(player_id => [
    player_id,
    {},
  ]))
  for (const technology of technologies) {
    const levels = technology_levels.get(technology.player_id)
    if (levels) {
      levels[technology.code] = technology.level
    }
  }
  const [
    guild_bonuses,
    relic_effects,
  ] = await Promise.all([
    Factory.getGuildPort().bonusesOf({
      players: ids.map(player_id => ({
        player_id,
        technology_levels: technology_levels.get(player_id) ?? {},
      })),
      at,
    }),
    relics
      ? Factory.getRelicPort().activeEffectsOf({
        player_ids: ids,
        at,
      })
      : Promise.resolve(new Map<string, ActiveRelicEffect[]>()),
  ])
  return new Map(players.map(player => [
    player.id,
    {
      technology_levels: technology_levels.get(player.id) ?? {},
      faction_code: player.faction_code,
      guild_water_production: guild_bonuses.get(player.id)?.water_production ?? 1,
      relic_effects: relic_effects.get(player.id) ?? [],
    },
  ]))
}

/** The cells of these settlements by id, with their effective coefficients (two queries). */
async function loadCells(cell_ids: string[]): Promise<Map<string, CellEntity>> {
  const cells = await Factory.getRepository().cell.listByIds(unique(cell_ids))
  return new Map(cells.map(cell => [
    cell.id,
    cell,
  ]))
}

/** A city's production input and the cell it was read from. */
interface LoadedCityProduction {
  input: CityProductionInput
  cell: CellEntity
}

/**
 * The production inputs of a set of cities (slice 072 §4.2): every building, technology, faction, guild bonus, relic
 * effect and cell in a fixed number of queries; the storm read from the in-memory cache at `at`. Keyed by city id; a
 * city whose player or cell is missing is left out.
 */
export async function loadCityProductionInputs({
  targets,
  at,
}: {
  targets: CityProductionTarget[]
  at: number
}): Promise<Map<string, LoadedCityProduction>> {
  const inputs = new Map<string, LoadedCityProduction>()
  if (targets.length === 0) {
    return inputs
  }
  const [
    buildings,
    cells,
    players,
  ] = await Promise.all([
    Factory.getRepository().building.listByCityIds(unique(targets.map(({ city }) => city.id))),
    loadCells(targets.map(({ city }) => city.cell_id)),
    loadPlayerProductionInputs({
      player_ids: targets.flatMap(({
        city,
        player_id,
      }) => [
        player_id,
        city.player_id,
      ]),
      at,
      relics: true,
    }),
  ])
  const building_levels = new Map<string, BuildingLevels>()
  for (const building of buildings) {
    const levels = building_levels.get(building.city_id) ?? {}
    levels[building.code] = building.level
    building_levels.set(building.city_id, levels)
  }
  const world_events = Factory.getWorldEventService()
  for (const {
    city,
    player_id,
  } of targets) {
    const player = players.get(player_id)
    const owner = players.get(city.player_id)
    const cell = cells.get(city.cell_id)
    if (!player || !owner || !cell) {
      continue
    }
    inputs.set(city.id, {
      cell,
      input: {
        city_id: city.id,
        building_levels: building_levels.get(city.id) ?? {},
        technology_levels: player.technology_levels,
        owner_storage_compression_level: technologyLevel(owner.technology_levels, TechnologyCode.STORAGE_COMPRESSION),
        faction_code: player.faction_code,
        guild_water_production: player.guild_water_production,
        relic_effects: player.relic_effects,
        cell: {
          resource_coefficient: cell.resource_coefficient,
          solar_coefficient: cell.solar_coefficient,
        },
        storm_multiplier: world_events.getProductionMultiplier(cell.coordinates, at),
      },
    })
  }
  return inputs
}

/**
 * The production inputs of a set of outposts (slice 072 §4.2): their owners' technologies, factions and guild bonuses,
 * their cells and the producing stacks on them, in a fixed number of queries; the storm read at `at`. Keyed by outpost
 * id; an outpost whose owner or cell is missing is left out.
 */
export async function loadOutpostProductionInputs({
  outposts,
  at,
}: {
  outposts: OutpostEntity[]
  at: number
}): Promise<Map<string, OutpostProductionInput>> {
  const inputs = new Map<string, OutpostProductionInput>()
  if (outposts.length === 0) {
    return inputs
  }
  const cell_ids = unique(outposts.map(outpost => outpost.cell_id))
  const [
    cells,
    troops,
    players,
  ] = await Promise.all([
    loadCells(cell_ids),
    Factory.getRepository().troop.listByCellIds(cell_ids),
    loadPlayerProductionInputs({
      player_ids: outposts.map(outpost => outpost.player_id),
      at,
      relics: false,
    }),
  ])
  const world_events = Factory.getWorldEventService()
  for (const outpost of outposts) {
    const player = players.get(outpost.player_id)
    const cell = cells.get(outpost.cell_id)
    if (!player || !cell) {
      continue
    }
    const own = troops.filter(troop => troop.cell_id === outpost.cell_id && troop.player_id === outpost.player_id)
    inputs.set(outpost.id, {
      permanent: outpost.type === OutpostType.PERMANENT,
      technology_levels: player.technology_levels,
      faction_code: player.faction_code,
      guild_water_production: player.guild_water_production,
      cell: { resource_coefficient: cell.resource_coefficient },
      cultivator: TroopService.findByRole({
        troops: own,
        role: TroopRole.CULTIVATOR,
      }),
      salvager: TroopService.findByRole({
        troops: own,
        role: TroopRole.SALVAGER,
      }),
      storm_multiplier: world_events.getProductionMultiplier(cell.coordinates, at),
    })
  }
  return inputs
}

/**
 * Single-settlement production reads (slice 072 §4.4): the same loader with one id and the same pure functions as the
 * gathering pulse, so the numbers a player reads are the ones gathered.
 */
export class ProductionService {
  private static async cityInput({
    city,
    player_id,
    at,
  }: CityProductionTarget & { at: number }): Promise<LoadedCityProduction> {
    const loaded = (await loadCityProductionInputs({
      targets: [
        {
          city,
          player_id,
        },
      ],
      at,
    })).get(city.id)
    if (!loaded) {
      throw new Error((await Factory.getRepository().cell.listByIds([ city.cell_id ])).length === 0 ? WorldError.CELL_NOT_FOUND : PlayerError.NOT_FOUND)
    }
    return loaded
  }

  private static async outpostInput({
    outpost_id,
    at,
  }: { outpost_id: string, at: number }): Promise<OutpostProductionInput> {
    const outpost = await Factory.getRepository().outpost.getById(outpost_id)
    const input = (await loadOutpostProductionInputs({
      outposts: [ outpost ],
      at,
    })).get(outpost.id)
    if (!input) {
      throw new Error((await Factory.getRepository().cell.listByIds([ outpost.cell_id ])).length === 0 ? WorldError.CELL_NOT_FOUND : PlayerError.NOT_FOUND)
    }
    return input
  }

  /** Production breakdown, energy and warehouses of a city, read for `player_id`, from one load. */
  static async getCityProduction({
    city_id,
    player_id,
  }: {
    city_id: string
    player_id: string
  }): Promise<CityProduction> {
    const at = now()
    const city = await Factory.getRepository().city.get(city_id)
    const {
      input,
      cell,
    } = await this.cityInput({
      city,
      player_id,
      at,
    })
    return {
      city,
      cell,
      breakdown: cityProductionBreakdown(input),
      energy_consumption: cityEnergyConsumptionBreakdown(input),
      energy: cityEnergyBreakdown(input),
      warehouses_capacity: cityWarehousesCapacity(input),
    }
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
    const city = await Factory.getRepository().city.get(city_id)
    return cityEarningsPerSecond((await this.cityInput({
      city,
      player_id,
      at: now(),
    })).input, { world_events })
  }

  static async getCityEnergyConsumptionBreakdown({
    city_id,
    player_id,
  }: {
    city_id: string
    player_id: string
  }): Promise<CityEnergyConsumptionBreakdown> {
    const city = await Factory.getRepository().city.get(city_id)
    return cityEnergyConsumptionBreakdown((await this.cityInput({
      city,
      player_id,
      at: now(),
    })).input)
  }

  /** Warehouses only need the city's buildings and its owner's « Stockage compressé ». */
  static async getCityWarehousesCapacity({ city_id }: { city_id: string }): Promise<WarehouseCapacity> {
    const repository = Factory.getRepository()
    const city = await repository.city.get(city_id)
    const [
      buildings,
      technologies,
    ] = await Promise.all([
      repository.building.listByCityIds([ city.id ]),
      repository.technology.listByPlayerIds([ city.player_id ]),
    ])
    return cityWarehousesCapacity({
      building_levels: Object.fromEntries(buildings.map(building => [
        building.code,
        building.level,
      ])),
      owner_storage_compression_level: technologies.find(technology => technology.code === TechnologyCode.STORAGE_COMPRESSION)?.level ?? 0,
    })
  }

  static async getOutpostProductionBreakdown({ outpost_id }: { outpost_id: string }): Promise<OutpostProductionBreakdown> {
    return outpostProductionBreakdown(await this.outpostInput({
      outpost_id,
      at: now(),
    }))
  }

  static async getOutpostEarningsBySecond({
    outpost_id,
    world_events = true,
  }: {
    outpost_id: string
    /** Apply world event regions (slice 053 storm); rewards based on production ignore them. */
    world_events?: boolean
  }): Promise<Resource> {
    return outpostEarningsPerSecond(await this.outpostInput({
      outpost_id,
      at: now(),
    }), { world_events })
  }

  static async getOutpostWarehousesCapacity({ player_id }: { player_id: string }): Promise<WarehouseCapacity> {
    const logistics_level = await Factory.getRepository().technology.getLevel({
      player_id,
      code: TechnologyCode.OUTPOST_LOGISTICS,
    })
    return outpostWarehousesCapacity({ [TechnologyCode.OUTPOST_LOGISTICS]: logistics_level })
  }

  private static async playerInputs(player_id: string): Promise<PlayerProductionInputs> {
    const player = (await loadPlayerProductionInputs({
      player_ids: [ player_id ],
      at: now(),
      relics: false,
    })).get(player_id)
    if (!player) {
      throw new Error(PlayerError.NOT_FOUND)
    }
    return player
  }

  /** `advanced_recycling` / `agronomy` / `plasma_containment` multipliers (slice 027). */
  static async getProductionTechnologyMultipliers({ player_id }: { player_id: string }): Promise<Resource> {
    return productionTechnologyMultipliers((await this.playerInputs(player_id)).technology_levels)
  }

  /** The player's faction production modifier (slice 036), with the Marchands water boost (slice 056). */
  static async getProductionFactionMultipliers({ player_id }: { player_id: string }): Promise<Resource> {
    return productionFactionMultipliers(await this.playerInputs(player_id))
  }
}

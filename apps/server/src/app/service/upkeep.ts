import { Factory } from '#app/factory'
import type { UpkeepStackRow } from '#app/port/repository/player-upkeep'
import { loadCityProductionInputs } from '#app/service/production'
import { BuildingCode } from '#core/building/constant/code'
import type { CityEntity } from '#core/city/entity'
import { cityEarningsPerSecond } from '#core/production/city'
import { TechnologyCode } from '#core/technology/constant/code'
import { UPKEEP_FREE_PERIOD_MS } from '#core/troop/constant/upkeep'
import type { TroopCode } from '#core/troop/constant/code'
import type { Coordinates } from '#core/world/value/coordinates'
import {
  initialUpkeepState,
  stackUpkeep,
  NO_UPKEEP,
  playerUpkeep,
  type PlayerUpkeepRates,
  type PlayerUpkeepState,
  type UpkeepLevels,
  type UpkeepPosition,
  upkeepPosition,
  upkeepShares,
  type UpkeepShares,
} from '#core/troop/upkeep'
import { gameTimeScale } from '#shared/game-time-scale'

/** The shares of a Player with neither troops nor cities. */
export const NO_READING_SHARES: UpkeepShares = {
  fed: true,
  shares: new Map(),
  deficit: 0,
  reserves_hours: null,
}

/** One game hour in real milliseconds. */
export const gameHourMs = (): number => 3_600_000 / gameTimeScale

/** A stack of the Player with its upkeep position. */
export interface PositionedStack extends UpkeepStackRow {
  position: UpkeepPosition
  refectory_level: number
}

/** A city of the Player as the upkeep reads it. */
export interface UpkeepCityReading {
  city: CityEntity
  /** Gross mushroom production per game hour (storm included). */
  production_per_hour: number
  /** Mushroom stock as last gathered, `null` without a stock row. */
  stock: { id: string, mushroom: number } | null
  refectory_level: number
}

/** Everything the upkeep knows of one Player at one instant. */
export interface PlayerUpkeepReading {
  player_id: string
  stacks: PositionedStack[]
  levels: UpkeepLevels
  rates: PlayerUpkeepRates
  cities: UpkeepCityReading[]
  /** `ΣP` per game hour. */
  production_per_hour: number
  shares: UpkeepShares
}

const unique = (values: string[]): string[] => [ ...new Set(values) ]

/**
 * The Upkeep of a set of Players (every Player with troops or cities when `player_id` is omitted), in a fixed number of
 * queries (§2.1): the grouped troops, the cities, the open occupations, the Réfectoire levels, the technologies, the
 * city productions (the 072 loader) and the mushroom stocks.
 */
export async function readUpkeep({
  player_id,
  at,
}: {
  player_id?: string
  at: number
}): Promise<Map<string, PlayerUpkeepReading>> {
  const repository = Factory.getRepository()
  const [
    rows,
    all_cities,
    occupations,
  ] = await Promise.all([
    repository.player_upkeep.listStacks(player_id ? { player_id } : {}),
    repository.city.listAll(),
    repository.occupation.listOpen(),
  ])
  const city_by_cell = new Map(all_cities.map(city => [
    city.cell_id,
    city,
  ]))
  const occupier_by_cell = new Map(occupations.map(occupation => [
    occupation.cell_id,
    occupation.occupier_player_id,
  ]))
  const player_ids = unique(player_id
    ? [ player_id ]
    : [
      ...rows.map(row => row.player_id),
      ...all_cities.map(city => city.player_id),
    ])
  const wanted = new Set(player_ids)
  const own_cities = all_cities.filter(city => wanted.has(city.player_id))
  const host_city_ids = rows
    .map(row => row.cell_id ? city_by_cell.get(row.cell_id)?.id : undefined)
    .filter((id): id is string => Boolean(id))
  const [
    buildings,
    technologies,
    production_inputs,
    stocks,
  ] = await Promise.all([
    repository.building.listByCityIds(unique([
      ...own_cities.map(city => city.id),
      ...host_city_ids,
    ])),
    repository.technology.listByPlayerIds(player_ids),
    loadCityProductionInputs({
      targets: own_cities.map(city => ({
        city,
        player_id: city.player_id,
      })),
      at,
    }),
    repository.resource_stock.listByCellIds(own_cities.map(city => city.cell_id)),
  ])
  const refectory = new Map<string, number>()
  for (const building of buildings) {
    if (building.code === BuildingCode.REFECTORY) {
      refectory.set(building.city_id, building.level)
    }
  }
  const levels = new Map<string, UpkeepLevels>()
  for (const technology of technologies) {
    const entry = levels.get(technology.player_id) ?? {
      rationing_level: 0,
      field_rations_level: 0,
    }
    if (technology.code === TechnologyCode.RATIONING) {
      entry.rationing_level = technology.level
    } else if (technology.code === TechnologyCode.FIELD_RATIONS) {
      entry.field_rations_level = technology.level
    }
    levels.set(technology.player_id, entry)
  }
  const stock_by_cell = new Map(stocks.map(stock => [
    stock.cell_id,
    stock,
  ]))

  const readings = new Map<string, PlayerUpkeepReading>()
  for (const id of player_ids) {
    const player_levels = levels.get(id) ?? {
      rationing_level: 0,
      field_rations_level: 0,
    }
    const stacks: PositionedStack[] = rows.filter(row => row.player_id === id).map(row => {
      const city = row.cell_id ? city_by_cell.get(row.cell_id) ?? null : null
      return {
        ...row,
        ...upkeepPosition({
          in_movement: row.cell_id === null,
          city: city
            ? {
              owner_player_id: city.player_id,
              refectory_level: refectory.get(city.id) ?? 0,
              occupier_player_id: occupier_by_cell.get(city.cell_id) ?? null,
            }
            : null,
        }),
      }
    })
    const cities: UpkeepCityReading[] = own_cities.filter(city => city.player_id === id).map(city => {
      const input = production_inputs.get(city.id)
      const stock = stock_by_cell.get(city.cell_id)
      return {
        city,
        production_per_hour: input ? cityEarningsPerSecond(input.input).mushroom * gameHourMs() / 1000 : 0,
        stock: stock
          ? {
            id: stock.id,
            mushroom: stock.mushroom,
          }
          : null,
        refectory_level: refectory.get(city.id) ?? 0,
      }
    })
    const rates = stacks.length > 0 ? playerUpkeep(stacks, player_levels) : { ...NO_UPKEEP }
    const production_per_hour = cities.reduce((sum, city) => sum + city.production_per_hour, 0)
    readings.set(id, {
      player_id: id,
      stacks,
      levels: player_levels,
      rates,
      cities,
      production_per_hour,
      shares: upkeepShares(cities.map(city => ({
        city_id: city.city.id,
        production: city.production_per_hour,
        stock: city.stock?.mushroom ?? 0,
      })), rates.total),
    })
  }
  return readings
}

/** A city's Upkeep share as `GET /city/:city_id` sends it (§8). */
export interface CityUpkeepShare {
  /** Mushroom per real second this city pays (the HUD's net rate subtracts it once `charged`). */
  mushroom_per_second: number
  /** `false` during the display-only grace: the share is shown but not taken. */
  charged: boolean
}

/** The share of one city of `player_id` (§1.3), per real second. */
export async function cityUpkeepShare({
  city_id,
  player_id,
  at,
}: {
  city_id: string
  player_id: string
  at: number
}): Promise<CityUpkeepShare> {
  const [
    readings,
    state,
  ] = await Promise.all([
    readUpkeep({
      player_id,
      at,
    }),
    upkeepStateOf({
      player_id,
      at,
    }),
  ])
  const share = readings.get(player_id)?.shares.shares.get(city_id) ?? 0
  return {
    mushroom_per_second: share * 1000 / gameHourMs(),
    charged: at >= state.charge_from,
  }
}

/**
 * The Upkeep of the units a movement would take (§8, send wizard summary): En campagne with the Player's Vivres de
 * campagne, and En ville for comparison with the origin city's Réfectoire (0 elsewhere).
 */
export async function movementUpkeep({
  player_id,
  troops,
  origin,
}: {
  player_id: string
  troops: { code: TroopCode, count: number }[]
  origin: Coordinates
}): Promise<{ upkeep_per_hour: number, upkeep_per_hour_en_ville: number }> {
  const repository = Factory.getRepository()
  const counted = troops.filter(troop => troop.count > 0)
  if (counted.length === 0) {
    return {
      upkeep_per_hour: 0,
      upkeep_per_hour_en_ville: 0,
    }
  }
  const [
    technologies,
    cell,
  ] = await Promise.all([
    repository.technology.listByPlayerIds([ player_id ]),
    repository.cell.getCell({ coordinates: origin }).catch(() => null),
  ])
  const city = cell ? await repository.city.searchByCell({ cell_id: cell.id }) : null
  const refectory_level = city && city.player_id === player_id
    ? (await repository.building.listByCityIds([ city.id ])).find(building => building.code === BuildingCode.REFECTORY)?.level ?? 0
    : 0
  const levels = {
    rationing_level: technologies.find(technology => technology.code === TechnologyCode.RATIONING)?.level ?? 0,
    field_rations_level: technologies.find(technology => technology.code === TechnologyCode.FIELD_RATIONS)?.level ?? 0,
  }
  const sum = (position: 'en_ville' | 'en_campagne'): number => counted.reduce((total, troop) => total + stackUpkeep({
    ...troop,
    position,
    refectory_level,
    levels,
  }), 0)
  return {
    upkeep_per_hour: sum('en_campagne'),
    upkeep_per_hour_en_ville: sum('en_ville'),
  }
}

/** The Player's row, or a new one charged 72 h from `at` (a missing row is never written by a read). */
export async function upkeepStateOf({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<PlayerUpkeepState> {
  return await Factory.getRepository().player_upkeep.get(player_id) ?? initialUpkeepState({
    player_id,
    at,
    free_period_ms: UPKEEP_FREE_PERIOD_MS,
  })
}

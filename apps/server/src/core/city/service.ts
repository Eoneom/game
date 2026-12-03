import {
  CITY_COUNT_LIMIT,
  MAIN_CITY_CELL_BUILDING_COUNT
} from '#core/city/constant'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'

export class CityService {
  static getCountLimit(): number {
    return CITY_COUNT_LIMIT
  }

  static isLimitReached(cities_count: number): boolean {
    return cities_count >= CITY_COUNT_LIMIT
  }

  static getMaximumBuildingLevels(): number {
    return MAIN_CITY_CELL_BUILDING_COUNT
  }

  static settle({
    name,
    player_id,
    cell_id,
    does_city_exist,
    claimed_since,
  }: {
    name: string,
    player_id: string,
    cell_id: string,
    does_city_exist: boolean
    /** Founding time: the claim starts then (slice 065). */
    claimed_since?: number
  }): CityEntity {
    if (does_city_exist) {
      throw new Error(CityError.ALREADY_EXISTS)
    }

    return CityEntity.initCity({
      name,
      player_id,
      cell_id,
      claimed_since,
    })
  }
}

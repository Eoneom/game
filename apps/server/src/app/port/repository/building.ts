import { BuildingEntity } from '#core/building/entity'
import { GenericRepository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'

export type BuildingRepository = GenericRepository<BuildingEntity> & {
  list(query: {
    city_id: string,
    codes?: BuildingCode[]
  }): Promise<BuildingEntity[]>

  get(query: { city_id: string, code: BuildingCode }): Promise<BuildingEntity>
  getById(id: string): Promise<BuildingEntity>
  getInCity(query: { city_id: string, code: BuildingCode }): Promise<BuildingEntity>
  getLevel(query: { city_id: string, code: BuildingCode }): Promise<number>

  getTotalLevels(query: { city_id: string }): Promise<number>

  /** Every building row of these cities in one query (gathering pulse, slice 072). */
  listByCityIds(city_ids: string[]): Promise<BuildingEntity[]>

  /** Total building levels per city, Enceinte included, in one grouped query (map size hint, slice 044). */
  sumLevelsByCityIds(city_ids: string[]): Promise<{ city_id: string, total: number }[]>

  /** Sum of one building code's levels over every city the player owns. */
  getTotalLevelForPlayer(query: { player_id: string, code: BuildingCode }): Promise<number>

  /** Highest finished level of each building code over the player's cities (slice 052 `building_level:*` metrics). */
  getMaxLevelsForPlayer(query: { player_id: string }): Promise<Partial<Record<BuildingCode, number>>>
}

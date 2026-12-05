import { TechnologyEntity } from '#core/technology/entity'
import { GenericRepository } from '#app/port/repository/generic'
import { TechnologyCode } from '#core/technology/constant/code'

export type TechnologyRepository = GenericRepository<TechnologyEntity> & {
  get(query: { player_id: string, code: TechnologyCode }): Promise<TechnologyEntity>
  getById(id: string): Promise<TechnologyEntity>
  getLevel(query: { player_id: string, code: TechnologyCode }): Promise<number>

  /** Every technology row of these players in one query (gathering pulse, slice 072). */
  listByPlayerIds(player_ids: string[]): Promise<TechnologyEntity[]>

  list(query: {
    player_id: string,
    codes?: TechnologyCode[]
  }): Promise<TechnologyEntity[]>
}

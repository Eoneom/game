import { GenericRepository } from '#app/port/repository/generic'
import { MovementEntity } from '#core/troop/movement/entity'

export type MovementRepository = GenericRepository<MovementEntity> & {
  getById(id: string): Promise<MovementEntity>

  /** Locks the row for the rest of the transaction (slice 068: halts, redirections, encounters). */
  getByIdForUpdate(id: string): Promise<MovementEntity>

  list(query: { player_id: string }): Promise<MovementEntity[]>

  /** `intercept` movements aimed at a movement (slice 068 §6). */
  listByTarget(query: { target_movement_id: string }): Promise<MovementEntity[]>

  /** `intercept` movements of other players aimed at one of the player's movements (slice 068 §6.3, « Entrants »). */
  listInterceptionsAimedAt(query: { player_id: string }): Promise<MovementEntity[]>

  /** Every movement of the world still travelling at `at` (`arrive_at` after it, slice 064 sightings). */
  listInFlight(query: { at: number }): Promise<MovementEntity[]>

  /** Movements counted toward the cap (slice 028): exchange convoys and their return trips excluded (slice 035). */
  countByPlayer(query: { player_id: string }): Promise<number>

  /**
   * `attack` movements of other players whose destination cell holds one of the player's cities,
   * outposts or stationary troops (slice 030). Arrived attacks are included; callers drop hidden ones.
   */
  listIncomingAttacks(query: { player_id: string }): Promise<MovementEntity[]>
}

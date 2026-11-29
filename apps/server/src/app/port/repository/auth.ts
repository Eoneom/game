import { AuthEntity } from '#core/auth/entity'
import { GenericRepository } from '#app/port/repository/generic'

export type AuthRepository = GenericRepository<AuthEntity> & {
  /** The session whose token hashes to `token_hash`; `auth:not-found` otherwise. */
  getByTokenHash(token_hash: string): Promise<AuthEntity>
  /** Deletes sessions past their absolute expiry (`at`) or idle since `idle_before`; returns the count. */
  deleteExpired(args: { at: number, idle_before: number }): Promise<number>
  /** Deletes every session of a player (password change); returns the count. */
  deleteByPlayer(player_id: string): Promise<number>
}

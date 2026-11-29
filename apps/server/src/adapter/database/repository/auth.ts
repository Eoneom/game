import { AuthEntity } from '#core/auth/entity'
import { AuthRepository } from '#app/port/repository/auth'
import { PostgreSQLGenericRepository } from '#adapter/database/repository/generic'
import { AuthError } from '#core/auth/error'
import type { DB } from '#adapter/database/types'
import {
  Insertable,
  Kysely,
  Selectable
} from 'kysely'
import {
  fromTimestampRequired,
  toTimestampRequired
} from '#adapter/database/repository/shared/time'

export class PostgresAuthRepository
  extends PostgreSQLGenericRepository<'auth', AuthEntity>
  implements AuthRepository {

  constructor(db: Kysely<DB>) {
    super(db, 'auth', AuthError.NOT_FOUND)
  }

  async getByTokenHash(token_hash: string): Promise<AuthEntity> {
    const row = await this.db
      .selectFrom('auth')
      .selectAll()
      .where('token_hash', '=', token_hash)
      .executeTakeFirst()

    if (!row) {
      throw new Error(AuthError.NOT_FOUND)
    }

    return this.buildFromRow(row)
  }

  async deleteExpired({
    at, idle_before
  }: { at: number, idle_before: number }): Promise<number> {
    const result = await this.db
      .deleteFrom('auth')
      .where(eb => eb.or([
        eb('expires_at', '<=', toTimestampRequired(at)),
        eb('last_action_at', '<=', toTimestampRequired(idle_before)),
      ]))
      .executeTakeFirst()

    return Number(result.numDeletedRows)
  }

  async deleteByPlayer(player_id: string): Promise<number> {
    const result = await this.db
      .deleteFrom('auth')
      .where('player_id', '=', player_id)
      .executeTakeFirst()

    return Number(result.numDeletedRows)
  }

  protected buildFromRow(row: Selectable<DB['auth']>): AuthEntity {
    return AuthEntity.create({
      id: row.id,
      player_id: row.player_id,
      token_hash: row.token_hash,
      created_at: fromTimestampRequired(row.created_at),
      expires_at: fromTimestampRequired(row.expires_at),
      last_action_at: fromTimestampRequired(row.last_action_at)
    })
  }

  protected toRow(entity: AuthEntity): Insertable<DB['auth']> {
    return {
      id: entity.id,
      player_id: entity.player_id,
      token_hash: entity.token_hash,
      created_at: toTimestampRequired(entity.created_at),
      expires_at: toTimestampRequired(entity.expires_at),
      last_action_at: toTimestampRequired(entity.last_action_at)
    }
  }
}

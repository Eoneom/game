import {
  id, generateToken, hashToken
} from '#shared/identification'
import { BaseEntity } from '#core/type/base/entity'
import {
  SESSION_ABSOLUTE_LIFETIME_MS,
  SESSION_IDLE_LIFETIME_MS,
  SESSION_LAST_ACTION_PRECISION_MS
} from '#core/auth/constant'

type AuthEntityProps = BaseEntity & {
  player_id: string
  /** SHA-256 of the session token (slice 062); the token itself is never stored. */
  token_hash: string
  created_at: number
  /** Absolute expiry: `created_at` + 30 days. */
  expires_at: number
  last_action_at: number
}

/** A player session (slice 002, hardened in slice 062). */
export class AuthEntity extends BaseEntity {
  readonly player_id: string
  readonly token_hash: string
  readonly created_at: number
  readonly expires_at: number
  readonly last_action_at: number

  private constructor({
    id,
    player_id,
    token_hash,
    created_at,
    expires_at,
    last_action_at
  }: AuthEntityProps) {
    super({ id })

    this.player_id = player_id
    this.token_hash = token_hash
    this.created_at = created_at
    this.expires_at = expires_at
    this.last_action_at = last_action_at
  }

  /** Expired once past its absolute expiry or after 7 days without any action. */
  isExpired(at: number): boolean {
    return at >= this.expires_at || at - this.last_action_at >= SESSION_IDLE_LIFETIME_MS
  }

  /** The last action is stored at most once a minute: idle expiry counts in days. */
  needsLastActionUpdate(action_at: number): boolean {
    return action_at - this.last_action_at >= SESSION_LAST_ACTION_PRECISION_MS
  }

  updateLastAction(action_at: number): AuthEntity {
    return new AuthEntity({
      ...this,
      last_action_at: action_at
    })
  }

  static create(props: AuthEntityProps): AuthEntity {
    return new AuthEntity(props)
  }

  /** A new session and its token: the token goes to the client once, only the entity (its hash) is stored. */
  static generate({
    player_id, at
  }: { player_id: string, at: number }): { auth: AuthEntity, token: string } {
    const token = generateToken()
    return {
      token,
      auth: new AuthEntity({
        id: id(),
        player_id,
        token_hash: hashToken(token),
        created_at: at,
        expires_at: at + SESSION_ABSOLUTE_LIFETIME_MS,
        last_action_at: at
      })
    }
  }
}

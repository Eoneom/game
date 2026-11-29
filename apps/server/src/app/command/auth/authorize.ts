import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { AuthError } from '#core/auth/error'
import { hashToken } from '#shared/identification'

export interface AuthorizeAuthParams {
  token: string
  action_at: number
}

export interface AuthorizeAuthResult {
  player_id: string
}

/**
 * Resolves a session token to its player (slice 002). Slice 062: looked up by hash, refused with `auth:not-found` once
 * expired (30 days absolute, 7 days idle); the last action is stored at most once a minute.
 */
export async function authorizeAuth({
  token,
  action_at,
}: AuthorizeAuthParams): Promise<AuthorizeAuthResult> {
  return runCommand('auth:authorize', async () => {
    const repository = Factory.getRepository()

    const auth = await repository.auth.getByTokenHash(hashToken(token))
    if (auth.isExpired(action_at)) {
      throw new Error(AuthError.NOT_FOUND)
    }

    if (auth.needsLastActionUpdate(action_at)) {
      await repository.auth.updateOne(auth.updateLastAction(action_at))
    }

    return { player_id: auth.player_id }
  })
}

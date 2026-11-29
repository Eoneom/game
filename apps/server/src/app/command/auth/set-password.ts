import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { assertPasswordAllowed } from '#core/auth/password'
import { PlayerError } from '#core/player/error'
import { hashPassword } from '#shared/password'

export interface SetPlayerPasswordParams {
  player_name: string
  password: string
}

/**
 * Operator command (slice 062, `admin:set-password`): sets the password of an existing human player and ends all their
 * sessions. System-controlled players never get one.
 */
export async function setPlayerPassword({
  player_name, password
}: SetPlayerPasswordParams): Promise<{ revoked_session_count: number }> {
  assertPasswordAllowed(password)
  const password_hash = await hashPassword(password)

  return runCommand('auth:set-password', async () => {
    const repository = Factory.getRepository()
    const player = await repository.player.getByName(player_name)
    if (player.system_controlled) {
      throw new Error(PlayerError.SYSTEM_CONTROLLED)
    }

    await repository.player.setPasswordHash({
      player_id: player.id,
      password_hash
    })
    const revoked_session_count = await repository.auth.deleteByPlayer(player.id)
    return { revoked_session_count }
  })
}

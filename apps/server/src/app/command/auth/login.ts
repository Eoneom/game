import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { AuthEntity } from '#core/auth/entity'
import { AuthError } from '#core/auth/error'
import { PlayerError } from '#core/player/error'
import {
  dummyPasswordHash, verifyPassword
} from '#shared/password'
import { now } from '#shared/time'

export interface LoginAuthParams {
  player_name: string
  password: string
}

export interface LoginAuthResult {
  token: string
}

/**
 * Name + password login (slice 062). An unknown name, a system-controlled player, a player without password and a
 * wrong password all fail with `auth:invalid-credentials` after one scrypt verification, so neither the code nor the
 * timing tells which names exist. The check runs before the transaction (scrypt is slow on purpose).
 */
export async function loginAuth({
  player_name, password
}: LoginAuthParams): Promise<LoginAuthResult> {
  const repository = Factory.getRepository()

  let player = null
  try {
    player = await repository.player.getByName(player_name)
  } catch (err) {
    if (!(err instanceof Error) || err.message !== PlayerError.NOT_FOUND) {
      throw err
    }
  }

  const stored_hash = player && !player.system_controlled
    ? await repository.player.getPasswordHash(player.id)
    : null
  const matches = await verifyPassword(password, stored_hash ?? await dummyPasswordHash())
  if (!player || !stored_hash || !matches) {
    throw new Error(AuthError.INVALID_CREDENTIALS)
  }
  const player_id = player.id

  return runCommand('auth:login', async () => {
    const {
      auth, token
    } = AuthEntity.generate({
      player_id,
      at: now()
    })
    await Factory.getRepository().auth.create(auth)

    return { token }
  })
}

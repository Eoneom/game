import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { bootstrapPlayer } from '#command/player/bootstrap'
import { assertPasswordAllowed } from '#core/auth/password'
import { FactionService } from '#core/faction/service'
import { hashPassword } from '#shared/password'

export interface SignupAuthParams {
  city_name: string
  player_name: string
  faction_code: string
  password: string
}

export interface SignupAuthResult {
  player_id: string
  city_id: string
}

/** Creates a human player with a password (slice 062); the client logs in right after. */
export async function signupAuth({
  player_name,
  city_name,
  faction_code,
  password,
}: SignupAuthParams): Promise<SignupAuthResult> {
  FactionService.assertPlayable(faction_code)
  assertPasswordAllowed(password)
  // Hashed before the transaction: scrypt takes tens of milliseconds of CPU.
  const password_hash = await hashPassword(password)

  return runCommand('auth:signup', async () => {
    const created = await bootstrapPlayer({
      player_name,
      city_name,
      faction_code,
      system_controlled: false
    })

    await Factory.getRepository().player.setPasswordHash({
      player_id: created.player_id,
      password_hash
    })

    return created
  })
}

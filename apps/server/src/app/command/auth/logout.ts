import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { hashToken } from '#shared/identification'

export interface LogoutAuthParams {
  token: string
}

/** Deletes the session of this token; an unknown token is not an error. */
export async function logoutAuth({ token }: LogoutAuthParams): Promise<void> {
  return runCommand('auth:logout', async () => {
    const repository = Factory.getRepository()

    let auth
    try {
      auth = await repository.auth.getByTokenHash(hashToken(token))
    } catch {
      return
    }

    await repository.auth.delete(auth.id)
  })
}

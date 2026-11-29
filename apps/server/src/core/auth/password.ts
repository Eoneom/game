import {
  PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH
} from '#core/auth/constant'
import { AuthError } from '#core/auth/error'

/** Length rule of a new password (slice 062), counted in characters (code points). */
export function assertPasswordAllowed(password: string): void {
  const length = [ ...password ].length
  if (length < PASSWORD_MIN_LENGTH) {
    throw new Error(AuthError.PASSWORD_TOO_SHORT)
  }
  if (length > PASSWORD_MAX_LENGTH) {
    throw new Error(AuthError.PASSWORD_TOO_LONG)
  }
}

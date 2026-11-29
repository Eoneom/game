/** Relative imports only: shared with the API client. */
export enum AuthError {
  /** Unknown, expired or revoked session: the web client clears its token (slice 062). */
  NOT_FOUND = 'auth:not-found',
  /** Wrong player name or wrong password: the same code, so names cannot be probed (slice 062). */
  INVALID_CREDENTIALS = 'auth:invalid-credentials',
  PASSWORD_TOO_SHORT = 'auth:password-too-short',
  PASSWORD_TOO_LONG = 'auth:password-too-long',
}

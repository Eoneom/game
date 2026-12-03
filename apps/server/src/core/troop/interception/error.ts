/** Interception errors (slice 068 §6.1). Relative imports only: re-exported by the API client. */
export enum InterceptError {
  /** The target is not in flight any more, or is in a battle. */
  TARGET_NOT_FOUND = 'intercept:target-not-found',
  /** The sender cannot see the target now: answered like a missing movement so its existence does not leak. */
  TARGET_NOT_VISIBLE = 'intercept:target-not-visible',
  /** Exchange convoys and hordes cannot be intercepted. */
  TARGET_PROTECTED = 'intercept:target-protected',
  /** No cell of the target's path is reached strictly before the target. */
  TOO_SLOW = 'intercept:too-slow',
}

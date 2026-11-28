/** Server-side randomness of exploration (slice 049): `crypto` in production, injected in tests. */
export interface RandomSource {
  /** Uniform in [0, 1). */
  next(): number
  /** Uniform integer in [min, max]. */
  int(min: number, max: number): number
  /** A fresh seed for a site event (non-negative integer below 2^31). */
  seed(): number
}

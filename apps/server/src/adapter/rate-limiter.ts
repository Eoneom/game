import { RateLimiter } from '#app/port/rate-limiter'
import { now } from '#shared/time'

/** Keys whose last hit is older than their window are forgotten at most this often (slice 062). */
const SWEEP_INTERVAL_MS = 60_000

type KeyHits = {
  window_ms: number
  hits: number[]
}

/**
 * Sliding window kept in process memory (single server today, slice 032). Slice 062 reuses it for the HTTP limits
 * (login, signup, general API) and sweeps idle keys so per-IP keys do not pile up. A shared store is left to slice 038.
 */
export class RateLimiterInMemory implements RateLimiter {
  private keys = new Map<string, KeyHits>()
  private clock: () => number
  private last_sweep_at: number

  constructor({ clock = now }: { clock?: () => number } = {}) {
    this.clock = clock
    this.last_sweep_at = clock()
  }

  tryConsume({
    key,
    window_ms,
    max = 1
  }: {
    key: string
    window_ms: number
    max?: number
  }): boolean {
    const at = this.clock()
    this.sweep(at)
    const recent = (this.keys.get(key)?.hits ?? []).filter(hit_at => at - hit_at < window_ms)

    if (recent.length >= max) {
      this.keys.set(key, {
        window_ms,
        hits: recent
      })
      return false
    }

    recent.push(at)
    this.keys.set(key, {
      window_ms,
      hits: recent
    })
    return true
  }

  /** Number of keys kept (tests). */
  size(): number {
    return this.keys.size
  }

  private sweep(at: number): void {
    if (at - this.last_sweep_at < SWEEP_INTERVAL_MS) {
      return
    }
    this.last_sweep_at = at
    this.keys.forEach(({
      window_ms, hits
    }, key) => {
      const last_hit_at = hits[hits.length - 1]
      if (last_hit_at === undefined || at - last_hit_at >= window_ms) {
        this.keys.delete(key)
      }
    })
  }
}

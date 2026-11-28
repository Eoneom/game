/** Deterministic random stream for site events (slice 049): every roll derives from the seed drawn at arrival. */
export interface SeededRandom {
  /** Uniform in [0, 1). */
  next(): number
  /** Uniform integer in [min, max]. */
  int(min: number, max: number): number
}

/** FNV-1a 32-bit hash of a string. */
const fnv1a = (text: string): number => {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Stream for `(seed, salt)`: e.g. the draw (`draw`), one choice (`choice:<id>`), an anchor (`anchor:<chain>`). */
export const createSeededRandom = (seed: number, salt: string): SeededRandom => {
  let state = fnv1a(`${seed}:${salt}`)
  const next = (): number => {
    // mulberry32
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
  }
}

/** Weighted pick; `null` on an empty list or when every weight is 0. */
export const pickWeighted = <T>(items: T[], weight: (item: T) => number, random: SeededRandom): T | null => {
  const total = items.reduce((sum, item) => sum + Math.max(0, weight(item)), 0)
  if (total <= 0) {
    return null
  }
  let roll = random.next() * total
  for (const item of items) {
    roll -= Math.max(0, weight(item))
    if (roll < 0) {
      return item
    }
  }
  return items[items.length - 1]
}

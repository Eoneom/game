/** 32-bit hash of a seed and a salt (FNV-1a), so each generation step draws from its own stream. */
export const hashSeed = (seed: number, salt: string): number => {
  let hash = (2166136261 ^ (seed >>> 0)) >>> 0
  for (let index = 0; index < salt.length; index += 1) {
    hash ^= salt.charCodeAt(index)
    hash = Math.imul(hash, 16777619) >>> 0
  }
  hash ^= seed >>> 16
  return Math.imul(hash, 2246822507) >>> 0
}

/** Seeded uniform stream in [0, 1) (mulberry32). */
export const seededStream = (seed: number): () => number => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** Uniform value in [0, 1) for one cell, without state: the per-cell noise of the coefficients. */
export const cellUnit = (seed: number, index: number): number => {
  let value = (Math.imul(index + 1, 0x9E3779B1) ^ seed) >>> 0
  value = Math.imul(value ^ (value >>> 16), 0x85EBCA6B) >>> 0
  value = Math.imul(value ^ (value >>> 13), 0xC2B2AE35) >>> 0
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

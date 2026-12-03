/** FNV-1a 32-bit hash: the deterministic seed of jitters, origins, staggers and region outlines. */
const hashString = (text: string): number => {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Uniform in [0, 1) from a key (mulberry32 step over the hash). */
export const seededUnit = (key: string): number => {
  let t = (hashString(key) + 0x6d2b79f5) >>> 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

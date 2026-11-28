import type { Hydrology } from '#core/world/generation/hydrology'

/** Catchment (cells) above which a cell carries a river on a 400 × 400 world; scales with the area. */
const RIVER_MIN_CATCHMENT = 260

/**
 * Step 5 (slice 055 §3): cells whose flow accumulation is above the threshold carry a river, from the springs on high
 * ground down to the sea or a lake (the flow crosses lakes and leaves them by their outlet).
 */
export const traceRivers = ({
  hydrology,
  size,
}: {
  hydrology: Hydrology
  size: number
}): Uint8Array => {
  const total = size * size
  const threshold = Math.max(12, RIVER_MIN_CATCHMENT * (total / 160000))
  const river = new Uint8Array(total)
  for (let index = 0; index < total; index += 1) {
    if (!hydrology.ocean[index] && !hydrology.lake[index] && hydrology.accumulation[index] >= threshold) {
      river[index] = 1
    }
  }
  return river
}

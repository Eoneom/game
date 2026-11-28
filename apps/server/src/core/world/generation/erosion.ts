import { neighbourIndex } from '#core/world/generation/grid'

/**
 * Step 2 (slice 055 §3), light: a few smoothing passes then thermal erosion (material slides from a cell to its lowest
 * neighbour where the slope is above the talus), so valleys and slopes look natural. Works in place on raw heights.
 */
export const erode = ({
  height,
  size,
  smoothing = 2,
  iterations = 8,
  talus = 0.012,
}: {
  height: Float32Array
  size: number
  smoothing?: number
  iterations?: number
  talus?: number
}): void => {
  const total = size * size
  const buffer = new Float32Array(total)
  for (let pass = 0; pass < smoothing; pass += 1) {
    for (let index = 0; index < total; index += 1) {
      let sum = 0
      let count = 0
      for (let direction = 0; direction < 8; direction += 1) {
        const neighbour = neighbourIndex(size, index, direction)
        if (neighbour >= 0) {
          sum += height[neighbour]
          count += 1
        }
      }
      buffer[index] = height[index] * 0.6 + (sum / count) * 0.4
    }
    height.set(buffer)
  }
  for (let pass = 0; pass < iterations; pass += 1) {
    buffer.fill(0)
    for (let index = 0; index < total; index += 1) {
      let lowest = -1
      let drop = talus
      for (let direction = 0; direction < 8; direction += 1) {
        const neighbour = neighbourIndex(size, index, direction)
        if (neighbour < 0) {
          continue
        }
        const difference = height[index] - height[neighbour]
        if (difference > drop) {
          drop = difference
          lowest = neighbour
        }
      }
      if (lowest >= 0) {
        const moved = (drop - talus) * 0.25
        buffer[index] -= moved
        buffer[lowest] += moved
      }
    }
    for (let index = 0; index < total; index += 1) {
      height[index] += buffer[index]
    }
  }
}

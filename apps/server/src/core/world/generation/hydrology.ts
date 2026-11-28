import {
  components,
  neighbourIndex,
} from '#core/world/generation/grid'
import { CellHeap } from '#core/world/path/heap'
import {
  OLD_SEA_LEVEL,
  SEA_LEVEL,
} from '#core/world/constant/terrain'

/** Filled depth (altitude units) above which a basin cell holds water. */
const LAKE_MIN_DEPTH = 0.6
/** Basins smaller than this are filled up as land. */
const LAKE_MIN_CELLS = 12
/** Slope of the filled surface on flats, so every cell drains somewhere. */
const FLAT_EPSILON = 0.001

export interface Hydrology {
  /** Old sea (altitude < 64) connected to the edge. */
  ocean: Uint8Array
  /** Old land under today's risen sea (64–72) connected to the ocean: sea, marsh or drowned city (step 3). */
  flooded: Uint8Array
  /** Depressions filled up to their spill level (priority flood). */
  filled: Float32Array
  lake: Uint8Array
  /** Cell the flow goes to (steepest descent on `filled`), −1 for the ocean. */
  receiver: Int32Array
  /** Number of cells draining through each cell, itself included. */
  accumulation: Float32Array
}

/**
 * Steps 3 and 4 (slice 055 §3): the ocean and the newly flooded coast are the cells under 72 connected to the edge;
 * pits are filled from the ocean by priority flood; filled basins deep and large enough become lakes. Then the flow
 * direction (steepest descent) and accumulation of step 5.
 */
export const buildHydrology = ({
  altitude,
  size,
  isEdge,
}: {
  altitude: Float32Array
  size: number
  isEdge: (index: number) => boolean
}): Hydrology => {
  const total = size * size
  const ocean = new Uint8Array(total)
  const flooded = new Uint8Array(total)
  const queue = new Int32Array(total)
  let head = 0
  let tail = 0
  const reached = new Uint8Array(total)
  for (let index = 0; index < total; index += 1) {
    if (isEdge(index)) {
      reached[index] = 1
      queue[tail] = index
      tail += 1
    }
  }
  while (head < tail) {
    const index = queue[head]
    head += 1
    for (let direction = 0; direction < 8; direction += 2) {
      const neighbour = neighbourIndex(size, index, direction)
      if (neighbour >= 0 && !reached[neighbour] && altitude[neighbour] < SEA_LEVEL) {
        reached[neighbour] = 1
        queue[tail] = neighbour
        tail += 1
      }
    }
  }
  for (let index = 0; index < total; index += 1) {
    if (!reached[index]) {
      continue
    }
    if (altitude[index] < OLD_SEA_LEVEL || isEdge(index)) {
      ocean[index] = 1
    } else {
      flooded[index] = 1
    }
  }

  const filled = Float32Array.from(altitude)
  const visited = new Uint8Array(total)
  const heap = new CellHeap(total)
  for (let index = 0; index < total; index += 1) {
    if (ocean[index]) {
      visited[index] = 1
      heap.push(index, filled[index])
    }
  }
  while (heap.size > 0) {
    const index = heap.pop()
    for (let direction = 0; direction < 8; direction += 1) {
      const neighbour = neighbourIndex(size, index, direction)
      if (neighbour < 0 || visited[neighbour]) {
        continue
      }
      visited[neighbour] = 1
      filled[neighbour] = Math.max(altitude[neighbour], filled[index] + FLAT_EPSILON)
      heap.push(neighbour, filled[neighbour])
    }
  }

  const basin = components(size, index => !ocean[index] && !flooded[index] && filled[index] - altitude[index] > LAKE_MIN_DEPTH, false)
  const lake = new Uint8Array(total)
  for (let index = 0; index < total; index += 1) {
    const label = basin.labels[index]
    if (label >= 0 && basin.sizes[label] >= LAKE_MIN_CELLS) {
      lake[index] = 1
    }
  }

  const receiver = new Int32Array(total).fill(-1)
  for (let index = 0; index < total; index += 1) {
    if (ocean[index]) {
      continue
    }
    let best = -1
    let best_drop = 0
    for (let direction = 0; direction < 8; direction += 1) {
      const neighbour = neighbourIndex(size, index, direction)
      if (neighbour < 0) {
        continue
      }
      const drop = (filled[index] - filled[neighbour]) / (direction % 2 === 1 ? Math.SQRT2 : 1)
      if (drop > best_drop) {
        best_drop = drop
        best = neighbour
      }
    }
    receiver[index] = best
  }

  const order = Array.from({ length: total }, (_, index) => index).sort((a, b) => filled[b] - filled[a])
  const accumulation = new Float32Array(total)
  for (const index of order) {
    if (ocean[index]) {
      continue
    }
    accumulation[index] += 1
    const next = receiver[index]
    if (next >= 0) {
      accumulation[next] += accumulation[index]
    }
  }

  return {
    ocean,
    flooded,
    filled,
    lake,
    receiver,
    accumulation,
  }
}

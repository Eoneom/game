/**
 * Grid helpers of the generator (slice 055). Cell index = y × size + x with 0-based x, y; y grows north, so the
 * index matches the row-major order of `GET /world/terrain` (`(y − 1) × size + (x − 1)` in 1-based coordinates).
 */

/** The 8 directions, counter-clockwise from east: E, NE, N, NW, W, SW, S, SE. Odd directions are diagonal. */
export const DIRECTION_X: readonly number[] = [
  1,
  1,
  0,
  -1,
  -1,
  -1,
  0,
  1,
]
export const DIRECTION_Y: readonly number[] = [
  0,
  1,
  1,
  1,
  0,
  -1,
  -1,
  -1,
]

/** Index of the neighbour in direction `direction`, or −1 outside the grid. */
export const neighbourIndex = (size: number, index: number, direction: number): number => {
  const x = (index % size) + DIRECTION_X[direction]
  const y = Math.floor(index / size) + DIRECTION_Y[direction]
  if (x < 0 || y < 0 || x >= size || y >= size) {
    return -1
  }
  return y * size + x
}

/** Value at quantile `q` (0–1) of the values of the selected cells; 0 when none is selected. */
export const quantile = (values: ArrayLike<number>, selected: (index: number) => boolean, q: number): number => {
  const picked: number[] = []
  for (let index = 0; index < values.length; index += 1) {
    if (selected(index)) {
      picked.push(values[index])
    }
  }
  if (picked.length === 0) {
    return 0
  }
  picked.sort((a, b) => a - b)
  return picked[Math.min(picked.length - 1, Math.max(0, Math.floor(q * (picked.length - 1))))]
}

/** Steps (8-neighbourhood) from the nearest source cell, capped at `max` (cells farther get `max`). */
export const distanceFrom = (size: number, isSource: (index: number) => boolean, max: number): Uint16Array => {
  const total = size * size
  const distance = new Uint16Array(total).fill(max)
  const queue = new Int32Array(total)
  let head = 0
  let tail = 0
  for (let index = 0; index < total; index += 1) {
    if (isSource(index)) {
      distance[index] = 0
      queue[tail] = index
      tail += 1
    }
  }
  while (head < tail) {
    const index = queue[head]
    head += 1
    const next = distance[index] + 1
    if (next >= max) {
      continue
    }
    for (let direction = 0; direction < 8; direction += 1) {
      const neighbour = neighbourIndex(size, index, direction)
      if (neighbour >= 0 && distance[neighbour] > next) {
        distance[neighbour] = next
        queue[tail] = neighbour
        tail += 1
      }
    }
  }
  return distance
}

/**
 * Connected components of the member cells; `diagonal` links diagonal neighbours (without corner cutting: one of the
 * two orthogonal cells must be a member too). Returns a label per cell (−1 outside) and the size of each label.
 */
export const components = (
  size: number,
  isMember: (index: number) => boolean,
  diagonal: boolean
): { labels: Int32Array, sizes: number[] } => {
  const total = size * size
  const labels = new Int32Array(total).fill(-1)
  const sizes: number[] = []
  const queue = new Int32Array(total)
  for (let start = 0; start < total; start += 1) {
    if (labels[start] !== -1 || !isMember(start)) {
      continue
    }
    const label = sizes.length
    let head = 0
    let tail = 1
    queue[0] = start
    labels[start] = label
    while (head < tail) {
      const index = queue[head]
      head += 1
      for (let direction = 0; direction < 8; direction += 1) {
        const odd = direction % 2 === 1
        if (odd && !diagonal) {
          continue
        }
        const neighbour = neighbourIndex(size, index, direction)
        if (neighbour < 0 || labels[neighbour] !== -1 || !isMember(neighbour)) {
          continue
        }
        if (odd) {
          const a = neighbourIndex(size, index, direction - 1)
          const b = neighbourIndex(size, index, (direction + 1) % 8)
          if (!(a >= 0 && isMember(a)) && !(b >= 0 && isMember(b))) {
            continue
          }
        }
        labels[neighbour] = label
        queue[tail] = neighbour
        tail += 1
      }
    }
    sizes.push(tail)
  }
  return {
    labels,
    sizes,
  }
}

export const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

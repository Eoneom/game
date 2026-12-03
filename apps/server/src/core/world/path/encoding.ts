import type { Coordinates } from '#core/world/value/coordinates'

/** Direction letters a–h: E, NE, N, NW, W, SW, S, SE (y grows north). */
const STEPS: readonly [number, number][] = [
  [
    1,
    0,
  ],
  [
    1,
    1,
  ],
  [
    0,
    1,
  ],
  [
    -1,
    1,
  ],
  [
    -1,
    0,
  ],
  [
    -1,
    -1,
  ],
  [
    0,
    -1,
  ],
  [
    1,
    -1,
  ],
]
const LETTERS = 'abcdefgh'

const directionOf = (from: Coordinates, to: Coordinates): number => STEPS.findIndex(([
  dx,
  dy,
]) => dx === to.x - from.x && dy === to.y - from.y)

/**
 * Compressed cell list stored in `movement.path` (slice 055 §10): « x,y: » then one letter per run of steps in the
 * same direction, followed by the run length when above 1. A 400-cell path along a road fits in a few dozen chars.
 */
export const encodePath = (cells: Coordinates[]): string => {
  if (cells.length === 0) {
    return ''
  }
  let encoded = `${cells[0].x},${cells[0].y}:`
  let run_direction = -1
  let run_length = 0
  const flush = () => {
    if (run_length > 0) {
      encoded += LETTERS[run_direction] + (run_length > 1 ? String(run_length) : '')
    }
  }
  for (let index = 1; index < cells.length; index += 1) {
    const direction = directionOf(cells[index - 1], cells[index])
    if (direction < 0) {
      throw new Error('path cells must be neighbours')
    }
    if (direction === run_direction) {
      run_length += 1
    } else {
      flush()
      run_direction = direction
      run_length = 1
    }
  }
  flush()
  return encoded
}

/** Every cell of an encoded path; `[]` for an empty or malformed one. */
export const decodePath = (encoded: string | null | undefined): Coordinates[] => {
  if (!encoded) {
    return []
  }
  const match = /^(\d+),(\d+):([a-h0-9]*)$/.exec(encoded)
  if (!match) {
    return []
  }
  let x = Number(match[1])
  let y = Number(match[2])
  const cells: Coordinates[] = [
    {
      x,
      y,
    } 
  ]
  const runs = match[3].match(/[a-h]\d*/g) ?? []
  for (const run of runs) {
    const [
      dx,
      dy,
    ] = STEPS[LETTERS.indexOf(run[0])]
    const length = run.length > 1 ? Number(run.slice(1)) : 1
    for (let step = 0; step < length; step += 1) {
      x += dx
      y += dy
      cells.push({
        x,
        y,
      })
    }
  }
  return cells
}

/** The origin, every cell where the direction changes and the destination: the polyline the map draws. */
export const pathWaypoints = (cells: Coordinates[]): Coordinates[] => {
  if (cells.length <= 2) {
    return cells
  }
  const waypoints = [ cells[0] ]
  for (let index = 1; index < cells.length - 1; index += 1) {
    if (directionOf(cells[index - 1], cells[index]) !== directionOf(cells[index], cells[index + 1])) {
      waypoints.push(cells[index])
    }
  }
  waypoints.push(cells[cells.length - 1])
  return waypoints
}

/**
 * The polyline of a movement as `[x, y]` turn points (slice 055 §8): from its stored path, or the straight segment of
 * a movement created before paths.
 */
export const movementPolyline = ({
  path,
  origin,
  destination,
}: {
  path: string | null
  origin: Coordinates
  destination: Coordinates
}): [number, number][] => {
  const cells = decodePath(path)
  const points = cells.length > 0 ? pathWaypoints(cells) : [
    origin,
    destination,
  ]
  return points.map(cell => [
    cell.x,
    cell.y,
  ])
}

/**
 * Every cell of a polyline of turn points (the inverse of `pathWaypoints`): each segment is walked one step at a time
 * toward its end (straight or diagonal runs; a pre-055 straight hop is walked diagonally first).
 */
export const waypointCells = (points: readonly Coordinates[]): Coordinates[] => {
  if (points.length === 0) {
    return []
  }
  const cells: Coordinates[] = [ {
    x: points[0].x,
    y: points[0].y,
  } ]
  for (let index = 1; index < points.length; index += 1) {
    const target = points[index]
    let {
      x, y,
    } = cells[cells.length - 1]
    while (x !== target.x || y !== target.y) {
      x += Math.sign(target.x - x)
      y += Math.sign(target.y - y)
      cells.push({
        x,
        y,
      })
    }
  }
  return cells
}

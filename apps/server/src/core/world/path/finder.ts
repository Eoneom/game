import {
  BASE_STEP,
  DIAGONAL_FACTOR,
  MIN_STEP_COST,
} from '#core/world/constant/terrain'
import { WORLD_SIZE } from '#core/world/constant/size'
import {
  stepCostFactor,
  unknownStepCostFactor,
} from '#core/world/path/cost'
import { CellHeap } from '#core/world/path/heap'
import {
  hasFeature, Feature 
} from '#core/world/value/feature'
import { TERRAIN_IDS } from '#core/world/value/terrain'
import type { Coordinates } from '#core/world/value/coordinates'

const DX = [
  1,
  1,
  0,
  -1,
  -1,
  -1,
  0,
  1,
]
const DY = [
  0,
  1,
  1,
  1,
  0,
  -1,
  -1,
  -1,
]

/**
 * The cells a traveller knows (slice 064): bit `(y − 1) × 400 + (x − 1)` of the `MapKnowledge` bitmap. `null` means
 * everything is known (system players, hordes, specs that do not test the fog).
 */
export interface KnownCells {
  hasIndex(index: number): boolean
}

/** The fastest route of a movement (slice 055 §4). */
interface FoundPath {
  /** Every cell crossed, origin and destination included. */
  cells: Coordinates[]
  /** Summed step costs in distance units: the movement distance. */
  distance: number
  /** Steps whose destination cell has a road the traveller knows (« dont 12 de route »). */
  road_steps: number
}

/**
 * A* over the 8-neighbour grid of a world (slice 055 §4). The step cost depends on the destination cell only, so each
 * cell's cost is computed once; diagonal steps cost × 1.414 and are refused when both orthogonal neighbours are
 * impassable (no corner cutting). The heuristic (octile distance × `BASE_STEP` × 0.5, the road cost) never
 * overestimates, so the path is the fastest. Search buffers are reused between calls; the grid never changes.
 *
 * Slice 064: `find` and `reach` take the traveller's known cells. A cell they do not know costs its ground only
 * (`unknownStepCostFactor`, precomputed too); the bitmap is read only on the few cells where the two costs differ.
 * Passability is the same either way.
 */
export class PathFinder {
  readonly size: number
  private readonly cost: Float32Array
  /** Cost of each cell to a traveller who has not mapped it. */
  private readonly unknown_cost: Float32Array
  private readonly road: Uint8Array
  private readonly component: Int32Array
  private readonly score: Float64Array
  private readonly came_from: Int32Array
  private readonly stamp: Uint32Array
  private readonly closed: Uint32Array
  private readonly heap: CellHeap
  private generation = 0

  constructor({
    size,
    terrain,
    features,
  }: {
    size: number
    /** Index into `TERRAIN_IDS` per cell, row-major from (1, 1). */
    terrain: Uint8Array
    features: Uint8Array
  }) {
    const total = size * size
    this.size = size
    this.cost = new Float32Array(total)
    this.unknown_cost = new Float32Array(total)
    this.road = new Uint8Array(total)
    for (let index = 0; index < total; index += 1) {
      const factor = stepCostFactor(TERRAIN_IDS[terrain[index]], features[index])
      const unknown_factor = unknownStepCostFactor(TERRAIN_IDS[terrain[index]], features[index])
      this.cost[index] = factor === null ? 0 : factor * BASE_STEP
      this.unknown_cost[index] = unknown_factor === null ? 0 : unknown_factor * BASE_STEP
      this.road[index] = hasFeature(features[index], Feature.ROAD) ? 1 : 0
    }
    this.component = this.label()
    this.score = new Float64Array(total)
    this.came_from = new Int32Array(total)
    this.stamp = new Uint32Array(total)
    this.closed = new Uint32Array(total)
    this.heap = new CellHeap(8192)
  }

  private indexOf({
    x,
    y,
  }: Coordinates): number {
    if (x < 1 || y < 1 || x > this.size || y > this.size) {
      return -1
    }
    return (y - 1) * this.size + (x - 1)
  }

  /** Whether the traveller knows the cell of grid index `index` (the bitmap is indexed on the 400-wide world). */
  private knows(index: number, known: KnownCells | null): boolean {
    if (known === null) {
      return true
    }
    const world_index = this.size === WORLD_SIZE ? index : Math.floor(index / this.size) * WORLD_SIZE + (index % this.size)
    return known.hasIndex(world_index)
  }

  /** Cost of stepping onto `index` for this traveller: the full cost where they know the cell or nothing differs. */
  private stepCost(index: number, known: KnownCells | null): number {
    const cost = this.cost[index]
    if (known === null || cost === this.unknown_cost[index]) {
      return cost
    }
    return this.knows(index, known) ? cost : this.unknown_cost[index]
  }

  isPassable(coordinates: Coordinates): boolean {
    const index = this.indexOf(coordinates)
    return index >= 0 && this.cost[index] > 0
  }

  /** May step from `index` in `direction` to `next` (diagonals need one passable orthogonal neighbour). */
  private canStep(index: number, direction: number, next: number): boolean {
    if (this.cost[next] === 0) {
      return false
    }
    if (direction % 2 === 0) {
      return true
    }
    const x = index % this.size
    const y = Math.floor(index / this.size)
    const horizontal = y * this.size + x + DX[direction]
    const vertical = (y + DY[direction]) * this.size + x
    return this.cost[horizontal] > 0 || this.cost[vertical] > 0
  }

  /** Components of passable cells under the same step rule: different labels → no path, without searching. */
  private label(): Int32Array {
    const total = this.size * this.size
    const labels = new Int32Array(total).fill(-1)
    const queue = new Int32Array(total)
    let label = 0
    for (let start = 0; start < total; start += 1) {
      if (labels[start] !== -1 || this.cost[start] === 0) {
        continue
      }
      labels[start] = label
      let head = 0
      let tail = 1
      queue[0] = start
      while (head < tail) {
        const index = queue[head]
        head += 1
        const x = index % this.size
        const y = Math.floor(index / this.size)
        for (let direction = 0; direction < 8; direction += 1) {
          const nx = x + DX[direction]
          const ny = y + DY[direction]
          if (nx < 0 || ny < 0 || nx >= this.size || ny >= this.size) {
            continue
          }
          const next = ny * this.size + nx
          if (labels[next] === -1 && this.canStep(index, direction, next)) {
            labels[next] = label
            queue[tail] = next
            tail += 1
          }
        }
      }
      label += 1
    }
    return labels
  }

  /**
   * Dijkstra from `origin` bounded by `max_distance` (slice 058): the path distance of every passable cell within it,
   * keyed `x,y`, origin included at 0. Same step rule and costs as `find`, for the same known cells.
   */
  reach({
    origin,
    max_distance,
    known = null,
  }: {
    origin: Coordinates
    max_distance: number
    known?: KnownCells | null
  }): Map<string, number> {
    const reached = new Map<string, number>()
    const start = this.indexOf(origin)
    if (start < 0) {
      return reached
    }
    const size = this.size
    this.generation += 1
    const generation = this.generation
    const heap = this.heap
    heap.clear()
    this.stamp[start] = generation
    this.score[start] = 0
    heap.push(start, 0)
    while (heap.size > 0) {
      const index = heap.pop()
      if (this.closed[index] === generation) {
        continue
      }
      this.closed[index] = generation
      const score = this.score[index]
      const x = index % size
      const y = Math.floor(index / size)
      reached.set(`${x + 1},${y + 1}`, Math.round(score))
      for (let direction = 0; direction < 8; direction += 1) {
        const nx = x + DX[direction]
        const ny = y + DY[direction]
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) {
          continue
        }
        const next = ny * size + nx
        if (this.closed[next] === generation || !this.canStep(index, direction, next)) {
          continue
        }
        const tentative = score + this.stepCost(next, known) * (direction % 2 === 1 ? DIAGONAL_FACTOR : 1)
        if (tentative > max_distance) {
          continue
        }
        if (this.stamp[next] !== generation || tentative < this.score[next]) {
          this.stamp[next] = generation
          this.score[next] = tentative
          heap.push(next, tentative)
        }
      }
    }
    return reached
  }

  /**
   * Summed step costs along `cells` (slice 065 §4), the costs of `find` with everything known: `0` at the first cell,
   * then each step adds the destination cell's cost (× 1.414 on a diagonal). Cells off the grid or impassable add
   * nothing. It spreads a stored path's duration over its cells, so it does not depend on knowledge that changes while
   * the movement travels (slice 064 « Paths under the fog »).
   */
  cumulativeCosts(cells: readonly Coordinates[]): number[] {
    const costs: number[] = []
    let total = 0
    for (let step = 0; step < cells.length; step += 1) {
      if (step > 0) {
        const index = this.indexOf(cells[step])
        const diagonal = cells[step].x !== cells[step - 1].x && cells[step].y !== cells[step - 1].y
        total += index < 0 ? 0 : this.cost[index] * (diagonal ? DIAGONAL_FACTOR : 1)
      }
      costs.push(total)
    }
    return costs
  }

  /**
   * The fastest path for a traveller who knows `known`, or `null` when the destination is impassable or cut off from
   * the origin.
   */
  find({
    origin,
    destination,
    known = null,
  }: {
    origin: Coordinates
    destination: Coordinates
    known?: KnownCells | null
  }): FoundPath | null {
    const start = this.indexOf(origin)
    const goal = this.indexOf(destination)
    if (start < 0 || goal < 0) {
      return null
    }
    if (start === goal) {
      return {
        cells: [ origin ],
        distance: 0,
        road_steps: 0,
      }
    }
    if (this.cost[goal] === 0 || (this.cost[start] > 0 && this.component[goal] !== this.component[start])) {
      return null
    }
    const size = this.size
    const gx = goal % size
    const gy = Math.floor(goal / size)
    const heuristic = (index: number) => {
      const dx = Math.abs((index % size) - gx)
      const dy = Math.abs(Math.floor(index / size) - gy)
      return (Math.max(dx, dy) + (DIAGONAL_FACTOR - 1) * Math.min(dx, dy)) * BASE_STEP * MIN_STEP_COST
    }
    this.generation += 1
    const generation = this.generation
    const heap = this.heap
    heap.clear()
    this.stamp[start] = generation
    this.score[start] = 0
    this.came_from[start] = -1
    heap.push(start, heuristic(start))
    let found = false
    while (heap.size > 0) {
      const index = heap.pop()
      if (this.closed[index] === generation) {
        continue
      }
      if (index === goal) {
        found = true
        break
      }
      this.closed[index] = generation
      const x = index % size
      const y = Math.floor(index / size)
      const score = this.score[index]
      for (let direction = 0; direction < 8; direction += 1) {
        const nx = x + DX[direction]
        const ny = y + DY[direction]
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) {
          continue
        }
        const next = ny * size + nx
        if (this.closed[next] === generation || !this.canStep(index, direction, next)) {
          continue
        }
        const tentative = score + this.stepCost(next, known) * (direction % 2 === 1 ? DIAGONAL_FACTOR : 1)
        if (this.stamp[next] !== generation || tentative < this.score[next]) {
          this.stamp[next] = generation
          this.score[next] = tentative
          this.came_from[next] = index
          heap.push(next, tentative + heuristic(next))
        }
      }
    }
    if (!found) {
      return null
    }
    const indices: number[] = []
    for (let index = goal; index !== -1; index = this.came_from[index]) {
      indices.push(index)
    }
    indices.reverse()
    let road_steps = 0
    for (let step = 1; step < indices.length; step += 1) {
      if (this.road[indices[step]] === 1 && this.knows(indices[step], known)) {
        road_steps += 1
      }
    }
    return {
      cells: indices.map(index => ({
        x: (index % size) + 1,
        y: Math.floor(index / size) + 1,
      })),
      distance: Math.round(this.score[goal]),
      road_steps,
    }
  }
}

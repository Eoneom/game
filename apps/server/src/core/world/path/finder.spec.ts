import { WorldGenerator } from '#core/world/generation/generator'
import { seededStream } from '#core/world/generation/random'
import { PathFinder } from '#core/world/path/finder'
import { stepCostFactor } from '#core/world/path/cost'
import {
  featureFlags,
  Feature,
} from '#core/world/value/feature'
import {
  Terrain,
  terrainIndex,
} from '#core/world/value/terrain'
import type { Coordinates } from '#core/world/value/coordinates'

const SIZE = 20

/** A small world of plain; `paint` sets terrains and features by 1-based coordinates. */
const world = (paint: (set: (x: number, y: number, terrain: Terrain, features?: Feature[]) => void) => void = () => undefined) => {
  const terrain = new Uint8Array(SIZE * SIZE).fill(terrainIndex(Terrain.PLAIN))
  const features = new Uint8Array(SIZE * SIZE)
  paint((x, y, value, flags = []) => {
    terrain[(y - 1) * SIZE + (x - 1)] = terrainIndex(value)
    features[(y - 1) * SIZE + (x - 1)] = featureFlags(flags)
  })
  return new PathFinder({
    size: SIZE,
    terrain,
    features,
  })
}

const at = (x: number, y: number): Coordinates => ({
  x,
  y,
})

describe('step cost (slice 055 §4)', () => {
  it('follows the terrain table, roads, dry riverbeds and river crossings', () => {
    expect(stepCostFactor(Terrain.PLAIN, 0)).toBe(1)
    expect(stepCostFactor(Terrain.MOUNTAIN, 0)).toBe(3)
    expect(stepCostFactor(Terrain.MARSH, 0)).toBe(2.5)
    expect(stepCostFactor(Terrain.SEA, 0)).toBeNull()
    expect(stepCostFactor(Terrain.LAKE, 0)).toBeNull()
    expect(stepCostFactor(Terrain.PEAK, 0)).toBeNull()
    expect(stepCostFactor(Terrain.MOUNTAIN, featureFlags([ Feature.ROAD ]))).toBe(0.5)
    expect(stepCostFactor(Terrain.DESERT, featureFlags([ Feature.DRY_RIVERBED ]))).toBe(0.8)
    expect(stepCostFactor(Terrain.HILLS, featureFlags([ Feature.RIVER ]))).toBe(3)
    expect(stepCostFactor(Terrain.HILLS, featureFlags([
      Feature.RIVER,
      Feature.BRIDGE,
    ]))).toBe(1.5)
    expect(stepCostFactor(Terrain.PLAIN, featureFlags([
      Feature.RIVER,
      Feature.DAM,
    ]))).toBe(1)
  })
})

describe('PathFinder (slice 055 §4)', () => {
  it('goes straight on open plain, diagonals at × 1.414', () => {
    const finder = world()
    const straight = finder.find({
      origin: at(2, 5),
      destination: at(9, 5),
    })!
    expect(straight.cells).toHaveLength(8)
    expect(straight.distance).toBe(7 * 2500)
    const diagonal = finder.find({
      origin: at(1, 1),
      destination: at(4, 4),
    })!
    expect(diagonal.cells).toEqual([
      at(1, 1),
      at(2, 2),
      at(3, 3),
      at(4, 4),
    ])
    expect(diagonal.distance).toBe(Math.round(3 * 2500 * 1.414))
  })

  it('detours around a lake', () => {
    const finder = world(set => {
      for (let y = 3; y <= 17; y += 1) {
        set(10, y, Terrain.LAKE)
      }
    })
    const path = finder.find({
      origin: at(5, 10),
      destination: at(15, 10),
    })!
    expect(path.cells.some(cell => cell.x === 10 && cell.y >= 3 && cell.y <= 17)).toBe(false)
    expect(path.distance).toBeGreaterThan(10 * 2500)
  })

  it('prefers a road when it is cheaper, and counts its steps', () => {
    const finder = world(set => {
      for (let x = 1; x <= SIZE; x += 1) {
        set(x, 10, Terrain.MARSH)
        set(x, 12, Terrain.PLAIN, [ Feature.ROAD ])
      }
    })
    const path = finder.find({
      origin: at(2, 10),
      destination: at(18, 10),
    })!
    expect(path.road_steps).toBeGreaterThan(10)
    expect(path.distance).toBeLessThan(16 * 2500 * 2.5)
  })

  it('pays the river crossing unless a bridge is there', () => {
    const river = (bridge: boolean) => world(set => {
      for (let y = 1; y <= SIZE; y += 1) {
        set(10, y, Terrain.PLAIN, [ Feature.RIVER ])
      }
      if (bridge) {
        set(10, 5, Terrain.PLAIN, [
          Feature.RIVER,
          Feature.ROAD,
          Feature.BRIDGE,
        ])
      }
    })
    const without = river(false).find({
      origin: at(9, 5),
      destination: at(11, 5),
    })!
    expect(without.distance).toBe(2500 * 2 + 2500)
    const over = river(true).find({
      origin: at(9, 5),
      destination: at(11, 5),
    })!
    expect(over.distance).toBe(1250 + 2500)
  })

  it('never cuts a corner between two impassable cells', () => {
    const finder = world(set => {
      set(2, 1, Terrain.PEAK)
      set(1, 2, Terrain.PEAK)
    })
    expect(finder.find({
      origin: at(1, 1),
      destination: at(2, 2),
    })).toBeNull()
    const open = world(set => {
      set(2, 1, Terrain.PEAK)
    })
    expect(open.find({
      origin: at(1, 1),
      destination: at(2, 2),
    })!.cells).toHaveLength(2)
  })

  it('finds no path to an impassable or cut-off destination', () => {
    const finder = world(set => {
      for (let x = 1; x <= SIZE; x += 1) {
        set(x, 10, Terrain.SEA)
      }
      set(5, 5, Terrain.PEAK)
    })
    expect(finder.find({
      origin: at(1, 1),
      destination: at(5, 5),
    })).toBeNull()
    expect(finder.find({
      origin: at(1, 1),
      destination: at(1, 15),
    })).toBeNull()
    expect(finder.find({
      origin: at(3, 3),
      destination: at(3, 3),
    })).toEqual({
      cells: [ at(3, 3) ],
      distance: 0,
      road_steps: 0,
    })
  })

  // Timing budget for a developer machine; GitHub's shared runners (CI=true) are far slower.
  it.skipIf(!!process.env.CI)('stays under 30 ms p95 on a generated 400 × 400 world', () => {
    const generated = WorldGenerator.generate({
      seed: 4,
      size: 400,
    })
    const finder = new PathFinder({
      size: 400,
      terrain: generated.terrain,
      features: generated.features,
    })
    const random = seededStream(9)
    const pick = (): Coordinates => {
      for (;;) {
        const cell = at(1 + Math.floor(random() * 400), 1 + Math.floor(random() * 400))
        if (finder.isPassable(cell)) {
          return cell
        }
      }
    }
    const times: number[] = []
    for (let run = 0; run < 120; run += 1) {
      const origin = pick()
      const destination = pick()
      const started = performance.now()
      const path = finder.find({
        origin,
        destination,
      })
      times.push(performance.now() - started)
      expect(path).not.toBeNull()
    }
    times.sort((a, b) => a - b)
    expect(times[Math.floor(times.length * 0.95)]).toBeLessThan(30)
  }, 60_000)
})

describe('PathFinder.reach (slice 058 AI radius)', () => {
  it('gives the path distance of every passable cell within the budget, walls and costs included', () => {
    const finder = world(set => {
      set(6, 5, Terrain.LAKE)
      set(5, 6, Terrain.MOUNTAIN)
    })
    const reached = finder.reach({
      origin: at(5, 5),
      max_distance: 2 * 2500,
    })

    expect(reached.get('5,5')).toBe(0)
    expect(reached.get('4,5')).toBe(2500)
    expect(reached.get('6,6')).toBe(Math.round(2500 * 1.414))
    // The lake is never reached; the mountain costs 3 steps, over the budget.
    expect(reached.has('6,5')).toBe(false)
    expect(reached.has('5,6')).toBe(false)
    expect(reached.has('8,5')).toBe(false)
  })
})

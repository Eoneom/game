import {
  measureWorld,
  WorldGenerator,
  type GeneratedWorld,
} from '#core/world/generation/generator'
import {
  components,
  neighbourIndex,
} from '#core/world/generation/grid'
import { isPassableTerrain } from '#core/world/constant/terrain'
import { FEATURE_BITS } from '#core/world/value/feature'
import {
  TERRAIN_IDS,
  Terrain,
} from '#core/world/value/terrain'

const SIZE = 400
const SEEDS = Array.from({ length: 20 }, (_, index) => 1000 + index * 7919)
/** Tolerance of the target proportions (slice 055 §3): ± 5 points. */
const TOLERANCE = 0.05

const worlds = new Map<number, GeneratedWorld>()
const generate = (seed: number): GeneratedWorld => {
  const cached = worlds.get(seed)
  if (cached) {
    return cached
  }
  const world = WorldGenerator.generate({
    seed,
    size: SIZE,
  })
  worlds.set(seed, world)
  return world
}

const index = (terrain: Terrain) => TERRAIN_IDS.indexOf(terrain)
/** Where a river may end: the sea, a lake, or a lake that dried into a salt flat. */
const isWater = (world: GeneratedWorld, cell: number) => [
  Terrain.SEA,
  Terrain.LAKE,
  Terrain.DROWNED_CITY,
  Terrain.SALT_FLAT,
].includes(TERRAIN_IDS[world.terrain[cell]])

describe('WorldGenerator (slice 055 §3)', () => {
  it('is deterministic: the same seed gives identical arrays', () => {
    const a = WorldGenerator.generate({
      seed: 77,
      size: 96,
    })
    const b = WorldGenerator.generate({
      seed: 77,
      size: 96,
    })
    const c = WorldGenerator.generate({
      seed: 78,
      size: 96,
    })
    expect(Buffer.from(a.terrain).equals(Buffer.from(b.terrain))).toBe(true)
    expect(Buffer.from(a.altitude).equals(Buffer.from(b.altitude))).toBe(true)
    expect(Buffer.from(a.features).equals(Buffer.from(b.features))).toBe(true)
    expect(Array.from(a.water)).toEqual(Array.from(b.water))
    expect(Buffer.from(a.terrain).equals(Buffer.from(c.terrain))).toBe(false)
    expect(a.generator_version).toBe(1)
  })

  it('keeps the edges as sea and every coefficient within [0.5, 2.0]', () => {
    const world = generate(SEEDS[0])
    let edges_at_sea = true
    for (let x = 0; x < SIZE; x += 1) {
      edges_at_sea = edges_at_sea && world.terrain[x] === index(Terrain.SEA) && world.terrain[(SIZE - 1) * SIZE + x] === index(Terrain.SEA)
    }
    expect(edges_at_sea).toBe(true)
    for (const array of [
      world.plastic,
      world.mushroom,
      world.water,
      world.solar,
    ]) {
      expect(array.reduce((min, value) => Math.min(min, value), Infinity)).toBeGreaterThanOrEqual(0.5)
      expect(array.reduce((max, value) => Math.max(max, value), -Infinity)).toBeLessThanOrEqual(2)
    }
  }, 30_000)

  // Too slow for GitHub's shared runners (times out there, CI=true): runs locally only.
  it.skipIf(!!process.env.CI)('hits the target proportions over 20 seeds (± 5 points)', () => {
    for (const seed of SEEDS) {
      const proportions = measureWorld(generate(seed))
      const context = `seed ${seed}: ${JSON.stringify({
        ...proportions,
        counts: undefined,
      })}`
      expect(Math.abs(proportions.water - 0.3), context).toBeLessThanOrEqual(TOLERANCE)
      expect(proportions.forest, context).toBeLessThanOrEqual(0.04 + TOLERANCE)
      expect(proportions.forest, context).toBeGreaterThan(0)
      expect(Math.abs(proportions.heat - 0.25), context).toBeLessThanOrEqual(TOLERANCE)
      expect(Math.abs(proportions.relief - 0.2), context).toBeLessThanOrEqual(TOLERANCE)
      expect(proportions.peak, context).toBeLessThanOrEqual(0.03)
      expect(Math.abs(proportions.human - 0.08), context).toBeLessThanOrEqual(TOLERANCE)
      expect(Math.abs(proportions.marsh - 0.06), context).toBeLessThanOrEqual(TOLERANCE)
      expect(proportions.livable, context).toBeGreaterThanOrEqual(0.55)
      expect(proportions.river_mouths, context).toBeGreaterThanOrEqual(6)
    }
  }, 120_000)

  it('connects every passable cell to every other (no corner cutting)', () => {
    for (const seed of SEEDS.slice(0, 5)) {
      const world = generate(seed)
      const { sizes } = components(SIZE, cell => isPassableTerrain(TERRAIN_IDS[world.terrain[cell]]), true)
      expect(sizes, `seed ${seed}`).toHaveLength(1)
    }
  }, 60_000)

  it('makes rivers flow downhill and end in the sea or a lake', { timeout: 30_000 }, () => {
    const world = generate(SEEDS[1])
    const river = FEATURE_BITS.river | FEATURE_BITS.dry_riverbed
    const isRiver = (cell: number) => (world.features[cell] & river) !== 0
    let rivers = 0
    for (let cell = 0; cell < SIZE * SIZE; cell += 1) {
      if (!isRiver(cell)) {
        continue
      }
      rivers += 1
      // Each river cell flows on to a river, water or delta marsh cell that is not higher.
      let next = false
      for (let direction = 0; direction < 8; direction += 1) {
        const neighbour = neighbourIndex(SIZE, cell, direction)
        if (neighbour < 0 || world.altitude[neighbour] > world.altitude[cell]) {
          continue
        }
        if (isRiver(neighbour) || isWater(world, neighbour) || world.terrain[neighbour] === index(Terrain.MARSH)) {
          next = true
        }
      }
      if (!next) {
        throw new Error(`river cell ${cell} has no downstream cell`)
      }
    }
    expect(rivers).toBeGreaterThan(500)
    // Going up the river cells from the water reaches (almost) every river cell.
    const reaches = new Uint8Array(SIZE * SIZE)
    const queue: number[] = []
    for (let cell = 0; cell < SIZE * SIZE; cell += 1) {
      if (isWater(world, cell)) {
        reaches[cell] = 1
        queue.push(cell)
      }
    }
    for (let head = 0; head < queue.length; head += 1) {
      const cell = queue[head]
      for (let direction = 0; direction < 8; direction += 1) {
        const neighbour = neighbourIndex(SIZE, cell, direction)
        if (neighbour < 0 || reaches[neighbour] || world.altitude[neighbour] < world.altitude[cell]) {
          continue
        }
        if (isRiver(neighbour) || world.terrain[neighbour] === index(Terrain.MARSH)) {
          reaches[neighbour] = 1
          queue.push(neighbour)
        }
      }
    }
    let ending = 0
    for (let cell = 0; cell < SIZE * SIZE; cell += 1) {
      if (isRiver(cell)) {
        ending += reaches[cell]
      }
    }
    expect(ending / rivers).toBeGreaterThan(0.97)
  })

  it('puts every megacity on or next to water', () => {
    for (const seed of SEEDS.slice(0, 5)) {
      const world = generate(seed)
      const megacities = components(SIZE, cell => world.terrain[cell] === index(Terrain.MEGACITY), true)
      expect(megacities.sizes.length, `seed ${seed}`).toBeGreaterThanOrEqual(2)
      const watered = new Set<number>()
      for (let cell = 0; cell < SIZE * SIZE; cell += 1) {
        const label = megacities.labels[cell]
        if (label < 0) {
          continue
        }
        if (world.features[cell] & FEATURE_BITS.river) {
          watered.add(label)
        }
        for (let direction = 0; direction < 8; direction += 1) {
          const neighbour = neighbourIndex(SIZE, cell, direction)
          if (neighbour >= 0 && (isWater(world, neighbour) || (world.features[neighbour] & FEATURE_BITS.river))) {
            watered.add(label)
          }
        }
      }
      expect(watered.size, `seed ${seed}`).toBe(megacities.sizes.length)
    }
  }, 60_000)

  it('builds roads with bridges over rivers, dams and underground', () => {
    const world = generate(SEEDS[2])
    let roads = 0
    let bridges = 0
    let dams = 0
    let underground = 0
    for (let cell = 0; cell < SIZE * SIZE; cell += 1) {
      const flags = world.features[cell]
      roads += flags & FEATURE_BITS.road ? 1 : 0
      dams += flags & FEATURE_BITS.dam ? 1 : 0
      underground += flags & FEATURE_BITS.underground ? 1 : 0
      if (flags & FEATURE_BITS.bridge) {
        bridges += 1
        expect(flags & FEATURE_BITS.road).toBeTruthy()
        expect(flags & FEATURE_BITS.river).toBeTruthy()
      }
    }
    expect(roads).toBeGreaterThan(1000)
    expect(bridges).toBeGreaterThan(0)
    expect(dams).toBeGreaterThan(0)
    expect(underground).toBeGreaterThan(0)
  })
})

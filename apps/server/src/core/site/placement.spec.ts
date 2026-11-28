import { SITE_TYPES } from '#content/exploration/site-types'
import { createSeededRandom } from '#core/expedition/random'
import {
  directionTo,
  nearestFreeCell,
  placeAnchoredSite,
  planPublicSpawns,
  SiteWorld,
} from '#core/site/placement'
import { CellEntity } from '#core/world/cell/entity'
import { CellType } from '#core/world/value/cell-type'
import type { Coordinates } from '#core/world/value/coordinates'

const SIZE = 30

/** Lake in column 1, forest in columns 2–10, ruins elsewhere. */
const grid = (): CellEntity[] => {
  const cells: CellEntity[] = []
  for (let y = 1; y <= SIZE; y += 1) {
    for (let x = 1; x <= SIZE; x += 1) {
      cells.push(CellEntity.create({
        id: `${x}:${y}`,
        coordinates: {
          x,
          y,
        },
        type: x === 1 ? CellType.LAKE : x <= 10 ? CellType.FOREST : CellType.RUINS,
        resource_coefficient: {
          plastic: 1,
          mushroom: 1,
          plasma: 0,
          water: 0,
        },
        solar_coefficient: 1,
      }))
    }
  }
  return cells
}

const world = (overrides: Partial<ConstructorParameters<typeof SiteWorld>[0]> = {}) => new SiteWorld({
  cells: grid(),
  city_coordinates: [],
  outpost_coordinates: [],
  site_coordinates: [],
  public_site_coordinates: [],
  size: SIZE,
  ...overrides,
})

const manhattan = (a: Coordinates, b: Coordinates) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const chebyshev = (a: Coordinates, b: Coordinates) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

describe('site placement (slice 049)', () => {
  it('spawns each type on its terrain only', () => {
    const spawns = planPublicSpawns({
      world: world(),
      types: SITE_TYPES,
      count: 40,
      random: createSeededRandom(1, 'spawn'),
    })
    expect(spawns.length).toBeGreaterThan(10)
    for (const spawn of spawns) {
      const type = SITE_TYPES.find(candidate => candidate.code === spawn.type)!
      if (type.terrain.kind === 'types') {
        expect(type.terrain.types).toContain(spawn.cell.type)
      }
      if (type.terrain.kind === 'lake_or_shore') {
        expect(spawn.cell.coordinates.x).toBeLessThanOrEqual(2)
      }
      if (spawn.type === 'ash_altar') {
        expect(spawn.tier).toBeGreaterThanOrEqual(2)
      }
    }
  })

  it('keeps 4 cells between public sites, 2 cells from cities, and off settlements and sites', () => {
    const cities = [
      {
        x: 15,
        y: 15,
      },
    ]
    const taken = [
      {
        x: 20,
        y: 20,
      },
    ]
    const spawns = planPublicSpawns({
      world: world({
        city_coordinates: cities,
        outpost_coordinates: [
          {
            x: 25,
            y: 5,
          },
        ],
        site_coordinates: taken,
        public_site_coordinates: taken,
      }),
      types: SITE_TYPES,
      count: 60,
      random: createSeededRandom(2, 'spawn'),
    })
    const points = [
      ...taken,
      ...spawns.map(spawn => spawn.cell.coordinates),
    ]
    for (let a = 0; a < points.length; a += 1) {
      for (let b = a + 1; b < points.length; b += 1) {
        expect(manhattan(points[a], points[b])).toBeGreaterThanOrEqual(4)
      }
    }
    for (const spawn of spawns) {
      expect(chebyshev(spawn.cell.coordinates, cities[0])).toBeGreaterThan(2)
      expect(spawn.cell.coordinates).not.toEqual({
        x: 25,
        y: 5,
      })
    }
  })

  it('stops early when no cell qualifies and respects a forced type and region', () => {
    const spawns = planPublicSpawns({
      world: world(),
      types: SITE_TYPES,
      count: 5,
      random: createSeededRandom(3, 'spawn'),
      only_type: 'grove',
      region: {
        center: {
          x: 5,
          y: 5,
        },
        radius: 2,
      },
    })
    expect(spawns.length).toBeGreaterThanOrEqual(1)
    expect(spawns.length).toBeLessThan(5)
    for (const spawn of spawns) {
      expect(spawn.type).toBe('grove')
      expect(chebyshev(spawn.cell.coordinates, {
        x: 5,
        y: 5,
      })).toBeLessThanOrEqual(2)
    }
  })

  it('places a private site in the anchor ring, on its terrain and in its direction', () => {
    const origin = {
      x: 15,
      y: 15,
    }
    for (let seed = 0; seed < 20; seed += 1) {
      const cell = placeAnchoredSite({
        world: world(),
        origin,
        anchor: {
          distance: [
            6,
            8,
          ],
          terrain: [ CellType.FOREST ],
          direction: 'w',
        },
        random: createSeededRandom(seed, 'anchor'),
      })!
      expect(manhattan(origin, cell.coordinates)).toBeGreaterThanOrEqual(6)
      expect(manhattan(origin, cell.coordinates)).toBeLessThanOrEqual(8)
      expect(cell.type).toBe(CellType.FOREST)
      expect(directionTo(origin, cell.coordinates)).toMatch(/^(w|nw|sw)$/)
    }
  })

  it('widens the ring, then drops the direction and the terrain when nothing fits', () => {
    const origin = {
      x: 28,
      y: 28,
    }
    // No forest to the east of (28, 28): the terrain and direction are dropped last.
    const cell = placeAnchoredSite({
      world: world(),
      origin,
      anchor: {
        distance: [
          2,
          2,
        ],
        terrain: [ CellType.FOREST ],
        direction: 'se',
      },
      random: createSeededRandom(4, 'anchor'),
    })
    expect(cell).not.toBeNull()
  })

  it('reads directions with the north at the top of the map (y grows north)', () => {
    expect(directionTo({
      x: 10,
      y: 10,
    }, {
      x: 10,
      y: 5,
    })).toBe('s')
    expect(directionTo({
      x: 10,
      y: 10,
    }, {
      x: 15,
      y: 15,
    })).toBe('ne')
  })

  it('moves a site to the nearest free cell, same terrain first', () => {
    const target = nearestFreeCell({
      world: world({
        city_coordinates: [
          {
            x: 12,
            y: 12,
          },
        ],
      }),
      from: {
        x: 12,
        y: 12,
      },
      terrain: CellType.RUINS,
    })
    expect(target).not.toBeNull()
    expect(chebyshev(target!.coordinates, {
      x: 12,
      y: 12,
    })).toBe(2)
    expect(target!.type).toBe(CellType.RUINS)
  })
})

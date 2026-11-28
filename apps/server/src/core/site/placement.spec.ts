import { SITE_TYPES } from '#content/exploration/site-types'
import { createSeededRandom } from '#core/expedition/random'
import {
  directionTo,
  nearestFreeCell,
  placeAnchoredSite,
  planPublicSpawns,
  siteRuleProblems,
  SiteWorld,
} from '#core/site/placement'
import { CellEntity } from '#core/world/cell/entity'
import { FEATURE_BITS } from '#core/world/value/feature'
import { Terrain } from '#core/world/value/terrain'
import type { Coordinates } from '#core/world/value/coordinates'

const SIZE = 30

const terrainAt = (x: number): Terrain => {
  if (x === 1) {
    return Terrain.LAKE
  }
  if (x <= 10) {
    return Terrain.FOREST
  }
  if (x <= 15) {
    return Terrain.MEGACITY
  }
  if (x <= 20) {
    return Terrain.HILLS
  }
  if (x <= 26) {
    return Terrain.DESERT
  }
  if (x === 30) {
    return Terrain.PEAK
  }
  return Terrain.RUINS
}

/**
 * Lake in column 1, forest 2–10, megacity 11–15, hills 16–20, desert 21–26, ruins 27–29, peaks in column 30; an old
 * road along row 10 (slice 055 terrains).
 */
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
        terrain: terrainAt(x),
        features: y === 10 && x > 1 && x < SIZE ? FEATURE_BITS.road : 0,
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
  it('spawns each type on its terrain only, never on an impassable cell', () => {
    const site_world = world()
    const spawns = planPublicSpawns({
      world: site_world,
      types: SITE_TYPES,
      count: 40,
      random: createSeededRandom(1, 'spawn'),
    })
    expect(spawns.length).toBeGreaterThan(10)
    for (const spawn of spawns) {
      const type = SITE_TYPES.find(candidate => candidate.code === spawn.type)!
      expect(site_world.matchesTerrain(spawn.cell, type.terrain)).toBe(true)
      expect(spawn.cell.terrain).not.toBe(Terrain.PEAK)
      expect(spawn.cell.terrain).not.toBe(Terrain.LAKE)
      if (spawn.type === 'ash_altar') {
        expect(spawn.tier).toBeGreaterThanOrEqual(2)
      }
    }
  })

  it('maps the site rules to the slice 055 terrains', () => {
    const site_world = world()
    const rule = (code: string) => SITE_TYPES.find(type => type.code === code)!.terrain
    const cell = (x: number, y = 5) => site_world.cellAt({
      x,
      y,
    })!
    // Bunker: hills, mountains, ruins.
    expect(site_world.matchesTerrain(cell(17), rule('bunker'))).toBe(true)
    expect(site_world.matchesTerrain(cell(28), rule('bunker'))).toBe(true)
    expect(site_world.matchesTerrain(cell(5), rule('bunker'))).toBe(false)
    // Convoy: any passable cell with a road.
    expect(site_world.matchesTerrain(cell(5, 10), rule('convoy'))).toBe(true)
    expect(site_world.matchesTerrain(cell(5), rule('convoy'))).toBe(false)
    // Tower and laboratory: the ruined city cores.
    expect(site_world.matchesTerrain(cell(12), rule('tower'))).toBe(true)
    expect(site_world.matchesTerrain(cell(12), rule('laboratory'))).toBe(true)
    expect(site_world.matchesTerrain(cell(28), rule('laboratory'))).toBe(false)
    // Grove: forest or marsh.
    expect(site_world.matchesTerrain(cell(5), rule('grove'))).toBe(true)
    // Depot: ruins, or any road.
    expect(site_world.matchesTerrain(cell(28), rule('depot'))).toBe(true)
    expect(site_world.matchesTerrain(cell(22, 10), rule('depot'))).toBe(true)
    expect(site_world.matchesTerrain(cell(22), rule('depot'))).toBe(false)
    // Ash altar: heat terrains.
    expect(site_world.matchesTerrain(cell(22), rule('ash_altar'))).toBe(true)
    expect(site_world.matchesTerrain(cell(28), rule('ash_altar'))).toBe(false)
    // Spring: next to a lake (or on a river), never on the lake itself.
    expect(site_world.matchesTerrain(cell(2), rule('spring'))).toBe(true)
    expect(site_world.matchesTerrain(cell(1), rule('spring'))).toBe(false)
    expect(site_world.matchesTerrain(cell(4), rule('spring'))).toBe(false)
  })

  it('reports site rules without any candidate cell (boot validation)', () => {
    const only_forest = new SiteWorld({
      cells: grid().filter(cell => cell.terrain === Terrain.FOREST),
      city_coordinates: [],
      outpost_coordinates: [],
      site_coordinates: [],
      public_site_coordinates: [],
      size: SIZE,
    })
    const problems = siteRuleProblems({
      world: only_forest,
      site_types: SITE_TYPES,
      chains: [
        {
          id: 'test_chain',
          steps: [
            {
              step: 2,
              anchor: {
                distance: [
                  3,
                  5,
                ],
                terrain: [ Terrain.DATACENTER ],
              },
            },
          ],
        },
      ],
    })
    expect(problems).toContain('site type bunker: no cell matches its terrain rule')
    expect(problems.some(problem => problem.startsWith('site type grove'))).toBe(false)
    expect(problems).toContain('chain test_chain step 2: no passable cell of datacenter')
    expect(siteRuleProblems({
      world: world(),
      site_types: SITE_TYPES,
      chains: [],
    })).toEqual([])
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
      count: 8,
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
    expect(spawns.length).toBeLessThan(8)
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
          terrain: [ Terrain.FOREST ],
          direction: 'w',
        },
        random: createSeededRandom(seed, 'anchor'),
      })!
      expect(manhattan(origin, cell.coordinates)).toBeGreaterThanOrEqual(6)
      expect(manhattan(origin, cell.coordinates)).toBeLessThanOrEqual(8)
      expect(cell.terrain).toBe(Terrain.FOREST)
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
        terrain: [ Terrain.FOREST ],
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
      terrain: Terrain.MEGACITY,
    })
    expect(target).not.toBeNull()
    expect(chebyshev(target!.coordinates, {
      x: 12,
      y: 12,
    })).toBe(2)
    expect(target!.terrain).toBe(Terrain.MEGACITY)
  })
})

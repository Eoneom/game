import { describe, expect, it } from 'vitest'
import { FEATURE_BITS, Feature, TERRAIN_IDS, Terrain, UNKNOWN_TERRAIN_INDEX } from '@eoneom/api-client'

import {
  WorldTerrainGrid,
  altitudeBand,
  TERRAIN_OUTDATED_ERROR,
  cellTerrain,
  decodeTerrain,
  featureCells,
  featureSegments,
  hillshade,
  isCellKnown,
  patchTerrain,
  reliefPixels,
  terrainDescription,
  terrainLabel,
} from '#map/relief'

const SIZE = 4
const base64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes))

/** 4 × 4: sea row at the bottom, a hill rising east on row 3, a river and a road. */
const grid = (): WorldTerrainGrid => decodeTerrain({
  size: SIZE,
  seed: 7,
  generator_version: 1,
  road_revision: 0,
  terrain: base64([
    0, 0, 0, 0,
    4, 4, 4, 4,
    4, 4, 12, 12,
    4, 4, 4, 13,
  ].map(index => index)),
  altitude: base64([
    40, 40, 40, 40,
    80, 80, 80, 80,
    80, 90, 140, 200,
    80, 80, 80, 210,
  ]),
  features: base64([
    0, 0, 0, 0,
    FEATURE_BITS[Feature.RIVER], FEATURE_BITS[Feature.RIVER], FEATURE_BITS[Feature.RIVER] | FEATURE_BITS[Feature.ROAD] | FEATURE_BITS[Feature.BRIDGE], 0,
    0, 0, FEATURE_BITS[Feature.ROAD], 0,
    0, 0, FEATURE_BITS[Feature.ROAD], FEATURE_BITS[Feature.UNDERGROUND],
  ]),
  terrain_ids: [ ...TERRAIN_IDS ],
  unknown_index: UNKNOWN_TERRAIN_INDEX,
})

describe('terrain decoding (slice 055 §8)', () => {
  it('decodes the base64 arrays, row-major from (1, 1)', () => {
    const world = grid()
    expect(world.terrain).toHaveLength(16)
    expect(cellTerrain(world, { x: 1, y: 1 })).toEqual({ terrain: Terrain.SEA, altitude: 40, features: [] })
    expect(cellTerrain(world, { x: 3, y: 2 })).toEqual({
      terrain: Terrain.PLAIN,
      altitude: 80,
      features: [ Feature.RIVER, Feature.ROAD, Feature.BRIDGE ],
    })
    expect(cellTerrain(world, { x: 4, y: 4 })?.terrain).toBe(Terrain.MOUNTAIN)
    expect(cellTerrain(world, { x: 5, y: 1 })).toBeUndefined()
    expect(cellTerrain(undefined, { x: 1, y: 1 })).toBeUndefined()
  })

  it('refuses a terrain document of the old shape (a copy cached before slice 055)', () => {
    const old = { size: 100, terrain: 'frl' } as unknown as Parameters<typeof decodeTerrain>[0]
    expect(() => decodeTerrain(old)).toThrow(TERRAIN_OUTDATED_ERROR)
  })

  it('labels terrains, altitude bands and features in French', () => {
    expect(terrainLabel(Terrain.DATACENTER)).toBe('Champ de serveurs')
    expect(terrainLabel(undefined)).toBe('Inconnu')
    expect(altitudeBand(80)).toBe('Basse')
    expect(altitudeBand(140)).toBe('Moyenne')
    expect(altitudeBand(210)).toBe('Haute')
    expect(terrainDescription({ terrain: Terrain.PLAIN, altitude: 80, features: [ Feature.RIVER, Feature.ROAD ] }))
      .toBe('Altitude : Basse · Rivière, Ancienne route')
    expect(terrainDescription({ terrain: Terrain.LAKE, altitude: 70, features: [] })).toBe('')
  })
})

describe('shaded relief (slice 055 §8)', () => {
  it('lights slopes facing the north-west, darkens the others, keeps the sea flat', () => {
    const world = grid()
    const shade = hillshade(world)
    expect(shade[0]).toBe(1)
    // (3, 3) rises to the east: it faces west, towards the light; (1, 2) is flat.
    expect(shade[(3 - 1) * SIZE + 3 - 1]).toBeGreaterThan(shade[(2 - 1) * SIZE + 1 - 1])
    const pixels = reliefPixels(world)
    expect(pixels).toHaveLength(16 * 4)
    // North row first: pixel 0 is (1, 4).
    expect(pixels[3]).toBe(255)
    expect(pixels[((SIZE - 1) * SIZE) * 4 + 2]).toBe(72)
  })

  it('joins river and road cells through their centres, without doubling diagonals', () => {
    const world = grid()
    expect(Array.from(featureSegments(world, Feature.RIVER))).toEqual([ 1, 2, 2, 2, 2, 2, 3, 2 ])
    expect(Array.from(featureSegments(world, Feature.ROAD))).toEqual([ 3, 2, 3, 3, 3, 3, 3, 4 ])
    expect(Array.from(featureCells(world, Feature.BRIDGE))).toEqual([ 3, 2 ])
  })
})

describe('fog of war on the relief (slice 064)', () => {
  const fogged = (): WorldTerrainGrid => {
    const world = grid()
    // (4, 3) and (4, 4) are Inconnu: terrain 255, altitude 0, no feature.
    for (const index of [ (3 - 1) * SIZE + 3, (4 - 1) * SIZE + 3 ]) {
      world.terrain[index] = UNKNOWN_TERRAIN_INDEX
      world.altitude[index] = 0
      world.features[index] = 0
    }
    return world
  }

  it('hides an Inconnu cell: no terrain, no altitude, a flat parchment pixel', () => {
    const world = fogged()
    expect(isCellKnown(world, { x: 4, y: 4 })).toBe(false)
    expect(isCellKnown(world, { x: 3, y: 4 })).toBe(true)
    expect(isCellKnown(world, { x: 9, y: 9 })).toBe(false)
    expect(cellTerrain(world, { x: 4, y: 4 })).toBeUndefined()
    const shade = hillshade(world)
    expect(shade[(4 - 1) * SIZE + 3]).toBe(1)
    // The known neighbour (3, 3) sees no cliff where the map ends.
    expect(shade[(3 - 1) * SIZE + 2]).toBeLessThan(1.35)
    const pixels = reliefPixels(world)
    // (4, 4) is the last pixel of the north row.
    const offset = (SIZE - 1) * 4
    expect(Math.abs(pixels[offset] - 38)).toBeLessThanOrEqual(2)
  })

  it('patches the cells a reveal mapped into a new grid, the old one untouched', () => {
    const world = fogged()
    const mountain = TERRAIN_IDS.indexOf(Terrain.MOUNTAIN)
    const next = patchTerrain(world, [ [ 4, 4, mountain, 210, 0, 1, 1, 1, 1 ], [ 1, 1, 0, 40, 0, 1, 1, 1, 1 ] ])
    expect(next).not.toBe(world)
    expect(cellTerrain(next, { x: 4, y: 4 })).toEqual({ terrain: Terrain.MOUNTAIN, altitude: 210, features: [] })
    expect(cellTerrain(world, { x: 4, y: 4 })).toBeUndefined()
    // Already known cells only: nothing to redraw.
    expect(patchTerrain(next, [ [ 1, 1, 0, 40, 0, 1, 1, 1, 1 ] ])).toBe(next)
  })
})

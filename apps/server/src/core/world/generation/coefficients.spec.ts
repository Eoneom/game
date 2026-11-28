import {
  buildCoefficients,
  cellCoefficients,
} from '#core/world/generation/coefficients'
import {
  featureFlags,
  Feature,
} from '#core/world/value/feature'
import {
  Terrain,
  terrainIndex,
} from '#core/world/value/terrain'

const MID_NOISE = {
  plastic: 0.5,
  mushroom: 0.5,
  water: 0.5,
  solar: 0.5,
}

describe('cell coefficients (slice 055 §6)', () => {
  it('reads the terrain table without features (noise centred)', () => {
    expect(cellCoefficients({
      terrain: Terrain.FOREST,
      features: 0,
      shore: false,
      noise: MID_NOISE,
    })).toEqual({
      plastic: 0.8,
      mushroom: 2,
      water: 1.4,
      solar: 0.6,
    })
    expect(cellCoefficients({
      terrain: Terrain.DESERT,
      features: 0,
      shore: false,
      noise: MID_NOISE,
    })).toEqual({
      plastic: 0.8,
      mushroom: 0.5,
      water: 0.5,
      solar: 1.9,
    })
    expect(cellCoefficients({
      terrain: Terrain.MEGACITY,
      features: 0,
      shore: false,
      noise: MID_NOISE,
    }).plastic).toBe(2)
  })

  it('adds the feature modifiers: river, shore, underground, road', () => {
    expect(cellCoefficients({
      terrain: Terrain.PLAIN,
      features: featureFlags([
        Feature.RIVER,
        Feature.ROAD,
      ]),
      shore: true,
      noise: MID_NOISE,
    })).toEqual({
      plastic: 1.1,
      mushroom: 1.1,
      water: 1.6,
      solar: 1.2,
    })
    expect(cellCoefficients({
      terrain: Terrain.RUINS,
      features: featureFlags([ Feature.UNDERGROUND ]),
      shore: false,
      noise: MID_NOISE,
    }).mushroom).toBe(1.5)
  })

  it('applies ± 0.1 of noise and clamps to [0.5, 2.0]', () => {
    expect(cellCoefficients({
      terrain: Terrain.PLAIN,
      features: 0,
      shore: false,
      noise: {
        plastic: 0,
        mushroom: 1,
        water: 0.75,
        solar: 0.25,
      },
    })).toEqual({
      plastic: 0.9,
      mushroom: 1.1,
      water: 1.05,
      solar: 1.15,
    })
    const extreme = cellCoefficients({
      terrain: Terrain.FOREST,
      features: featureFlags([
        Feature.RIVER,
        Feature.UNDERGROUND,
      ]),
      shore: true,
      noise: {
        plastic: 1,
        mushroom: 1,
        water: 1,
        solar: 0,
      },
    })
    expect(extreme.mushroom).toBe(2)
    expect(extreme.water).toBe(2)
    expect(cellCoefficients({
      terrain: Terrain.DUNES,
      features: 0,
      shore: false,
      noise: {
        plastic: 0,
        mushroom: 0,
        water: 0,
        solar: 1,
      },
    })).toEqual({
      plastic: 0.5,
      mushroom: 0.5,
      water: 0.5,
      solar: 2,
    })
  })

  it('keeps every cell of a grid within range, shore cells next to the lake', () => {
    const size = 4
    const terrain = new Uint8Array(size * size).fill(terrainIndex(Terrain.PLAIN))
    terrain[0] = terrainIndex(Terrain.LAKE)
    const { water } = buildCoefficients({
      seed: 1,
      size,
      terrain,
      features: new Uint8Array(size * size),
    })
    // (1, 0) touches the lake: base 1 + 0.2 ± 0.1; (3, 3) does not: 1 ± 0.1.
    expect(water[1]).toBeGreaterThanOrEqual(1.1)
    expect(water[15]).toBeLessThanOrEqual(1.1)
  })
})

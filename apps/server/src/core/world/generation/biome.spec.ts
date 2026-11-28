import { classifyBiomes } from '#core/world/generation/biome'
import { buildClimate } from '#core/world/generation/climate'
import { erode } from '#core/world/generation/erosion'
import { quantile } from '#core/world/generation/grid'
import {
  buildHeight,
  isEdge,
  normaliseAltitude,
} from '#core/world/generation/height'
import { buildHydrology } from '#core/world/generation/hydrology'
import { traceRivers } from '#core/world/generation/rivers'
import { FEATURE_BITS } from '#core/world/value/feature'
import {
  TERRAIN_IDS,
  Terrain,
} from '#core/world/value/terrain'

const SIZE = 160

const pipeline = (seed: number) => {
  const height = buildHeight({
    seed,
    size: SIZE,
  })
  erode({
    height,
    size: SIZE,
  })
  const hydrology = buildHydrology({
    altitude: normaliseAltitude(height),
    size: SIZE,
    isEdge: index => isEdge(SIZE, index),
  })
  const river = traceRivers({
    hydrology,
    size: SIZE,
  })
  const climate = buildClimate({
    seed,
    size: SIZE,
    altitude: hydrology.filled,
    isSea: index => hydrology.ocean[index] === 1,
    isLake: index => hydrology.lake[index] === 1,
    isRiver: index => river[index] === 1,
  })
  return {
    hydrology,
    river,
    climate,
    ...classifyBiomes({
      seed,
      size: SIZE,
      altitude: hydrology.filled,
      hydrology,
      river,
      climate,
    }),
  }
}

describe('biome classification (slice 055 §3 steps 3, 8, 9)', () => {
  it('grows the last forests only where it is cool and wet', () => {
    for (const seed of [
      1,
      2,
      3,
    ]) {
      const {
        terrain,
        climate,
        hydrology,
      } = pipeline(seed)
      const land = (index: number) => !hydrology.ocean[index] && !hydrology.flooded[index] && !hydrology.lake[index]
      const median_temperature = quantile(climate.temperature, land, 0.5)
      const wet = quantile(climate.moisture, land, 0.55)
      const hot = quantile(climate.temperature, land, 0.7)
      const dry = quantile(climate.moisture, land, 0.35)
      let forests = 0
      terrain.forEach((value, index) => {
        if (TERRAIN_IDS[value] !== Terrain.FOREST) {
          return
        }
        forests += 1
        expect(climate.temperature[index]).toBeLessThan(median_temperature)
        expect(climate.moisture[index]).toBeGreaterThan(wet)
        expect(climate.temperature[index] > hot && climate.moisture[index] < dry).toBe(false)
      })
      expect(forests).toBeGreaterThan(0)
    }
  })

  it('dries the rivers of hot and dry zones and floods the old coast', () => {
    const {
      features,
      terrain,
      river,
      hydrology,
    } = pipeline(4)
    let flowing = 0
    river.forEach((value, index) => {
      if (!value) {
        return
      }
      const flags = features[index]
      expect((flags & FEATURE_BITS.river) !== 0 || (flags & FEATURE_BITS.dry_riverbed) !== 0).toBe(true)
      flowing += flags & FEATURE_BITS.river ? 1 : 0
    })
    expect(flowing).toBeGreaterThan(0)
    hydrology.flooded.forEach((value, index) => {
      if (value) {
        expect([
          Terrain.SEA,
          Terrain.MARSH,
        ]).toContain(TERRAIN_IDS[terrain[index]])
      }
    })
    hydrology.ocean.forEach((value, index) => {
      if (value) {
        expect(TERRAIN_IDS[terrain[index]]).toBe(Terrain.SEA)
      }
    })
  })
})

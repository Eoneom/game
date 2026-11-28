import { inflateSync } from 'zlib'
import {
  describeProportions,
  renderWorldPreview,
} from '#adapter/world/preview'
import {
  measureWorld,
  WorldGenerator,
} from '#core/world/generation/generator'

describe('world preview (slice 055 §3, world:preview)', () => {
  const world = WorldGenerator.generate({
    seed: 5,
    size: 48,
  })

  it('renders the generation as an RGB PNG of size × scale', () => {
    const png = renderWorldPreview(world, 3)
    expect(png.subarray(0, 8)).toEqual(Buffer.from([
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
    ]))
    expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR')
    expect(png.readUInt32BE(16)).toBe(144)
    expect(png.readUInt32BE(20)).toBe(144)
    const idat = png.indexOf('IDAT')
    const length = png.readUInt32BE(idat - 4)
    const raw = inflateSync(png.subarray(idat + 4, idat + 4 + length))
    expect(raw).toHaveLength((144 * 3 + 1) * 144)
  })

  it('prints one line per target proportion and the terrain counts', () => {
    const lines = describeProportions(measureWorld(world))
    expect(lines).toHaveLength(9)
    expect(lines[0]).toMatch(/^water \d+\.\d % of all cells \(target 30 %\)$/)
    expect(lines[7]).toMatch(/^river mouths \d+/)
    expect(lines[8]).toContain('sea ')
  })
})

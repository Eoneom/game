import { deflateSync } from 'zlib'
import type {
  GeneratedWorld,
  WorldProportions,
} from '#core/world/generation/generator'
import { FEATURE_BITS } from '#core/world/value/feature'
import {
  Terrain,
  TERRAIN_IDS,
} from '#core/world/value/terrain'

/** Developer preview of a generation (slice 055 §3, `world:preview`): a PNG and the proportions as text. */

/** Flat colour per terrain, close to the map palette. */
const COLORS: Record<Terrain, [number, number, number]> = {
  [Terrain.SEA]: [
    34,
    58,
    82 
  ],
  [Terrain.DROWNED_CITY]: [
    62,
    84,
    100 
  ],
  [Terrain.LAKE]: [
    48,
    86,
    116 
  ],
  [Terrain.MARSH]: [
    70,
    92,
    72 
  ],
  [Terrain.PLAIN]: [
    128,
    124,
    84 
  ],
  [Terrain.SCRUB]: [
    112,
    112,
    72 
  ],
  [Terrain.SCORCHED_PLAIN]: [
    140,
    106,
    70 
  ],
  [Terrain.DESERT]: [
    176,
    146,
    98 
  ],
  [Terrain.DUNES]: [
    200,
    170,
    110 
  ],
  [Terrain.SALT_FLAT]: [
    206,
    200,
    186 
  ],
  [Terrain.FOREST]: [
    46,
    92,
    60 
  ],
  [Terrain.DEAD_FOREST]: [
    96,
    86,
    66 
  ],
  [Terrain.HILLS]: [
    120,
    108,
    80 
  ],
  [Terrain.MOUNTAIN]: [
    112,
    100,
    92 
  ],
  [Terrain.PEAK]: [
    196,
    192,
    188 
  ],
  [Terrain.RUINS]: [
    120,
    96,
    84 
  ],
  [Terrain.MEGACITY]: [
    150,
    70,
    64 
  ],
  [Terrain.DATACENTER]: [
    170,
    90,
    150 
  ],
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
  }
  return c >>> 0
})

const crc32 = (buffer: Buffer): number => {
  let crc = 0xFFFFFFFF
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8)
  }
  return (crc ^ 0xFFFFFFFF) >>> 0
}

const chunk = (type: string, data: Buffer): Buffer => {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([
    Buffer.from(type, 'ascii'),
    data,
  ])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([
    length,
    body,
    crc,
  ])
}

/** RGB pixels (row-major, top row first) to a PNG file. */
const encodePng = (width: number, height: number, rgb: Uint8Array): Buffer => {
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 3 + 1)] = 0
    Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(raw, y * (width * 3 + 1) + 1)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  return Buffer.concat([
    Buffer.from([
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10 
    ]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** The world as a PNG: terrain colour × hillshade (light from the north-west), roads, rivers, bridges and dams. */
export const renderWorldPreview = (world: GeneratedWorld, scale = 2): Buffer => {
  const size = world.size
  const width = size * scale
  const rgb = new Uint8Array(width * width * 3)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x
      const terrain = TERRAIN_IDS[world.terrain[index]]
      let [
        r,
        g,
        b,
      ] = COLORS[terrain]
      const west = world.altitude[y * size + Math.max(0, x - 1)]
      const north = world.altitude[Math.min(size - 1, y + 1) * size + x]
      const shade = Math.max(0.55, Math.min(1.35, 1 + (world.altitude[index] - (west + north) / 2) * 0.04))
      r *= shade
      g *= shade
      b *= shade
      const flags = world.features[index]
      if (flags & FEATURE_BITS.road) {
        [
          r,
          g,
          b 
        ] = [
          214,
          196,
          150 
        ]
      } else if (flags & FEATURE_BITS.river) {
        [
          r,
          g,
          b 
        ] = [
          70,
          130,
          190 
        ]
      } else if (flags & FEATURE_BITS.dry_riverbed) {
        [
          r,
          g,
          b 
        ] = [
          166,
          140,
          110 
        ]
      }
      if (flags & (FEATURE_BITS.bridge | FEATURE_BITS.dam)) {
        [
          r,
          g,
          b 
        ] = [
          240,
          230,
          210 
        ]
      }
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const px = x * scale + dx
          const py = (size - 1 - y) * scale + dy
          const offset = (py * width + px) * 3
          rgb[offset] = Math.min(255, r)
          rgb[offset + 1] = Math.min(255, g)
          rgb[offset + 2] = Math.min(255, b)
        }
      }
    }
  }
  return encodePng(width, width, rgb)
}

const percent = (value: number) => `${(value * 100).toFixed(1)} %`

/** One line per target proportion of slice 055 §3, then the cells per terrain. */
export const describeProportions = (proportions: WorldProportions): string[] => [
  `water ${percent(proportions.water)} of all cells (target 30 %)`,
  `forest ${percent(proportions.forest)} of land (target ≤ 4 %)`,
  `heat ${percent(proportions.heat)} (target 25 %)`,
  `relief ${percent(proportions.relief)} (target 20 %), peaks ${percent(proportions.peak)} (≤ 3 %)`,
  `human ${percent(proportions.human)} (target 8 %)`,
  `marsh ${percent(proportions.marsh)} (target 6 %)`,
  `livable ${percent(proportions.livable)} (target ≥ 55 %)`,
  `river mouths ${proportions.river_mouths} (target ≥ 6)`,
  Object.entries(proportions.counts).map(([
    terrain,
    count,
  ]) => `${terrain} ${count}`).join(', '),
]

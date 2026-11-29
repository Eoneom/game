import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BuildingCode, DefenseCode, FactionCode, RELIC_CODES, TechnologyCode, TroopCode, playableFactionCodes } from '@eoneom/api-client'

import { buildingImageSrc } from '#building/image'
import { defenseImageSrc } from '#defense/image'
import { factionArtSrc } from '#faction/art'
import { SITE_ART_TYPES, siteArtSrc } from '#expedition/art'
import { GUILD_ART_FACTIONS, isGuildExclusiveCode, setGuildArtFaction } from '#guild/art'
import { relicImageSrc } from '#relic/image'
import { technologyImageSrc } from '#technology/image'
import { troopImageSrc } from '#troop/image'
import { artSmallSrc } from '#ui/art-image'

/**
 * Slice 047: every catalogue entry has its own picture, on disk, distinct from every other one, a 512² WebP with its
 * 256² small variant, each ≤ 150 KB (spec 047 « Optimisation »). Guild exclusives (slice 056) are checked once per
 * playable faction dressing.
 */
const PUBLIC_DIR = join(__dirname, '..', '..', 'public')
const MAX_BYTES = 150 * 1024
const SIZES: [ (src: string) => string, number ][] = [ [ src => src, 512 ], [ artSmallSrc, 256 ] ]

/** Width × height from the RIFF header of a WebP file (lossy VP8, lossless VP8L or extended VP8X). */
const webpSize = (file: string): { width: number, height: number } => {
  const data = readFileSync(file)
  if (data.toString('ascii', 0, 4) !== 'RIFF' || data.toString('ascii', 8, 12) !== 'WEBP') return { width: 0, height: 0 }
  switch (data.toString('ascii', 12, 16)) {
    case 'VP8 ': return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff }
    case 'VP8L': { const bits = data.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 } }
    case 'VP8X': return { width: data.readUIntLE(24, 3) + 1, height: data.readUIntLE(27, 3) + 1 }
    default: return { width: 0, height: 0 }
  }
}

interface Catalogue {
  name: string
  folder: string
  codes: string[]
  resolve: (code: string) => string
}

const CATALOGUES: Catalogue[] = [
  { name: 'technology', folder: 'technologies', codes: Object.values(TechnologyCode), resolve: code => technologyImageSrc(code as TechnologyCode) },
  { name: 'building', folder: 'buildings', codes: Object.values(BuildingCode), resolve: code => buildingImageSrc(code as BuildingCode) },
  { name: 'troop', folder: 'troops', codes: Object.values(TroopCode), resolve: code => troopImageSrc(code as TroopCode) },
  { name: 'defense', folder: 'defenses', codes: Object.values(DefenseCode), resolve: code => defenseImageSrc(code as DefenseCode) },
  { name: 'relic', folder: 'relics', codes: [ ...RELIC_CODES ], resolve: code => relicImageSrc(code as typeof RELIC_CODES[number]) },
  { name: 'site', folder: 'sites', codes: [ ...SITE_ART_TYPES ], resolve: siteArtSrc },
]

/** Every (catalogue, code, src) triple, guild exclusives once per faction dressing. */
const entries = (): { catalogue: string, code: string, src: string, expected: string }[] => {
  const all: { catalogue: string, code: string, src: string, expected: string }[] = []
  for (const catalogue of CATALOGUES) {
    for (const code of catalogue.codes) {
      if (isGuildExclusiveCode(code)) {
        for (const faction of GUILD_ART_FACTIONS) {
          setGuildArtFaction(faction as FactionCode)
          all.push({ catalogue: catalogue.name, code: `${code}@${faction}`, src: catalogue.resolve(code), expected: `/guilds/${faction}/${code}.webp` })
        }
      } else {
        all.push({ catalogue: catalogue.name, code, src: catalogue.resolve(code), expected: `/${catalogue.folder}/${code}.webp` })
      }
    }
  }
  return all
}

const fileOf = (src: string): string => join(PUBLIC_DIR, src)

describe('catalogue artwork (slice 047)', () => {
  const all = entries()

  it('resolves every code to its own path, with no placeholder left', () => {
    const borrowed = all.filter(entry => entry.src !== entry.expected).map(entry => `${entry.catalogue}: ${entry.code} → ${entry.src}`)
    expect(borrowed).toEqual([])
  })

  it('has a file on disk for every picture and its small variant', () => {
    const missing = all.flatMap(entry => [ entry.src, artSmallSrc(entry.src) ]).filter(src => !existsSync(fileOf(src)))
    expect(missing).toEqual([])
  })

  it('never shows the same picture for two entries, within or across catalogues', () => {
    const by_src = new Map<string, string[]>()
    for (const entry of all) by_src.set(entry.src, [ ...(by_src.get(entry.src) ?? []), `${entry.catalogue}: ${entry.code}` ])
    const shared = [ ...by_src ].filter(([ , users ]) => users.length > 1).map(([ src, users ]) => `${users.join(', ')} → ${src}`)
    expect(shared).toEqual([])
  })

  it('never ships the same image content twice', () => {
    const by_hash = new Map<string, string[]>()
    for (const { src } of all) {
      const hash = createHash('md5').update(readFileSync(fileOf(src))).digest('hex')
      by_hash.set(hash, [ ...(by_hash.get(hash) ?? []), src ])
    }
    const copies = [ ...by_hash.values() ].filter(srcs => srcs.length > 1).map(srcs => srcs.join(' = '))
    expect(copies).toEqual([])
  })

  it('keeps every picture a square WebP of 512 px (256 px for the small one), at most 150 KB', () => {
    const wrong = all.flatMap(({ src }) => SIZES.flatMap(([ variant, size ]) => {
      const file = fileOf(variant(src))
      const { width, height } = webpSize(file)
      const bytes = statSync(file).size
      return width === size && height === size && bytes <= MAX_BYTES ? [] : [ `${variant(src)}: ${width}×${height}, ${Math.round(bytes / 1024)} KB` ]
    }))
    expect(wrong).toEqual([])
  })
})

/**
 * Signup faction pictures (slices 002, 062): generated apart from the catalogues (`art generate factions/`). Checked
 * once the first one is on disk, so the suite stays green until they are delivered, then every playable faction
 * needs both files at the 047 sizes.
 */
describe('faction artwork (signup)', () => {
  const srcs = playableFactionCodes().map(code => factionArtSrc(code))
  const delivered = srcs.some(src => existsSync(fileOf(src)))

  it.runIf(delivered)('has both WebP files of every playable faction, square, 512 and 256 px, at most 150 KB', () => {
    const wrong = srcs.flatMap(src => SIZES.flatMap(([ variant, size ]) => {
      const file = fileOf(variant(src))
      if (!existsSync(file)) return [ `${variant(src)}: missing` ]
      const { width, height } = webpSize(file)
      const bytes = statSync(file).size
      return width === size && height === size && bytes <= MAX_BYTES ? [] : [ `${variant(src)}: ${width}×${height}, ${Math.round(bytes / 1024)} KB` ]
    }))
    expect(wrong).toEqual([])
  })
})

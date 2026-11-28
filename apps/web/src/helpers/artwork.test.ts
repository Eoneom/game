import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BuildingCode, DefenseCode, FactionCode, RELIC_CODES, TechnologyCode, TroopCode } from '@eoneom/api-client'

import { buildingImageSrc } from '#building/image'
import { defenseImageSrc } from '#defense/image'
import { SITE_ART_TYPES, siteArtSrc } from '#expedition/art'
import { GUILD_ART_FACTIONS, isGuildExclusiveCode, setGuildArtFaction } from '#guild/art'
import { relicImageSrc } from '#relic/image'
import { technologyImageSrc } from '#technology/image'
import { troopImageSrc } from '#troop/image'

/**
 * Slice 047: every catalogue entry has its own picture, on disk, distinct from every other one, 1024² and
 * ≤ 800 KB. Guild exclusives (slice 056) are checked once per playable faction dressing.
 */
const PUBLIC_DIR = join(__dirname, '..', '..', 'public')
const MAX_BYTES = 800 * 1024
const SIZE = 1024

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
          all.push({ catalogue: catalogue.name, code: `${code}@${faction}`, src: catalogue.resolve(code), expected: `/guilds/${faction}/${code}.png` })
        }
      } else {
        all.push({ catalogue: catalogue.name, code, src: catalogue.resolve(code), expected: `/${catalogue.folder}/${code}.png` })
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

  it('has a file on disk for every picture', () => {
    const missing = all.filter(entry => !existsSync(fileOf(entry.src))).map(entry => entry.src)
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

  it('keeps every picture square at 1024 px and at most 800 KB', () => {
    const wrong = all.flatMap(({ src }) => {
      const file = fileOf(src)
      const header = readFileSync(file).subarray(16, 24)
      const width = header.readUInt32BE(0)
      const height = header.readUInt32BE(4)
      const bytes = statSync(file).size
      return width === SIZE && height === SIZE && bytes <= MAX_BYTES ? [] : [ `${src}: ${width}×${height}, ${Math.round(bytes / 1024)} KB` ]
    })
    expect(wrong).toEqual([])
  })
})

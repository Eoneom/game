import { GUILD_CONTENT } from '#content/guilds/index'
import { FactionCode } from '#core/faction/constant/code'
import { playableFactionCodes } from '#core/faction/constant/playable'
import {
  GUILD_CODES,
  GUILD_SERVICE_CODES,
  GuildCode,
} from '#core/guild/constant/code'
import { guildExclusives } from '#core/guild/constant/exclusive'
import { BuildingCode } from '#core/building/constant/code'
import { TroopCode } from '#core/troop/constant/code'

const EXCLUSIVE_CODES = GUILD_CODES.flatMap(code => guildExclusives(code).map(exclusive => exclusive.code))

describe('guild content (slice 056 §2)', () => {
  it('dresses the eight guilds and every exclusive for each playable faction', () => {
    for (const faction_code of playableFactionCodes()) {
      const faction = GUILD_CONTENT.factions[faction_code]
      expect(faction).toBeDefined()
      for (const guild of GUILD_CODES) {
        expect(faction?.guilds[guild].name.length).toBeGreaterThan(0)
        expect(faction?.guilds[guild].description.length).toBeGreaterThan(20)
      }
      for (const code of EXCLUSIVE_CODES) {
        expect(faction?.exclusives[code]?.name, `${faction_code} ${code}`).toBeTruthy()
        expect(faction?.exclusives[code]?.description.length, `${faction_code} ${code}`).toBeGreaterThan(20)
      }
      expect(Object.keys(faction?.exclusives ?? {}).sort()).toEqual([ ...EXCLUSIVE_CODES ].sort())
    }
  })

  it('uses the guild names of the spec table', () => {
    expect(GUILD_CONTENT.factions[FactionCode.THE_CONFEDERATION]?.guilds[GuildCode.ARMY].name).toBe('Légion Franche')
    expect(GUILD_CONTENT.factions[FactionCode.THE_SYMBIOSIS]?.guilds[GuildCode.HAULERS].name).toBe('Les Porteurs du Mycélium')
    expect(GUILD_CONTENT.factions[FactionCode.THE_BASTION_ORDER]?.guilds[GuildCode.SHADOWS].name).toBe('Les Inquisiteurs Gris')
    expect(GUILD_CONTENT.factions[FactionCode.THE_SYMBIOSIS]?.exclusives[TroopCode.ARMY_BREACHER]?.name).toBe('Bélier d’écorce')
    expect(GUILD_CONTENT.factions[FactionCode.THE_BASTION_ORDER]?.exclusives[TroopCode.ARMY_BREACHER]?.name).toBe('Masse de la Brèche')
    expect(GUILD_CONTENT.factions[FactionCode.THE_CONFEDERATION]?.exclusives[BuildingCode.BUILDERS_WORKSHOP]?.name).toBe('Atelier d’architecture')
  })

  it('names each faction\'s exclusives its own way', () => {
    for (const code of EXCLUSIVE_CODES) {
      const names = playableFactionCodes().map(faction_code => GUILD_CONTENT.factions[faction_code]?.exclusives[code]?.name)
      expect(new Set(names).size, code).toBe(names.length)
    }
  })

  it('has rules text for every guild, exclusive and service', () => {
    for (const guild of GUILD_CODES) {
      const rules = GUILD_CONTENT.rules.guilds[guild]
      expect(rules.passive && rules.boost && rules.domain && rules.neutral_name).toBeTruthy()
    }
    for (const code of EXCLUSIVE_CODES) {
      expect(GUILD_CONTENT.rules.exclusives[code]?.effect, code).toBeTruthy()
    }
    for (const service of GUILD_SERVICE_CODES) {
      expect(GUILD_CONTENT.rules.services[service].name).toBeTruthy()
      expect(GUILD_CONTENT.rules.services[service].description.length).toBeGreaterThan(20)
    }
  })

  it('follows the tone rules of 051 §1: no calendar year, no lecture words', () => {
    const texts = [
      ...Object.values(GUILD_CONTENT.factions).flatMap(faction => [
        ...Object.values(faction?.guilds ?? {}),
        ...Object.values(faction?.exclusives ?? {}),
      ]).flatMap(text => [
        text.name,
        text.description,
      ]),
    ]
    for (const text of texts) {
      expect(text, text).not.toMatch(/\b(1[89]|2[01])\d{2}\b/)
      expect(text, text).not.toMatch(/\b(vous devez|il faut|leçon|morale)\b/i)
    }
  })
})

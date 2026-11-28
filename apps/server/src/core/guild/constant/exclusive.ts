/** Relative imports only: re-exported by the API client. The guild exclusives of slice 056 §3. */
import { BuildingCode } from '../../building/constant/code'
import { DefenseCode } from '../../defense/constant/code'
import { TechnologyCode } from '../../technology/constant/code'
import { TroopCode } from '../../troop/constant/code'
import { GuildCode } from './code'

export type GuildExclusiveKind = 'building' | 'technology' | 'troop' | 'defense'

export const GUILD_BUILDINGS: Partial<Record<BuildingCode, GuildCode>> = {
  [BuildingCode.BUILDERS_WORKSHOP]: GuildCode.BUILDERS,
  [BuildingCode.SCHOLARS_LIBRARY]: GuildCode.SCHOLARS,
  [BuildingCode.MERCHANTS_HOUSE]: GuildCode.MERCHANTS,
  [BuildingCode.HAULERS_RELAY]: GuildCode.HAULERS,
  [BuildingCode.ARMY_BARRACKS]: GuildCode.ARMY,
  [BuildingCode.WARDENS_REPAIR]: GuildCode.WARDENS,
  [BuildingCode.DIGGERS_MAPPER]: GuildCode.DIGGERS,
  [BuildingCode.SHADOWS_DEN]: GuildCode.SHADOWS,
}

export const GUILD_TECHNOLOGIES: Partial<Record<TechnologyCode, GuildCode>> = {
  [TechnologyCode.BUILDERS_PREFAB]: GuildCode.BUILDERS,
  [TechnologyCode.SCHOLARS_REVERSE]: GuildCode.SCHOLARS,
  [TechnologyCode.SCHOLARS_METHOD]: GuildCode.SCHOLARS,
  [TechnologyCode.DIGGERS_STRATIGRAPHY]: GuildCode.DIGGERS,
}

export const GUILD_TROOPS: Partial<Record<TroopCode, GuildCode>> = {
  [TroopCode.BUILDERS_ENGINEER]: GuildCode.BUILDERS,
  [TroopCode.MERCHANTS_CARAVAN]: GuildCode.MERCHANTS,
  [TroopCode.HAULERS_MEGAHAULER]: GuildCode.HAULERS,
  [TroopCode.ARMY_ELITE]: GuildCode.ARMY,
  [TroopCode.ARMY_BREACHER]: GuildCode.ARMY,
  [TroopCode.DIGGERS_DIGGER]: GuildCode.DIGGERS,
  [TroopCode.SHADOWS_SHADE]: GuildCode.SHADOWS,
  [TroopCode.SHADOWS_SCAVENGER]: GuildCode.SHADOWS,
}

export const GUILD_DEFENSES: Partial<Record<DefenseCode, GuildCode>> = {
  [DefenseCode.WARDENS_BULWARK]: GuildCode.WARDENS,
  [DefenseCode.WARDENS_HEAVY_TURRET]: GuildCode.WARDENS,
}

/** Maximum levels of the guild buildings and technologies (§3). */
export const GUILD_MAX_LEVEL: Partial<Record<BuildingCode | TechnologyCode, number>> = {
  [BuildingCode.BUILDERS_WORKSHOP]: 5,
  [BuildingCode.SCHOLARS_LIBRARY]: 10,
  [BuildingCode.MERCHANTS_HOUSE]: 10,
  [BuildingCode.HAULERS_RELAY]: 5,
  [BuildingCode.ARMY_BARRACKS]: 10,
  [BuildingCode.WARDENS_REPAIR]: 10,
  [BuildingCode.DIGGERS_MAPPER]: 5,
  [BuildingCode.SHADOWS_DEN]: 5,
  [TechnologyCode.BUILDERS_PREFAB]: 10,
  [TechnologyCode.SCHOLARS_REVERSE]: 5,
  [TechnologyCode.SCHOLARS_METHOD]: 10,
  [TechnologyCode.DIGGERS_STRATIGRAPHY]: 10,
}

export const GUILD_TROOP_CODES: readonly TroopCode[] = Object.keys(GUILD_TROOPS) as TroopCode[]

/** The guild of an exclusive, `null` for every regular code. */
export const exclusiveGuild = (kind: GuildExclusiveKind, code: string): GuildCode | null => {
  switch (kind) {
  case 'building': return GUILD_BUILDINGS[code as BuildingCode] ?? null
  case 'technology': return GUILD_TECHNOLOGIES[code as TechnologyCode] ?? null
  case 'troop': return GUILD_TROOPS[code as TroopCode] ?? null
  case 'defense': return GUILD_DEFENSES[code as DefenseCode] ?? null
  }
}

/** An exclusive is dormant for a player who is not a member of its guild; regular codes never are. */
export const isExclusiveDormant = (kind: GuildExclusiveKind, code: string, player_guild: GuildCode | null): boolean => {
  const guild = exclusiveGuild(kind, code)
  return guild !== null && guild !== player_guild
}

/** Every exclusive of a guild, in display order. */
export const guildExclusives = (guild: GuildCode): { kind: GuildExclusiveKind, code: string }[] => [
  ...Object.entries(GUILD_TROOPS).filter(([
    , owner 
  ]) => owner === guild).map(([ code ]) => ({
    kind: 'troop' as const,
    code 
  })),
  ...Object.entries(GUILD_BUILDINGS).filter(([
    , owner 
  ]) => owner === guild).map(([ code ]) => ({
    kind: 'building' as const,
    code 
  })),
  ...Object.entries(GUILD_DEFENSES).filter(([
    , owner 
  ]) => owner === guild).map(([ code ]) => ({
    kind: 'defense' as const,
    code 
  })),
  ...Object.entries(GUILD_TECHNOLOGIES).filter(([
    , owner 
  ]) => owner === guild).map(([ code ]) => ({
    kind: 'technology' as const,
    code 
  })),
]

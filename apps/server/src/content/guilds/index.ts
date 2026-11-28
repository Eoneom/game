import { BASTION_GUILDS } from '#content/guilds/bastion'
import { CONFEDERATION_GUILDS } from '#content/guilds/confederation'
import { GUILD_RULES } from '#content/guilds/rules'
import type {
  GuildContent,
  GuildText,
} from '#content/guilds/schema'
import { SYMBIOSIS_GUILDS } from '#content/guilds/symbiosis'
import { FactionCode } from '#core/faction/constant/code'
import type { GuildCode } from '#core/guild/constant/code'

/** The authored guild content (slice 056 §2): rules text and the three playable factions' names. */
export const GUILD_CONTENT: GuildContent = {
  rules: GUILD_RULES,
  factions: {
    [FactionCode.THE_CONFEDERATION]: CONFEDERATION_GUILDS,
    [FactionCode.THE_SYMBIOSIS]: SYMBIOSIS_GUILDS,
    [FactionCode.THE_BASTION_ORDER]: BASTION_GUILDS,
  },
}

/** A faction's name of a guild; the neutral name for a faction without guild content. */
export const guildName = (faction_code: FactionCode, guild_code: GuildCode): string => GUILD_CONTENT.factions[faction_code]?.guilds[guild_code].name ?? GUILD_CONTENT.rules.guilds[guild_code].neutral_name

/** A faction's name and description of an exclusive, `null` for a regular code or a faction without guilds. */
export const exclusiveText = (faction_code: FactionCode, code: string): GuildText | null => GUILD_CONTENT.factions[faction_code]?.exclusives[code] ?? null

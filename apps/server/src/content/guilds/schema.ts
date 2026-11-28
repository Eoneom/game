import type { FactionCode } from '#core/faction/constant/code'
import type {
  GuildCode,
  GuildServiceCode,
} from '#core/guild/constant/code'

export interface GuildText {
  name: string
  description: string
}

/** One playable faction's dressing of the eight guilds (§2): same rules, its own names and voice. */
export interface GuildFactionContent {
  faction_code: FactionCode
  guilds: Record<GuildCode, GuildText>
  /** Every exclusive of `GUILD_BUILDINGS` / `GUILD_TECHNOLOGIES` / `GUILD_TROOPS` / `GUILD_DEFENSES`. */
  exclusives: Record<string, GuildText>
}

/** Rules text shared by every faction (French), shown under the faction names. */
export interface GuildRulesContent {
  guilds: Record<GuildCode, { neutral_name: string, domain: string, passive: string, boost: string }>
  exclusives: Record<string, { effect: string }>
  services: Record<GuildServiceCode, GuildText>
}

export interface GuildContent {
  rules: GuildRulesContent
  factions: Partial<Record<FactionCode, GuildFactionContent>>
}

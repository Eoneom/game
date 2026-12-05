import { Factory } from '#adapter/factory'
import {
  exclusiveText,
  guildName,
} from '#content/guilds/index'
import {
  type GuildExclusiveKind,
  exclusiveGuild,
} from '#core/guild/constant/exclusive'
import type { GuildExclusiveInfo } from '#core/guild/view'

/**
 * Adds `guild` to the guild exclusives of a catalogue (slice 056 §6): their guild, the viewer's faction name and
 * description, and `dormant` when the viewer is not a member of that guild. Regular entries are left as they are.
 * The catalogue handlers call it on their entries (slice 073: through `app/`, not the guild port).
 */
export async function withGuildInfo<T extends { code: string }>({
  player_id,
  kind,
  entries,
}: {
  player_id: string
  kind: GuildExclusiveKind
  entries: T[]
}): Promise<(T & { guild?: GuildExclusiveInfo })[]> {
  if (!entries.some(entry => exclusiveGuild(kind, entry.code))) {
    return entries
  }
  const membership = await Factory.getGuildPort().membershipOf({ player_id })
  if (!membership) {
    return entries
  }
  return entries.map(entry => {
    const guild_code = exclusiveGuild(kind, entry.code)
    if (!guild_code) {
      return entry
    }
    const text = exclusiveText(membership.faction_code, entry.code)
    return {
      ...entry,
      guild: {
        guild_code,
        guild_name: guildName(membership.faction_code, guild_code),
        name: text?.name ?? entry.code,
        description: text?.description ?? '',
        dormant: membership.guild_code !== guild_code,
      },
    }
  })
}

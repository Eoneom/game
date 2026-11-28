import type { GuildCode } from '@server-core/guild/constant/code'

/** Slice 056: a guild exclusive in a catalogue, named in the viewer's faction; `dormant` outside its guild. */
export interface GuildExclusiveInfo {
  guild_code: GuildCode
  /** The guild in the viewer's faction (« Légion Franche »…), for « En sommeil — rejoignez la guilde X ». */
  guild_name: string
  name: string
  description: string
  dormant: boolean
}

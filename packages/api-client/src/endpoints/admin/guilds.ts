import type { FactionCode } from '@server-core/faction/constant/code'
import type { GuildCode } from '@server-core/guild/constant/code'
import { GenericResponse } from '../../response'
import type { GuildJobView } from '../guild/shared'

/** One guild member as the operator sees them (slice 056 `GET /admin/guilds`). */
export interface AdminGuildMember {
  player_id: string
  name: string
  faction_code: FactionCode
  guild_code: GuildCode
  joined_at: number | null
  boost_steps: number
  change_count: number
  strikes: number
  ban_until: number | null
  delivered: number
  failed: number
}

/** Players outside any guild who wait on a cooldown or carry strikes. */
export interface AdminGuildWatched {
  player_id: string
  name: string
  faction_code: FactionCode
  change_count: number
  cooldown_ends_at: number | null
  strikes: number
}

export type AdminGuildsResponse = GenericResponse<{
  members: AdminGuildMember[]
  watched: AdminGuildWatched[]
  jobs: (GuildJobView & { faction_code: FactionCode })[]
}>

export type AdminGuildActionResponse = GenericResponse<{ ok: true }>

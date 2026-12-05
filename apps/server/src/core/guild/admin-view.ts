/** What the guild admin reads send (slice 056). Relative imports only: re-exported by the API client (slice 073). */
import type { FactionCode } from '../faction/constant/code'
import type { GuildCode } from './constant/code'
import type { GuildJobView } from './view'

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

/** `GET /admin/guilds`: members, watched players and every job with its guild's faction. */
export interface AdminGuildsView {
  members: AdminGuildMember[]
  watched: AdminGuildWatched[]
  jobs: (GuildJobView & { faction_code: FactionCode })[]
}

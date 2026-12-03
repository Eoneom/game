import { FactionCode } from '@server-core/faction/constant/code'
import type { GuildCode } from '@server-core/guild/constant/code'
import type {
  AchievementCode,
  PlayerAchievementView
} from '@server-core/player/achievement'
import { RankingCategory } from '@server-core/ranking/value/category'
import { GenericResponse } from '../../response'

export type {
  AchievementCode,
  AchievementTier,
  PlayerAchievementView
} from '@server-core/player/achievement'

export interface PlayerProfileRequest {
  player_id: string
}

export interface PlayerProfileRank {
  category: RankingCategory
  rank: number
  /** Players ranked in that category in the snapshot. */
  ranked_count: number
  points: number
  rank_change_24h: number | null
  /** Rankings page where the player appears. */
  page: number
}

export interface PlayerProfileBiggestBattle {
  battle_id: string
  finished_at: number
  role: 'attacker' | 'defender' | 'reinforcement'
  /** From the profile owner's side. */
  outcome: 'victory' | 'defeat' | 'draw'
  target_kind: 'city' | 'outpost' | 'field' | 'movement'
  opponent: { id: string, name: string, faction_code: FactionCode, alliance_tag: string | null }
  /** Both sides. */
  units_destroyed: number
  /** `floor(battle_value / 1000)`, as ranking points. */
  points: number
}

export interface PlayerProfileBattleRecord {
  attacks_won: number
  attacks_lost: number
  attacks_drawn: number
  defenses_held: number
  defenses_lost: number
  units_destroyed: number
  units_lost: number
  biggest_battle: PlayerProfileBiggestBattle | null
}

/** `GET /player/:player_id/profile` (slice 054): the public profile of a Player. */
export interface PlayerProfileDataResponse {
  id: string
  name: string
  faction_code: FactionCode
  system_controlled: boolean
  alliance: { id: string, name: string, tag: string } | null
  /** Join date; null for system players. */
  joined_at: number | null
  city_count: number
  /** Latest snapshot; null before the first snapshot and for system players. Categories where the player is unranked are absent. */
  ranks: { computed_at: number, positions: PlayerProfileRank[] } | null
  /** Slice 052 contract: public achievements only, one entry per earned tier, newest first; empty for system players and until 052 ships. */
  achievements: PlayerAchievementView[]
  /** Chosen title (slice 052), null when none. */
  title_code: AchievementCode | null
  /** Slice 056: the player's guild (their faction's name) and the guild jobs they delivered; null without guild. */
  guild?: { guild_code: GuildCode, name: string, delivered: number } | null
  /** All zeros and `biggest_battle` null when nothing is recorded. */
  battle_record: PlayerProfileBattleRecord
  /** Share of the continent the player mapped, per mille (slice 064); `null` for system players. */
  map_share: number | null
  /** Slice 065: « Territoire : N cases », the cells claimed by the player's cities and permanent outposts. */
  territory_cells: number
  /** Viewer-relative flags for the action buttons. */
  viewer: { is_self: boolean, has_blocked: boolean }
}

export type PlayerProfileResponse = GenericResponse<PlayerProfileDataResponse>

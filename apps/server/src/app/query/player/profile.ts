import { Factory } from '#adapter/factory'
import { GenericQuery } from '#query/generic'
import type { GuildCode } from '#core/guild/constant/code'
import {
  loadRankChanges,
  rankingPageOf
} from '#query/ranking/shared'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { FactionCode } from '#core/faction/constant/code'
import {
  AchievementCode,
  PlayerAchievementView
} from '#core/player/achievement'
import {
  BattleRecordCounts,
  battleUnitsDestroyed,
  isAttackerWin
} from '#core/player/battle-record'
import { PlayerError } from '#core/player/error'
import { RankingService } from '#core/ranking/service'
import { RankingCategory } from '#core/ranking/value/category'
import { RankingKind } from '#core/ranking/value/kind'
import { isId } from '#shared/identification'
import { WorldCellCache } from '#app/query/world/world-cells'

interface PlayerProfileQueryRequest {
  viewer_id: string
  player_id: string
}

type PlayerProfileRank = {
  category: RankingCategory
  rank: number
  ranked_count: number
  points: number
  rank_change_24h: number | null
  page: number
}

type PlayerProfileBiggestBattle = {
  battle_id: string
  finished_at: number
  role: 'attacker' | 'defender' | 'reinforcement'
  outcome: 'victory' | 'defeat' | 'draw'
  target_kind: BattleTargetKind
  opponent: { id: string, name: string, faction_code: FactionCode, alliance_tag: string | null }
  units_destroyed: number
  points: number
}

type PlayerProfileBattleRecord = {
  attacks_won: number
  attacks_lost: number
  attacks_drawn: number
  defenses_held: number
  defenses_lost: number
  units_destroyed: number
  units_lost: number
  biggest_battle: PlayerProfileBiggestBattle | null
}

interface PlayerProfile {
  id: string
  name: string
  faction_code: FactionCode
  system_controlled: boolean
  alliance: { id: string, name: string, tag: string } | null
  joined_at: number | null
  city_count: number
  ranks: { computed_at: number, positions: PlayerProfileRank[] } | null
  achievements: PlayerAchievementView[]
  title_code: AchievementCode | null
  /** Slice 056: the guild (in the player's faction name) and the board jobs delivered; public. */
  guild: { guild_code: GuildCode, name: string, delivered: number } | null
  battle_record: PlayerProfileBattleRecord
  /** Slice 064: share of the continent the player mapped, per mille (`cells_mapped` / land cells); public. */
  map_share: number | null
  /** Slice 065: cells claimed by the player's cities and permanent outposts; a total, no settlement listed. */
  territory_cells: number
  viewer: { is_self: boolean, has_blocked: boolean }
}

const CATEGORY_ORDER = Object.values(RankingCategory)

/**
 * Public profile of a Player (slice 054): identity, ranks, public achievements and battle record. A constant number
 * of indexed reads, independent ones in parallel. System players get no ranks, join date or achievements.
 */
export class PlayerProfileQuery extends GenericQuery<PlayerProfileQueryRequest, PlayerProfile> {
  constructor() {
    super({ name: 'player:profile' })
  }

  protected async get({
    viewer_id,
    player_id,
  }: PlayerProfileQueryRequest): Promise<PlayerProfile> {
    if (!isId(player_id)) {
      throw new Error(PlayerError.NOT_FOUND)
    }
    const player = await this.repository.player.get(player_id)
    const system = player.system_controlled
    const is_self = viewer_id === player.id

    const [
      alliance,
      city_count,
      ranks,
      record,
      achievements,
      has_blocked,
      guild,
      map_share,
      territory_cells,
    ] = await Promise.all([
      this.loadAlliance(player.id),
      this.repository.city.count({ player_id: player.id }),
      system ? Promise.resolve(null) : this.loadRanks(player.id),
      Factory.getBattleRecordPort().get({ player_id: player.id }),
      system
        ? Promise.resolve({
          title_code: null,
          achievements: []
        })
        : Factory.getPlayerAchievementPort().listPublicAchievements({ player_id: player.id }),
      is_self
        ? Promise.resolve(false)
        : this.repository.player_block.isBlocked({
          blocker_id: viewer_id,
          blocked_id: player.id
        }),
      system ? Promise.resolve(null) : Factory.getGuildPort().profile({ player_id: player.id }),
      system ? Promise.resolve(null) : this.loadMapShare(player.id),
      this.repository.territory.countByPlayer(player.id),
    ])

    return {
      id: player.id,
      name: player.name,
      faction_code: player.faction_code,
      system_controlled: system,
      alliance,
      joined_at: system ? null : player.created_at,
      city_count,
      ranks,
      achievements: achievements.achievements,
      title_code: achievements.title_code,
      guild,
      map_share,
      territory_cells,
      battle_record: {
        attacks_won: record.attacks_won,
        attacks_lost: record.attacks_lost,
        attacks_drawn: record.attacks_drawn,
        defenses_held: record.defenses_held,
        defenses_lost: record.defenses_lost,
        units_destroyed: record.units_destroyed,
        units_lost: record.units_lost,
        biggest_battle: await this.loadBiggestBattle({
          player_id: player.id,
          record
        }),
      },
      viewer: {
        is_self,
        has_blocked,
      },
    }
  }

  private async loadMapShare(player_id: string): Promise<number | null> {
    if (!this.repository.map_knowledge) {
      return null
    }
    const [
      map,
      world,
    ] = await Promise.all([
      this.repository.map_knowledge.get(player_id),
      WorldCellCache.get(this.repository),
    ])
    return world.land_count > 0 ? Math.min(1000, Math.round(map.mapped_count * 1000 / world.land_count)) : 0
  }

  private async loadAlliance(player_id: string): Promise<PlayerProfile['alliance']> {
    const membership = await this.repository.alliance.findMembership(player_id)
    if (!membership) {
      return null
    }
    const alliance = await this.repository.alliance.findById(membership.alliance_id)
    return alliance
      ? {
        id: alliance.id,
        name: alliance.name,
        tag: alliance.tag
      }
      : null
  }

  /** Player entries of the latest snapshot, with the number of ranked players per category and the 24 h change. */
  private async loadRanks(player_id: string): Promise<PlayerProfile['ranks']> {
    const latest = await this.repository.ranking.findLatestSnapshot()
    if (!latest) {
      return null
    }
    const entries = await this.repository.ranking.listEntriesForEntities({
      snapshot_id: latest.id,
      kind: RankingKind.PLAYER,
      entity_ids: [ player_id ],
    })
    const [
      changeOf,
      counts,
    ] = await Promise.all([
      loadRankChanges({
        repository: this.repository,
        latest,
        kind: RankingKind.PLAYER,
        entries,
      }),
      Promise.all(entries.map(entry => this.repository.ranking.countEntries({
        snapshot_id: latest.id,
        category: entry.category,
        kind: RankingKind.PLAYER,
      }))),
    ])

    return {
      computed_at: latest.computed_at,
      positions: entries
        .map((entry, index) => ({
          category: entry.category,
          rank: entry.rank,
          ranked_count: counts[index],
          points: entry.points,
          rank_change_24h: changeOf(entry),
          page: rankingPageOf(entry.position),
        }))
        .sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category)),
    }
  }

  /** The record's biggest battle from the owner's side: role, outcome, opponent (current name and tag) and size. */
  private async loadBiggestBattle({
    player_id,
    record,
  }: {
    player_id: string
    record: BattleRecordCounts
  }): Promise<PlayerProfileBiggestBattle | null> {
    if (!record.biggest_battle_id) {
      return null
    }
    const battle = await this.repository.battle.getById(record.biggest_battle_id)
    const role: PlayerProfileBiggestBattle['role'] = battle.attacker_player_id === player_id
      ? 'attacker'
      : battle.defender_player_id === player_id ? 'defender' : 'reinforcement'
    const opponent_id = role === 'attacker' ? battle.defender_player_id : battle.attacker_player_id
    const [
      [ opponent ],
      tags,
    ] = await Promise.all([
      this.repository.player.listByIds([ opponent_id ]),
      this.repository.alliance.listTagsByPlayerIds([ opponent_id ]),
    ])
    if (!opponent) {
      return null
    }

    const attacker_wins = isAttackerWin({
      winner: battle.winner,
      attacker_stacks: battle.state_json.attacker_stacks,
    })
    const attacker_outcome: PlayerProfileBiggestBattle['outcome'] = attacker_wins
      ? 'victory'
      : battle.winner === BattleWinner.DEFENDER ? 'defeat' : 'draw'
    const defender_outcome: PlayerProfileBiggestBattle['outcome'] = attacker_outcome === 'victory'
      ? 'defeat'
      : attacker_outcome === 'defeat' ? 'victory' : 'draw'

    return {
      battle_id: battle.id,
      finished_at: battle.finished_at ?? battle.started_at,
      role,
      outcome: role === 'attacker' ? attacker_outcome : defender_outcome,
      target_kind: battle.target_kind,
      opponent: {
        id: opponent.id,
        name: opponent.name,
        faction_code: opponent.faction_code,
        alliance_tag: tags[0]?.tag ?? null,
      },
      units_destroyed: battleUnitsDestroyed({
        state_json: battle.state_json,
        destroyed_defender_stacks: attacker_wins ? battle.state_json.defender_stacks : [],
      }),
      points: RankingService.points(record.biggest_battle_value),
    }
  }
}

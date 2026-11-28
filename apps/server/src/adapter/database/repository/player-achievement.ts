import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestampRequired,
  toTimestampRequired
} from '#adapter/database/repository/shared/time'
import {
  AchievementHolderEntry,
  PlayerAchievementRepository,
  PlayerAchievementRow
} from '#app/port/repository/player-achievement'
import {
  AchievementCode,
  AchievementTier
} from '#core/objective/constant/achievement'
import { Kysely } from 'kysely'

export class PostgresPlayerAchievementRepository implements PlayerAchievementRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async insertMany({
    player_id,
    tiers,
    earned_at,
    backfilled,
  }: {
    player_id: string
    tiers: { code: AchievementCode, tier: AchievementTier }[]
    earned_at: number
    backfilled: boolean
  }): Promise<{ code: AchievementCode, tier: AchievementTier }[]> {
    if (tiers.length === 0) {
      return []
    }
    const rows = await this.db
      .insertInto('player_achievement')
      .values(tiers.map(({
        code, tier
      }) => ({
        player_id,
        code,
        tier,
        earned_at: toTimestampRequired(earned_at),
        backfilled,
      })))
      .onConflict(oc => oc.doNothing())
      .returning([
        'code',
        'tier',
      ])
      .execute()
    return rows.map(row => ({
      code: row.code as AchievementCode,
      tier: row.tier as AchievementTier,
    }))
  }

  async listByPlayer({ player_id }: { player_id: string }): Promise<PlayerAchievementRow[]> {
    const rows = await this.db
      .selectFrom('player_achievement')
      .selectAll()
      .where('player_id', '=', player_id)
      .orderBy('earned_at', 'desc')
      .execute()
    return rows.map(row => ({
      code: row.code as AchievementCode,
      tier: row.tier as AchievementTier,
      earned_at: fromTimestampRequired(row.earned_at),
      backfilled: row.backfilled,
    }))
  }

  async holdersPerTier(): Promise<AchievementHolderEntry[]> {
    const rows = await this.db
      .selectFrom('player_achievement')
      .select(({ fn }) => [
        'code',
        'tier',
        fn.countAll<string>().as('players'),
      ])
      .groupBy([
        'code',
        'tier',
      ])
      .orderBy('code')
      .execute()
    return rows.map(row => ({
      code: row.code as AchievementCode,
      tier: row.tier as AchievementTier,
      players: Number(row.players),
    }))
  }
}

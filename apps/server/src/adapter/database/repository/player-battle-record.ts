import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import { PlayerBattleRecordRepository } from '#app/port/repository/player-battle-record'
import {
  BattleRecordCounts,
  BattleRecordDelta
} from '#core/player/battle-record'
import {
  Kysely,
  sql
} from 'kysely'

export class PostgresPlayerBattleRecordRepository implements PlayerBattleRecordRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async applyDeltas(deltas: BattleRecordDelta[]): Promise<void> {
    for (const delta of deltas) {
      await this.db
        .insertInto('player_battle_record')
        .values({
          player_id: delta.player_id,
          attacks_won: delta.attacks_won,
          attacks_lost: delta.attacks_lost,
          attacks_drawn: delta.attacks_drawn,
          defenses_held: delta.defenses_held,
          defenses_lost: delta.defenses_lost,
          cities_captured: delta.cities_captured,
          units_destroyed: delta.units_destroyed,
          units_lost: delta.units_lost,
          loot_taken: delta.loot_taken,
          biggest_battle_value: delta.biggest_battle_id ? delta.biggest_battle_value : 0,
          biggest_battle_id: delta.biggest_battle_id,
        })
        .onConflict(oc => oc.column('player_id').doUpdateSet({
          attacks_won: sql<number>`player_battle_record.attacks_won + excluded.attacks_won`,
          attacks_lost: sql<number>`player_battle_record.attacks_lost + excluded.attacks_lost`,
          attacks_drawn: sql<number>`player_battle_record.attacks_drawn + excluded.attacks_drawn`,
          defenses_held: sql<number>`player_battle_record.defenses_held + excluded.defenses_held`,
          defenses_lost: sql<number>`player_battle_record.defenses_lost + excluded.defenses_lost`,
          cities_captured: sql<number>`player_battle_record.cities_captured + excluded.cities_captured`,
          units_destroyed: sql<string>`player_battle_record.units_destroyed + excluded.units_destroyed`,
          units_lost: sql<string>`player_battle_record.units_lost + excluded.units_lost`,
          loot_taken: sql<string>`player_battle_record.loot_taken + excluded.loot_taken`,
          biggest_battle_id: sql<string | null>`CASE WHEN excluded.biggest_battle_value > player_battle_record.biggest_battle_value THEN excluded.biggest_battle_id ELSE player_battle_record.biggest_battle_id END`,
          biggest_battle_value: sql<string>`GREATEST(player_battle_record.biggest_battle_value, excluded.biggest_battle_value)`,
          updated_at: sql<Date>`now()`,
        }))
        .execute()
    }
  }

  async findByPlayerId({ player_id }: { player_id: string }): Promise<BattleRecordCounts | null> {
    const row = await this.db
      .selectFrom('player_battle_record')
      .selectAll()
      .where('player_id', '=', player_id)
      .executeTakeFirst()
    if (!row) {
      return null
    }
    return {
      attacks_won: row.attacks_won,
      attacks_lost: row.attacks_lost,
      attacks_drawn: row.attacks_drawn,
      defenses_held: row.defenses_held,
      defenses_lost: row.defenses_lost,
      cities_captured: row.cities_captured,
      units_destroyed: Number(row.units_destroyed),
      units_lost: Number(row.units_lost),
      loot_taken: Number(row.loot_taken),
      biggest_battle_id: row.biggest_battle_id,
      biggest_battle_value: Number(row.biggest_battle_value),
    }
  }
}

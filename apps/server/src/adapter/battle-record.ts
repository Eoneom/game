import { Factory } from '#adapter/factory'
import { BattleRecordPort } from '#app/port/battle-record'
import { BATTLE_RECORD_BACKFILL_KEY } from '#app/port/repository/data-backfill'
import {
  BattleRecordCounts,
  EMPTY_BATTLE_RECORD
} from '#core/player/battle-record'

/** `BattleRecordPort` on the `player_battle_record` and `data_backfill` repositories. */
export class RepositoryBattleRecordPort implements BattleRecordPort {
  async get({ player_id }: { player_id: string }): Promise<BattleRecordCounts> {
    const record = await Factory.getRepository().player_battle_record.findByPlayerId({ player_id })
    return record ?? { ...EMPTY_BATTLE_RECORD }
  }

  async backfillDone(): Promise<boolean> {
    const row = await Factory.getRepository().data_backfill.get({ key: BATTLE_RECORD_BACKFILL_KEY })
    return row === null || row.done_at !== null
  }
}

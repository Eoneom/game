import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { BATTLE_RECORD_BACKFILL_KEY } from '#app/port/repository/data-backfill'
import { BattleEntity } from '#core/combat/entity/battle'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import {
  BattleRecordDelta,
  battleRecordDeltas,
  isAttackerWin,
  mergeBattleRecordDeltas
} from '#core/player/battle-record'
import { Resource } from '#shared/resource'
import { now } from '#shared/time'

export const BATTLE_RECORD_BACKFILL_PAGE_SIZE = 500

const NO_LOOT: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

/**
 * Deltas of a battle finished before the migration (slice 054). `attacker_wins` is recomputed with the live test;
 * every city win captured before world events; `loot` comes from the attacker report when it still exists.
 */
function backfillDeltas(battle: BattleEntity, loot: Resource | undefined): BattleRecordDelta[] {
  const state_json = {
    ...battle.state_json,
    attacker_stacks: battle.state_json.attacker_stacks ?? [],
    defender_stacks: battle.state_json.defender_stacks ?? [],
    cumulative_attacker_losses: battle.state_json.cumulative_attacker_losses ?? [],
    cumulative_defender_losses: battle.state_json.cumulative_defender_losses ?? [],
  }
  const attacker_wins = isAttackerWin({
    winner: battle.winner,
    attacker_stacks: state_json.attacker_stacks,
  })
  return battleRecordDeltas({
    battle: {
      id: battle.id,
      attacker_player_id: battle.attacker_player_id,
      defender_player_id: battle.defender_player_id,
      winner: battle.winner,
      state_json,
    },
    attacker_wins,
    captured: attacker_wins && battle.target_kind === BattleTargetKind.CITY,
    destroyed_defender_stacks: attacker_wins ? state_json.defender_stacks : [],
    loot: loot ?? NO_LOOT,
  })
}

/**
 * One page of the battle record backfill, in one transaction: the next battles finished before the cutoff (by
 * `finished_at`, then id), their deltas folded per player, and the cursor moved to the page's last battle. Sets
 * `done_at` after the last page. Returns `true` when the backfill is over.
 */
export async function backfillBattleRecordPage(): Promise<boolean> {
  return runCommand('player:battle-record:backfill', async () => {
    const repository = Factory.getRepository()
    const state = await repository.data_backfill.getForUpdate({ key: BATTLE_RECORD_BACKFILL_KEY })
    if (!state || state.done_at !== null) {
      return true
    }

    const battles = await repository.battle.listFinishedBefore({
      before: state.cutoff_at,
      after_battle_id: state.cursor,
      limit: BATTLE_RECORD_BACKFILL_PAGE_SIZE,
    })
    if (battles.length > 0) {
      const loot_rows = await repository.report.listAttackerLootByBattleIds(battles.map(battle => battle.id))
      const loot_by_battle = new Map(loot_rows.map(row => [
        row.battle_id,
        row.loot
      ]))
      const deltas = mergeBattleRecordDeltas(battles.flatMap(battle => backfillDeltas(battle, loot_by_battle.get(battle.id))))
      await repository.player_battle_record.applyDeltas(deltas)
      await repository.data_backfill.saveCursor({
        key: BATTLE_RECORD_BACKFILL_KEY,
        cursor: battles[battles.length - 1].id,
      })
    }

    if (battles.length < BATTLE_RECORD_BACKFILL_PAGE_SIZE) {
      await repository.data_backfill.finish({
        key: BATTLE_RECORD_BACKFILL_KEY,
        done_at: now(),
      })
      return true
    }
    return false
  })
}

/**
 * Job `player.battle-record.backfill` (slice 054): the only battle backfill. Pages until done; a restart resumes
 * from the saved cursor. Battles finished after the cutoff only go through the live path.
 */
export async function backfillBattleRecords(): Promise<void> {
  const logger = Factory.getLogger('app:command:player:battle-record:backfill')
  let pages = 0
  let done = false
  while (!done) {
    done = await backfillBattleRecordPage()
    pages++
  }
  logger.info('battle record backfill done', { pages })
}

/** Boot: schedules the backfill job while `data_backfill.done_at` is null, like the ranking job. */
export async function ensureBattleRecordBackfill({ execute_at }: { execute_at: number }): Promise<void> {
  if (await Factory.getBattleRecordPort().backfillDone()) {
    return
  }
  await Factory.getJobQueue().ensureBattleRecordBackfillScheduled({ execute_at })
}

import { Factory } from '#adapter/factory'
import { evaluateLockedPlayer } from '#app/command/objective/evaluate'
import { runCommand } from '#command/run'
import {
  backfillCounters,
  OBJECTIVE_BACKFILL_BATCH_SIZE,
  OBJECTIVE_BACKFILL_VERSION
} from '#core/objective/backfill'
import { META_BACKFILL_VERSION_COUNTER } from '#core/objective/counter'

/** Raises the player's non-battle counters to what the existing data shows (never lowers them). */
export async function rebuildPlayerCounters({ player_id }: { player_id: string }): Promise<void> {
  const repository = Factory.getRepository()
  const sources = await repository.player_counter.readBackfillSources({ player_id })
  await repository.player_counter.raiseTo({
    player_id,
    values: backfillCounters(sources),
  })
}

/**
 * Backfill of one existing player (slice 052), in one transaction: counters rebuilt, then an evaluation in backfill
 * mode (achievements stored as `backfilled`, veterans' Guide closed without reward, no toast), then the version mark.
 */
async function backfillPlayerObjectives({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<void> {
  await runCommand('objective:backfill', async () => {
    const repository = Factory.getRepository()
    await repository.player_counter.lockEvaluation({ player_id })
    await rebuildPlayerCounters({ player_id })
    await evaluateLockedPlayer({
      player_id,
      at,
      backfill: true,
    })
    await repository.player_counter.raiseTo({
      player_id,
      values: { [META_BACKFILL_VERSION_COUNTER]: OBJECTIVE_BACKFILL_VERSION },
    })
  })
}

/**
 * Boot step (slice 052), after the migrations: backfills every human player below `OBJECTIVE_BACKFILL_VERSION`, in
 * batches of 100. It waits for slice 054's battle record backfill, so achievements and Guide steps reached through
 * battles are marked as backfilled too: until then it logs and tries again at the next boot. A second boot is a no-op.
 */
export async function ensureObjectiveBackfill({ at }: { at: number }): Promise<{ players: number, waiting: boolean }> {
  const logger = Factory.getLogger('app:command:objective:backfill')
  if (!await Factory.getBattleRecordPort().backfillDone()) {
    logger.warn('objective backfill waits for the battle record backfill, retried at next boot')
    return {
      players: 0,
      waiting: true,
    }
  }

  const repository = Factory.getRepository()
  let after_id: string | null = null
  let players = 0
  for (;;) {
    const ids: string[] = await repository.player_counter.listPlayersToBackfill({
      version: OBJECTIVE_BACKFILL_VERSION,
      after_id,
      limit: OBJECTIVE_BACKFILL_BATCH_SIZE,
    })
    if (ids.length === 0) {
      break
    }
    for (const player_id of ids) {
      await backfillPlayerObjectives({
        player_id,
        at,
      })
      players++
    }
    after_id = ids[ids.length - 1]
  }
  if (players > 0) {
    logger.info('objective backfill done', { players })
  }
  return {
    players,
    waiting: false,
  }
}

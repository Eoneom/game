import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { loadDockState } from '#app/query/onboarding/state'
import { OBJECTIVE_BACKFILL_VERSION } from '#core/objective/backfill'
import {
  CONDITIONAL_DOCK_ENTRIES,
  DOCK_BACKFILL_BATCH_SIZE,
  DOCK_BACKFILL_VERSION,
  META_DOCK_BACKFILL_VERSION_COUNTER
} from '#core/onboarding/constant'
import { revealedDockEntries } from '#core/onboarding/service'

/**
 * Backfill of one existing player (slice 066 §8), in one transaction: every conditional entry their progress already
 * satisfies is stored as revealed and seen (no « Nouveau » on an alpha dock), then the version mark.
 */
async function backfillPlayerDock({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<void> {
  await runCommand('onboarding:backfill', async () => {
    const repository = Factory.getRepository()
    const player = await repository.onboarding.getPlayer(player_id)
    const state = await loadDockState({
      player_id,
      entries: CONDITIONAL_DOCK_ENTRIES,
      created_at: player.created_at,
      at,
    })
    await repository.onboarding.insertDockEntries({
      player_id,
      entries: revealedDockEntries(state),
      revealed_at: at,
      seen_at: at,
    })
    await repository.player_counter.raiseTo({
      player_id,
      values: { [META_DOCK_BACKFILL_VERSION_COUNTER]: DOCK_BACKFILL_VERSION },
    })
  })
}

/**
 * Boot step (slice 066), after slice 052's `ensureObjectiveBackfill`: the reveal reads the Guide position, so a player
 * is backfilled only once their objective backfill is done (the others wait for a later boot, like the objective
 * backfill waits for the battle record). Human players below `DOCK_BACKFILL_VERSION`, in batches of 100. A second boot
 * is a no-op; new players carry the version from `bootstrapPlayer`.
 */
export async function ensureDockBackfill({ at }: { at: number }): Promise<{ players: number }> {
  const logger = Factory.getLogger('app:command:onboarding:backfill')
  const repository = Factory.getRepository()
  let after_id: string | null = null
  let players = 0
  for (;;) {
    const ids: string[] = await repository.onboarding.listPlayersToBackfill({
      version: DOCK_BACKFILL_VERSION,
      objective_version: OBJECTIVE_BACKFILL_VERSION,
      after_id,
      limit: DOCK_BACKFILL_BATCH_SIZE,
    })
    if (ids.length === 0) {
      break
    }
    for (const player_id of ids) {
      await backfillPlayerDock({
        player_id,
        at,
      })
      players++
    }
    after_id = ids[ids.length - 1]
  }
  if (players > 0) {
    logger.info('dock backfill done', { players })
  }
  return { players }
}

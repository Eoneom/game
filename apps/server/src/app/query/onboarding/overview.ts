import type { OnboardingDataResponse } from '@eoneom/api-client/src/endpoints/onboarding/shared'
import { Factory } from '#adapter/factory'
import type {
  DockEntryRow,
  OnboardingPlayer
} from '#app/port/repository/onboarding'
import { loadDockState } from '#app/query/onboarding/state'
import {
  ALWAYS_DOCK_ENTRIES,
  CONDITIONAL_DOCK_ENTRIES,
  DOCK_BACKFILL_VERSION,
  DOCK_ENTRY_CODES,
  META_DOCK_BACKFILL_VERSION_COUNTER
} from '#core/onboarding/constant'
import { revealedDockEntries } from '#core/onboarding/service'

/** The answer of `GET /player/onboarding` from the player row and the stored reveals, in dock order. */
function toOnboardingResponse(player: OnboardingPlayer, rows: DockEntryRow[]): OnboardingDataResponse {
  const stored = new Map(rows.map(row => [
    row.entry,
    row,
  ]))
  return {
    player: {
      id: player.id,
      name: player.name,
    },
    tutorial: {
      state: player.tutorial_state,
      closed_at: player.tutorial_closed_at,
      closed_step: player.tutorial_closed_step,
    },
    dock: DOCK_ENTRY_CODES.flatMap(entry => {
      if (ALWAYS_DOCK_ENTRIES.includes(entry)) {
        return [
          {
            entry,
            revealed_at: player.created_at,
            seen: true,
          } 
        ]
      }
      const row = stored.get(entry)
      return row ? [
        {
          entry,
          revealed_at: row.revealed_at,
          seen: row.seen_at !== null,
        } 
      ] : []
    }),
  }
}

/**
 * An alpha player the boot backfill has not reached yet (it waits for their objective backfill): what they already
 * unlocked is stored as seen, like the backfill would, so their dock never fills with « Nouveau ».
 */
async function awaitsDockBackfill(player: OnboardingPlayer): Promise<boolean> {
  if (player.tutorial_state !== 'preexisting') {
    return false
  }
  const counters = await Factory.getRepository().player_counter.listByPlayer({ player_id: player.id })
  return (counters[META_DOCK_BACKFILL_VERSION_COUNTER] ?? 0) < DOCK_BACKFILL_VERSION
}

/**
 * `GET /player/onboarding` (slice 066 §7): evaluates the conditions of the entries not revealed yet, stores the new
 * reveals (`seen_at` null: « Nouveau ») and answers. Once every entry is revealed, only the player row and the dock
 * rows are read. System players are never evaluated.
 */
export async function getOnboardingOverview({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<OnboardingDataResponse> {
  const repository = Factory.getRepository()
  const [
    player,
    rows,
  ] = await Promise.all([
    repository.onboarding.getPlayer(player_id),
    repository.onboarding.listDockEntries({ player_id }),
  ])
  if (player.system_controlled) {
    return toOnboardingResponse(player, rows)
  }

  const revealed = new Set(rows.map(row => row.entry))
  const pending = CONDITIONAL_DOCK_ENTRIES.filter(entry => !revealed.has(entry))
  if (pending.length === 0) {
    return toOnboardingResponse(player, rows)
  }
  const state = await loadDockState({
    player_id,
    entries: pending,
    created_at: player.created_at,
    at,
  })
  const reveals = revealedDockEntries(state, pending)
  if (reveals.length === 0) {
    return toOnboardingResponse(player, rows)
  }
  await repository.onboarding.insertDockEntries({
    player_id,
    entries: reveals,
    revealed_at: at,
    seen_at: await awaitsDockBackfill(player) ? at : null,
  })
  // A concurrent call may have stored some of them first: the stored rows are the answer.
  return toOnboardingResponse(player, await repository.onboarding.listDockEntries({ player_id }))
}

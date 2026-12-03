import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import {
  ALWAYS_DOCK_ENTRIES, type DockEntryCode,
} from '#core/onboarding/constant'
import { OnboardingService } from '#core/onboarding/service'

/**
 * `POST /player/onboarding/seen` (slice 066 §3): the entry's screen was opened. Sets `seen_at` once and returns the
 * stored time; an entry not revealed answers `null` and stores nothing (its screen can be opened by URL); an
 * always-entry answers the player creation time.
 */
export async function markDockEntrySeen({
  player_id,
  entry,
  at,
}: {
  player_id: string
  entry: unknown
  at: number
}): Promise<{ entry: DockEntryCode, seen_at: number | null }> {
  const code = OnboardingService.assertEntry(entry)
  return runCommand('onboarding:seen', async () => {
    const repository = Factory.getRepository()
    if (ALWAYS_DOCK_ENTRIES.includes(code)) {
      const player = await repository.onboarding.getPlayer(player_id)
      return {
        entry: code,
        seen_at: player.created_at,
      }
    }
    await repository.onboarding.markDockEntrySeen({
      player_id,
      entry: code,
      at,
    })
    const row = (await repository.onboarding.listDockEntries({ player_id })).find(candidate => candidate.entry === code)
    return {
      entry: code,
      seen_at: row?.seen_at ?? null,
    }
  })
}

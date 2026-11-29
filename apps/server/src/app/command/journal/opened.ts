import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'

/**
 * `POST /journal/opened` (slice 059): the opening page « Le carnet » was shown. Idempotent: the first time is kept
 * and returned.
 */
export async function markJournalOpened({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<{ opened_at: number }> {
  return runCommand('journal:opened', async () => {
    const repository = Factory.getRepository()
    await repository.player.markJournalOpened({
      player_id,
      at,
    })
    return { opened_at: await repository.player.getJournalOpenedAt(player_id) ?? at }
  })
}

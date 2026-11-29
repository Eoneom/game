import { Factory } from '#adapter/factory'
import { isChainId } from '#core/journal/constant/arc'
import { JournalService } from '#core/journal/service'
import type { JournalFragmentRecord } from '#core/journal/type'

/**
 * Slice 059 §1 inputs of `JournalService.hasRelicClue` from what the player owns: a fragment hinting at a relic, any
 * chain fragment, or a relic copy (held, in transit or reserved).
 */
export function relicClueOf({
  owned,
  relic_copies,
}: { owned: Pick<JournalFragmentRecord, 'fragment_id' | 'arc'>[], relic_copies: number }): boolean {
  const content = Factory.getExplorationContent()
  return JournalService.hasRelicClue({
    owns_relic_hint: owned.some(fragment => Boolean(content.fragments.get(fragment.fragment_id)?.relic_hint)),
    owns_chain_fragment: owned.some(fragment => isChainId(fragment.arc)),
    relic_copies,
  })
}

/**
 * Whether the player has discovered something about relics: the signal that reveals the « Reliques » tab of the
 * Journal (slice 059) and the Reliquaire (slice 050 « Discovery »). Unlike the tab, it does not need a visible Journal.
 */
export async function hasRelicClue({ player_id }: { player_id: string }): Promise<boolean> {
  const repository = Factory.getRepository()
  const [
    owned,
    copies,
  ] = await Promise.all([
    repository.journal.listFragments({ player_id }),
    repository.relic.listByPlayer({ player_id }),
  ])
  return relicClueOf({
    owned,
    relic_copies: copies.length,
  })
}

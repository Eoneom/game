import { Factory } from '#adapter/factory'
import type { StoryContext } from '#core/expedition/type'
import type { FactionCode } from '#core/faction/constant/code'
import type {
  ArcId,
  ChainId,
} from '#core/journal/constant/arc'

/** The player's Journal state, read before drawing an event or resolving an outcome (slice 049). */
export async function loadStoryContext({
  player_id,
  faction_code,
}: {
  player_id: string
  faction_code: FactionCode
}): Promise<StoryContext> {
  const repository = Factory.getRepository()
  const [
    fragments,
    chains,
  ] = await Promise.all([
    repository.journal.listFragments({ player_id }),
    repository.journal.listChainProgress({ player_id }),
  ])
  const fragment_counts: Partial<Record<ArcId, number>> = {}
  for (const fragment of fragments) {
    const arc = fragment.arc as ArcId
    fragment_counts[arc] = (fragment_counts[arc] ?? 0) + 1
  }
  const chain_steps: Partial<Record<ChainId, number>> = {}
  const completed_chains = new Set<ChainId>()
  for (const chain of chains) {
    chain_steps[chain.chain_id] = chain.step
    if (chain.status === 'completed') {
      completed_chains.add(chain.chain_id)
    }
  }
  return {
    faction_code,
    owned_fragment_ids: new Set(fragments.map(fragment => fragment.fragment_id)),
    fragment_counts,
    chain_steps,
    completed_chains,
  }
}

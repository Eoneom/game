import type {
  ArcId,
  ChainId,
} from '#core/journal/constant/arc'
import type { StoryContext } from '#core/expedition/type'

/** Act II gate (slice 051 « Reveal schedule »): the `last_years` arc opens with 4 `before` fragments or 2 chain steps. */
const LAST_YEARS_UNLOCK_BEFORE_COUNT = 4
const LAST_YEARS_UNLOCK_CHAIN_STEP = 2

type ArcState = Pick<StoryContext, 'fragment_counts' | 'chain_steps'>

export class JournalService {
  /** Fragments of a locked arc are never drawn (the arc is not shown at all before its first fragment, slice 059). */
  static isArcUnlocked(arc: ArcId, state: ArcState): boolean {
    if (arc !== 'last_years') {
      return true
    }
    const before = state.fragment_counts.before ?? 0
    const best_step = Math.max(0, ...Object.values(state.chain_steps).map(step => step ?? 0))
    return before >= LAST_YEARS_UNLOCK_BEFORE_COUNT || best_step >= LAST_YEARS_UNLOCK_CHAIN_STEP
  }

  /** Slice 059 §1: the Journal exists once the player owns a fragment or a « Chroniques du monde » entry is unlocked. */
  static isVisible({
    owned_fragments,
    unlocked_world_entries,
  }: { owned_fragments: number, unlocked_world_entries: number }): boolean {
    return owned_fragments > 0 || unlocked_world_entries > 0
  }

  /** Slice 059 §1: the « Reliques » tab needs a clue — a fragment hinting at a relic, any chain fragment, or a relic copy. */
  static hasRelicClue({
    owns_relic_hint,
    owns_chain_fragment,
    relic_copies,
  }: { owns_relic_hint: boolean, owns_chain_fragment: boolean, relic_copies: number }): boolean {
    return owns_relic_hint || owns_chain_fragment || relic_copies > 0
  }

  /** Slice 059 §1: complete only when every fragment of the arc is owned (an empty arc is never complete). */
  static isArcComplete({
    owned_ids,
    arc_ids,
  }: { owned_ids: ReadonlySet<string>, arc_ids: readonly string[] }): boolean {
    return arc_ids.length > 0 && arc_ids.every(fragment_id => owned_ids.has(fragment_id))
  }

  /** The highest step the player owns in a chain, 0 when not started. */
  static chainStep(chain: ChainId, state: Pick<StoryContext, 'chain_steps'>): number {
    return state.chain_steps[chain] ?? 0
  }
}

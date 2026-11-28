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
  /** Locked arcs show « ??? » and their fragments are never drawn. Chain arcs open with their first fragment. */
  static isArcUnlocked(arc: ArcId, state: ArcState): boolean {
    if (arc !== 'last_years') {
      return true
    }
    const before = state.fragment_counts.before ?? 0
    const best_step = Math.max(0, ...Object.values(state.chain_steps).map(step => step ?? 0))
    return before >= LAST_YEARS_UNLOCK_BEFORE_COUNT || best_step >= LAST_YEARS_UNLOCK_CHAIN_STEP
  }

  /** The highest step the player owns in a chain, 0 when not started. */
  static chainStep(chain: ChainId, state: Pick<StoryContext, 'chain_steps'>): number {
    return state.chain_steps[chain] ?? 0
  }
}

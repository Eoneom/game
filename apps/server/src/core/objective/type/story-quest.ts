import type { ObjectiveCondition } from '#core/objective/condition'
import type { ObjectiveReward } from '#core/objective/type'

/** Something a claimed story quest grants through `StoryGrantPort` (slice 049): opaque to slice 052. */
export type StoryGrant = { kind: 'fragment' | 'site_reveal', code: string }

/** One step of an authored story chain (slice 052 contract, content authored in slice 051). */
export interface StoryQuestDefinition {
  /** Unique, e.g. `chain_mother_compass_02`. */
  code: string
  /** Groups steps, e.g. `chain_mother_compass` or `lore_before`. */
  chain_code: string
  /** 1-based position in the chain. */
  order: number
  /**
   * Usually `{ kind: 'state', metric: 'story:has_fragment:<fragment_id>', target: 1 }`, or
   * `story:site_visited:<site_code>` / `story:holds_relic:<relic_code>` / `story:fragment_count:<arc>` (target = count).
   */
  condition: ObjectiveCondition
  reward: {
    resources?: ObjectiveReward
    /** Granted on claim by slice 049 (e.g. the next fragment). */
    grants?: StoryGrant[]
  }
  /** Last step of its chain: once claimed the chain shows as finished. Claiming it counts nothing. */
  is_final: boolean
}

/** French title and text of a story quest, from slice 051's server content. */
export type StoryQuestText = { title: string, text: string }

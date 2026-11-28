import type { Condition } from '#content/exploration/schema'
import type {
  StoryContext,
  TroopProfile,
} from '#core/expedition/type'

export interface ConditionContext {
  story: StoryContext
  /** Missing while no expedition is involved: troop conditions then fail. */
  profile?: TroopProfile
}

/** One content condition against the player's story state and the expedition's troops (slice 049). */
const evaluateCondition = (condition: Condition, {
  story, profile 
}: ConditionContext): boolean => {
  switch (condition.kind) {
  case 'faction':
    return condition.in.includes(story.faction_code)
  case 'fragment_owned':
    return story.owned_fragment_ids.has(condition.id)
  case 'fragment_count':
    return (story.fragment_counts[condition.arc] ?? 0) >= condition.min
  case 'chain_step':
    return (story.chain_steps[condition.chain] ?? 0) >= condition.min
  case 'troops_role':
    return (profile?.roles[condition.role] ?? 0) >= condition.min
  case 'combat_attack':
    return (profile?.combat_attack ?? 0) >= condition.min
  }
}

/** Every condition holds (an empty list always holds). */
export const conditionsHold = (conditions: Condition[] | undefined, context: ConditionContext): boolean => (conditions ?? []).every(condition => evaluateCondition(condition, context))

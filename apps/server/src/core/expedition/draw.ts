import type {
  ChoiceDefinition,
  SiteEventDefinition,
} from '#content/exploration/schema'
import {
  conditionsHold,
  type ConditionContext,
} from '#core/expedition/condition'
import type { Stance } from '#core/expedition/constant/stance'
import {
  pickWeighted,
  type SeededRandom,
} from '#core/expedition/random'

/**
 * Draws the event of a public site (slice 049 « Drawing the event »): candidates whose conditions hold, minus the
 * player's last resolved events at this site type unless that leaves nothing, then a weighted pick.
 */
export const drawSiteEvent = ({
  candidates,
  context,
  recent_event_ids,
  random,
}: {
  candidates: SiteEventDefinition[]
  context: ConditionContext
  recent_event_ids: string[]
  random: SeededRandom
}): SiteEventDefinition | null => {
  const eligible = candidates.filter(event => conditionsHold(event.conditions, context))
  const fresh = eligible.filter(event => !recent_event_ids.includes(event.id))
  const pool = fresh.length > 0 ? fresh : eligible
  return pickWeighted(pool, event => event.weight, random)
}

export const isChoiceAvailable = (choice: ChoiceDefinition, context: ConditionContext): boolean => conditionsHold(choice.requires, context)

/**
 * The choice applied at the timeout: the one of the expedition's stance, else `careful`, then `leave`, then the first
 * available choice; unavailable choices are skipped.
 */
export const defaultChoiceFor = ({
  event,
  stance,
  context,
}: {
  event: SiteEventDefinition
  stance: Stance
  context: ConditionContext
}): ChoiceDefinition => {
  const available = event.choices.filter(choice => isChoiceAvailable(choice, context))
  const order: Stance[] = [
    stance,
    'careful',
    'leave',
  ]
  for (const wanted of order) {
    const match = available.find(choice => choice.stance === wanted)
    if (match) {
      return match
    }
  }
  return available[0] ?? event.choices[0]
}

import { ObjectiveCondition } from '#core/objective/condition'
import { GUIDE_STEPS } from '#core/objective/constant/guide'
import { findTask } from '#core/objective/constant/task'
import { PlayerObjective } from '#core/objective/type'
import { StoryQuestDefinition } from '#core/objective/type/story-quest'

/** Target stored on a row: the condition's target, the number of sub-conditions for `all`, 1 for `any`. */
export function conditionTarget(condition: ObjectiveCondition): number {
  switch (condition.kind) {
  case 'counter':
  case 'counter_delta':
  case 'state':
    return condition.target
  case 'all':
    return condition.conditions.length
  case 'any':
    return 1
  }
}

/** The condition of a row; `null` for world event rewards (completed when created) and unknown codes. */
export function objectiveCondition(
  objective: Pick<PlayerObjective, 'kind' | 'code' | 'target'>,
  story_quests: StoryQuestDefinition[]
): ObjectiveCondition | null {
  switch (objective.kind) {
  case 'guide':
    return GUIDE_STEPS.find(step => step.code === objective.code)?.condition ?? null
  case 'daily':
  case 'weekly': {
    const task = findTask(objective.code)
    return task ? {
      kind: 'counter_delta',
      counter: task.counter,
      target: objective.target,
    } : null
  }
  case 'story':
    return story_quests.find(quest => quest.code === objective.code)?.condition ?? null
  case 'reward':
    return null
  }
}

/** Objectives that are claimed one by one (never by « Tout récupérer »). */
export const isClaimAllKind = (kind: PlayerObjective['kind']): boolean => kind === 'daily' || kind === 'weekly' || kind === 'reward'

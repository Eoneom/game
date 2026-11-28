import { isConditionValid } from '#core/objective/condition'
import { ObjectiveError } from '#core/objective/error'
import { StoryQuestDefinition } from '#core/objective/type/story-quest'

/**
 * Boot validation of the authored story quests (slice 052): unique codes, contiguous `order` from 1 per chain, one
 * final step closing each chain, known counters and metrics. Returns the problems found (empty = valid).
 */
export function storyQuestProblems(quests: StoryQuestDefinition[]): string[] {
  const problems: string[] = []
  const codes = new Set<string>()
  const chains = new Map<string, StoryQuestDefinition[]>()

  for (const quest of quests) {
    if (codes.has(quest.code)) {
      problems.push(`duplicate code ${quest.code}`)
    }
    codes.add(quest.code)
    if (!isConditionValid(quest.condition)) {
      problems.push(`unknown counter or metric in ${quest.code}`)
    }
    chains.set(quest.chain_code, [
      ...(chains.get(quest.chain_code) ?? []),
      quest,
    ])
  }

  for (const [
    chain_code,
    steps 
  ] of chains) {
    const orders = steps.map(step => step.order).sort((a, b) => a - b)
    if (orders.some((order, index) => order !== index + 1)) {
      problems.push(`chain ${chain_code} order is not contiguous from 1`)
    }
    const finals = steps.filter(step => step.is_final)
    if (finals.length > 1 || (finals.length === 1 && finals[0].order !== orders[orders.length - 1])) {
      problems.push(`chain ${chain_code} final step is not its last step`)
    }
  }

  return problems
}

/** Throws `objective:invalid-story-quests` when the definitions are inconsistent (fail fast at boot). */
export function assertStoryQuestsValid(quests: StoryQuestDefinition[]): void {
  const problems = storyQuestProblems(quests)
  if (problems.length > 0) {
    throw new Error(`${ObjectiveError.INVALID_STORY_QUESTS}: ${problems.join('; ')}`)
  }
}

/** Step `order` of a chain, `undefined` when the chain has no such step. */
export const findStoryQuestStep = (quests: StoryQuestDefinition[], chain_code: string, order: number): StoryQuestDefinition | undefined => quests.find(quest => quest.chain_code === chain_code && quest.order === order)

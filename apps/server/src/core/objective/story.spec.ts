import { STORY_QUESTS } from '#content/quests/story'
import {
  assertStoryQuestsValid,
  storyQuestProblems
} from '#core/objective/story'
import { StoryQuestDefinition } from '#core/objective/type/story-quest'

const step = (code: string, order: number, is_final = false): StoryQuestDefinition => ({
  code,
  chain_code: 'chain_mother_compass',
  order,
  condition: {
    kind: 'state',
    metric: `story:has_fragment:${code}`,
    target: 1,
  },
  reward: {},
  is_final,
})

describe('story quest validation (slice 052)', () => {
  it('accepts the empty list this slice ships', () => {
    expect(() => assertStoryQuestsValid(STORY_QUESTS)).not.toThrow()
    expect(storyQuestProblems([
      step('a', 1),
      step('b', 2, true),
    ])).toEqual([])
  })

  it('fails on duplicate codes, gaps, misplaced final steps and unknown metrics', () => {
    expect(storyQuestProblems([
      step('a', 1),
      step('a', 2),
    ])).toEqual([ 'duplicate code a' ])
    expect(storyQuestProblems([
      step('a', 1),
      step('c', 3),
    ])).toEqual([ 'chain chain_mother_compass order is not contiguous from 1' ])
    expect(storyQuestProblems([
      step('a', 1, true),
      step('b', 2),
    ])).toEqual([ 'chain chain_mother_compass final step is not its last step' ])
    expect(() => assertStoryQuestsValid([
      {
        ...step('a', 1),
        condition: {
          kind: 'state',
          metric: 'relic_power' as 'in_alliance',
          target: 1,
        },
      },
    ])).toThrow('objective:invalid-story-quests')
  })
})

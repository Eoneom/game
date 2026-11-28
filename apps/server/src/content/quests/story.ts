import { StoryQuestDefinition } from '#core/objective/type/story-quest'

/**
 * Story quests (slice 052 contract): one entry per step of an authored chain. Slice 051 fills this list; slice 052
 * validates it at boot and tracks, completes and rewards the steps slice 049 starts.
 */
export const STORY_QUESTS: StoryQuestDefinition[] = []

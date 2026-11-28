export enum ObjectiveError {
  NOT_FOUND = 'objective:not-found',
  NOT_CLAIMABLE = 'objective:not-claimable',
  NOT_SKIPPABLE = 'objective:not-skippable',
  NOT_REROLLABLE = 'objective:not-rerollable',
  REROLL_USED = 'objective:reroll-used',
  TITLE_LOCKED = 'objective:title-locked',
  STORY_OUT_OF_ORDER = 'objective:story-out-of-order',
  /** Boot validation of `STORY_QUESTS` failed. */
  INVALID_STORY_QUESTS = 'objective:invalid-story-quests',
}

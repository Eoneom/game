import { StoryGrant } from '#core/objective/type/story-quest'

/**
 * Grants of a claimed story quest (slice 052), in the claim transaction. Implemented by slice 049 (next fragment,
 * site reveal); a logged no-op before.
 */
export interface StoryGrantPort {
  grant(args: { player_id: string, grants: StoryGrant[] }): Promise<void>
}

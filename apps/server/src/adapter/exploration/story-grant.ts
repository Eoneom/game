import { Factory } from '#adapter/factory'
import { grantStoryRewards } from '#app/command/journal/story-grant'
import { StoryGrantPort } from '#app/port/story-grant'
import { StoryGrant } from '#core/objective/type/story-quest'
import { now } from '#shared/time'

/** Grants of claimed story quests (slice 052 → slice 049): the next fragment or site of a chain, nothing else. */
export class JournalStoryGrantPort implements StoryGrantPort {
  async grant({
    player_id,
    grants,
  }: { player_id: string, grants: StoryGrant[] }): Promise<void> {
    if (grants.length === 0) {
      return
    }
    await grantStoryRewards({
      player_id,
      grants,
      at: now(),
    })
    Factory.getLogger('adapter:exploration:story-grant').info('story grants applied', {
      player_id,
      grants,
    })
  }
}

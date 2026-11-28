import { Factory } from '#adapter/factory'
import { StoryGrantPort } from '#app/port/story-grant'
import { StoryGrant } from '#core/objective/type/story-quest'

/** Until slice 049 ships nothing can be granted: the grants are logged and dropped. */
export class LoggingStoryGrantPort implements StoryGrantPort {
  async grant({
    player_id,
    grants,
  }: { player_id: string, grants: StoryGrant[] }): Promise<void> {
    Factory.getLogger('adapter:objective:story-grant').warn('story grants ignored until slice 049', {
      player_id,
      grants,
    })
  }
}

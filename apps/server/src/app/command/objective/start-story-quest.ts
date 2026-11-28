import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { STORY_QUESTS } from '#content/quests/story'
import { ObjectiveError } from '#core/objective/error'
import { conditionTarget } from '#core/objective/objective'
import { findStoryQuestStep } from '#core/objective/story'

/**
 * Starts a story quest (slice 052 contract), inside the caller's transaction: slice 049 when a chain or a lore arc
 * starts, slice 053 for story events, and the claim of the previous step. Idempotent on `(player_id, 'story', code)`.
 * Step `n` needs step `n − 1` claimed (`objective:story-out-of-order`, a programming error). The evaluation runs
 * after the commit. System players are ignored.
 */
export async function startStoryQuest({
  player_id,
  quest_code,
  at,
}: {
  player_id: string
  quest_code: string
  at: number
}): Promise<void> {
  await runCommand('objective:start-story-quest', async () => {
    const repository = Factory.getRepository()
    const logger = Factory.getLogger('app:command:objective:start-story-quest')
    const quest = STORY_QUESTS.find(candidate => candidate.code === quest_code)
    if (!quest) {
      logger.error('unknown story quest', {
        player_id,
        quest_code,
      })
      throw new Error(ObjectiveError.NOT_FOUND)
    }
    const player = await repository.player.get(player_id)
    if (player.system_controlled) {
      return
    }

    if (quest.order > 1) {
      const previous = findStoryQuestStep(STORY_QUESTS, quest.chain_code, quest.order - 1)
      const rows = await repository.player_objective.listByPlayer({
        player_id,
        kinds: [ 'story' ],
        statuses: [ 'claimed' ],
      })
      if (!previous || !rows.some(row => row.code === previous.code)) {
        logger.error('story quest started out of order', {
          player_id,
          quest_code,
        })
        throw new Error(ObjectiveError.STORY_OUT_OF_ORDER)
      }
    }

    const id = await repository.player_objective.create({
      player_id,
      kind: 'story',
      code: quest.code,
      period_key: null,
      baseline: 0,
      target: conditionTarget(quest.condition),
      status: 'active',
      reward: quest.reward.resources ?? {},
      world_event_id: null,
      rerolled: false,
      backfilled: false,
      assigned_at: at,
      completed_at: null,
      claimed_at: null,
      expires_at: null,
    })
    if (id) {
      // No counter moves: an empty notification still asks for an evaluation after the commit.
      await Factory.getObjectiveRecorder().notify({
        player_id,
        deltas: [],
      })
    }
  })
}

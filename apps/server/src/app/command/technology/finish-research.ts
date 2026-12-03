import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { processTechnologyResearchQueue } from '#app/command/technology/start-research'
import { AppEvent } from '#core/events'
import { TechnologyCode } from '#core/technology/constant/code'
import { now } from '#shared/time'

export interface FinishTechnologyResearchParams {
  player_id: string
  city_id: string
  technology_id: string
  level: number
  researched_at?: number
}

export async function finishTechnologyResearch({
  player_id,
  city_id,
  technology_id,
  level,
  researched_at,
}: FinishTechnologyResearchParams): Promise<void> {
  return runCommand('technology:finish-research', async () => {
    const repository = Factory.getRepository()
    const logger = Factory.getLogger('app:command:technology:finish-research')

    const technology_to_finish = await repository.technology.getById(technology_id)

    if (technology_to_finish.player_id !== player_id) {
      logger.info('technology does not belong to player', {
        technology_id,
        player_id
      })
      return
    }

    if (technology_to_finish.level !== level) {
      logger.info('technology already finished or level mismatch', {
        technology_id,
        expected_level: level,
        actual_level: technology_to_finish.level
      })
      await processTechnologyResearchQueue({
        player_id,
        started_at: researched_at
      })
      return
    }

    await repository.technology.updateOne(technology_to_finish.finishResearch())
    if (technology_to_finish.code === TechnologyCode.DETECTION) {
      // Détection 4 widens the settlements' vision and maps the outposts' new ring (slice 064).
      await Factory.getFogPort().onDetectionResearched({
        player_id,
        level: level + 1,
        at: researched_at ?? now(),
      })
    }
    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'research_finished',
    })

    Factory.getEventBus().emit(AppEvent.TechnologyResearchFinished, { player_id })

    await processTechnologyResearchQueue({
      player_id,
      started_at: researched_at
    })
  })
}

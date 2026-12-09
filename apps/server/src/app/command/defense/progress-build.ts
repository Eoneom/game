import { Factory } from '#app/factory'
import { nextTroopRecruitProgressAt } from '#app/scheduling/troop-recruit'
import { runCommand } from '#command/run'
import { processDefenseBuildQueue } from '#app/command/defense/start-build'
import { freezeDefenseBuildIfOccupied } from '#app/command/occupation/end'
import { BuildingCode } from '#core/building/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { AppEvent } from '#core/events'
import { PricingService } from '#core/pricing/service'
import { TroopService } from '#core/troop/service'
import { now } from '#shared/time'

interface ProgressDefenseBuildParams {
  player_id: string
  city_id: string
  defense_code: DefenseCode
  remaining_count: number
  finish_at: number
  started_at: number
  last_progress: number
  /** Slice 078: the batch's ordered count; absent on jobs scheduled before the slice. */
  total_count?: number
}

interface ProgressDefenseBuildResult {
  built_count: number
}

/** Units appear progressively, exactly like troop recruitment (`troop.recruit.progress`). */
export async function progressDefenseBuild({
  player_id,
  city_id,
  defense_code,
  remaining_count,
  finish_at,
  started_at,
  last_progress,
  total_count,
}: ProgressDefenseBuildParams): Promise<ProgressDefenseBuildResult> {
  return runCommand('defense:progress-build', async () => {
    const repository = Factory.getRepository()
    const job_queue = Factory.getJobQueue()
    const logger = Factory.getLogger('app:command:defense:progress-build')

    const city = await repository.city.get(city_id)
    if (!city.isOwnedBy(player_id)) {
      logger.info('city does not belong to player anymore', {
        city_id,
        player_id
      })
      return { built_count: 0 }
    }

    const progress_time = now()
    // Slice 070: the batch of an occupied city is frozen until the liberation.
    if (await freezeDefenseBuildIfOccupied({
      player_id,
      city_id,
      defense_code,
      remaining_count,
      finish_at,
      started_at,
      last_progress,
      total_count,
      at: progress_time,
    })) {
      return { built_count: 0 }
    }
    const progressed = TroopService.progressRecruitment({
      count: 0,
      recruitment: {
        remaining_count,
        finish_at,
        started_at,
        last_progress
      },
      progress_time
    })
    const built_count = progressed.count

    if (built_count > 0) {
      await repository.defense.addCount({
        player_id,
        city_id,
        code: defense_code,
        count: built_count
      })
      await Factory.getObjectiveRecorder().count({
        player_id,
        counter: 'defenses_built',
        delta: built_count,
      })
    }

    if (progressed.recruitment) {
      let next_finish_at = progressed.recruitment.finish_at

      if (built_count > 0) {
        const [
          city_wall_level,
          { defense_duration },
        ] = await Promise.all([
          repository.building.getLevel({
            city_id,
            code: BuildingCode.CITY_WALL,
          }),
          Factory.getGuildPort().bonuses({ player_id }),
        ])

        const { duration: base_duration } = PricingService.getDefenseCost({
          code: defense_code,
          count: progressed.recruitment.remaining_count,
          city_wall_level,
        })

        // Same Gardiens reduction as at start (slice 056); the end never moves later,
        // so rounding or a lost bonus cannot push the batch (and its progress bar) back.
        const duration = Math.max(1, Math.ceil(base_duration * defense_duration))
        next_finish_at = Math.min(progressed.recruitment.finish_at, progress_time + duration * 1000)
      }

      await job_queue.scheduleDefenseBuildProgress({
        player_id,
        city_id,
        defense_code,
        remaining_count: progressed.recruitment.remaining_count,
        finish_at: next_finish_at,
        started_at: progressed.recruitment.started_at,
        last_progress: progressed.recruitment.last_progress,
        total_count,
        execute_at: nextTroopRecruitProgressAt({
          finish_at: next_finish_at,
          remaining_count: progressed.recruitment.remaining_count,
          now: progress_time
        })
      })
    } else {
      await processDefenseBuildQueue({
        player_id,
        city_id,
        started_at: progress_time
      })
    }

    Factory.getEventBus().emit(AppEvent.DefenseBuildUpdated, {
      city_id,
      player_id
    })

    // Slice 078: the run that adds the last units notifies once for the whole batch.
    if (!progressed.recruitment) {
      Factory.getEventBus().emit(AppEvent.DefenseBuildFinished, {
        player_id,
        city_id,
        city_name: city.name,
        defense_code,
        count: total_count ?? null,
        started_at,
      })
    }

    return { built_count }
  })
}

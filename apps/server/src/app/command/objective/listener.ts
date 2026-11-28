import { Factory } from '#adapter/factory'
import {
  evaluatePlayerObjectives,
  ObjectiveDelta
} from '#app/command/objective/evaluate'
import { AppEventBus } from '#app/event-bus'
import { AppEvent } from '#core/events'
import { now } from '#shared/time'

/**
 * Evaluation triggers (slice 052): `objective:progressed` (counters moved after a commit) and alliance membership
 * changes (`in_alliance` has no counter). The evaluation runs outside the emitter's transaction; errors are logged,
 * never thrown back into the domain command, which already committed.
 */
export function registerObjectiveListeners(event_bus: AppEventBus): void {
  const logger = Factory.getLogger('app:objective:listener')
  const evaluate = (player_id: string, deltas: ObjectiveDelta[]) => {
    Factory.afterCommit(() => {
      evaluatePlayerObjectives({
        player_id,
        at: now(),
        deltas,
      }).catch((err: unknown) => {
        logger.error('objective evaluation failed', {
          player_id,
          err,
        })
      })
    })
  }

  event_bus.on(AppEvent.ObjectiveProgressed, ({
    player_id, deltas,
  }) => evaluate(player_id, deltas))
  event_bus.on(AppEvent.AllianceJoined, ({ player_id }) => evaluate(player_id, []))
  event_bus.on(AppEvent.AllianceLeft, ({ player_id }) => evaluate(player_id, []))
  // Slice 056: joining or leaving a guild (`in_guild` has no counter) emits a boost change.
  event_bus.on(AppEvent.GuildBoostChanged, ({ player_id }) => evaluate(player_id, []))
}

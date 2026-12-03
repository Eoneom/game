import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { findMovementInFlight } from '#app/command/troop/movement/intercept'
import { createTripHome } from '#app/command/troop/movement/shared'
import { loadMovementTimeline } from '#app/command/troop/movement/timeline'
import { reportMissedInterception } from '#app/command/troop/interception'
import { isFreeForPost } from '#app/command/troop/post/cell'
import { placeOnField } from '#app/command/troop/post/merge'
import {
  emitPostUpdated,
  nearestHome,
} from '#app/command/troop/post/shared'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { AppEvent } from '#core/events'
import { TroopError } from '#core/troop/error'
import type { InterceptionOutcome } from '#core/troop/interception/constant'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { FieldPost } from '#core/troop/post/entity'
import type { Coordinates } from '#core/world/value/coordinates'

const sameCell = (left: Coordinates, right: Coordinates): boolean => left.x === right.x && left.y === right.y

/**
 * Where the target stands toward the meeting cell at `at` (§6.3): its entry time while the cell is still ahead,
 * `too_late` once it entered, `target_lost` when the cell is off its path or the target is gone.
 */
async function targetState(target_movement_id: string, cell: Coordinates, at: number): Promise<{ meet_at: number, target: MovementEntity } | { outcome: InterceptionOutcome, target: MovementEntity | null }> {
  const target = await findMovementInFlight(target_movement_id, at)
  if (!target) {
    return {
      outcome: 'target_lost',
      target: null,
    }
  }
  const timeline = await loadMovementTimeline(target)
  const last = timeline.cells.length - 1
  for (let index = Math.max(1, timeline.anchor_index + 1); index < last; index++) {
    if (sameCell(timeline.cells[index], cell)) {
      const meet_at = timeline.entryAt(index)
      return meet_at > at
        ? {
          meet_at,
          target,
        }
        : {
          outcome: 'too_late',
          target,
        }
    }
  }
  return {
    outcome: 'target_lost',
    target,
  }
}

/**
 * `finishTroopInterceptMovement` (§6.3): the interceptor reaches the meeting cell. When the cell is still free and the
 * target still has it ahead, the troops become an `intercept` post waiting for it (the movement's slot becomes the
 * post's). Otherwise the interception fails (§6.5): a `hold` post on the cell, or home when the cell is taken. An
 * interceptor whose failure was already reported (no target any more) just becomes a `hold` post.
 */
export async function finishTroopInterceptMovement({
  player_id,
  movement_id,
  arrived_at,
}: {
  player_id: string
  movement_id: string
  arrived_at: number
}): Promise<void> {
  await runCommand('troop:movement:finish-intercept', async () => {
    const repository = Factory.getRepository()
    const movement = await repository.movement.getById(movement_id)
    if (!movement.isOwnedBy(player_id)) {
      throw new Error(TroopError.MOVEMENT_NOT_OWNER)
    }
    const troops = await repository.troop.listByMovement({ movement_id })
    const cell = movement.destination
    const destination_cell = await repository.cell.getCell({ coordinates: cell })
    const free = await isFreeForPost({
      player_id,
      cell_id: destination_cell.id,
    })
    const state = movement.target_movement_id
      ? await targetState(movement.target_movement_id, cell, arrived_at)
      : null
    const outcome: InterceptionOutcome | null = !free
      ? 'cell_taken'
      : state && 'outcome' in state ? state.outcome : null

    if (!free) {
      const home = await nearestHome({
        player_id,
        from: cell,
      }) ?? movement.origin
      await repository.movement.delete(movement.id)
      await createTripHome({
        player_id,
        from: cell,
        home,
        troops,
        start_at: arrived_at,
        resources: movement.resources,
        schedule: 'if_future',
      })
    } else {
      const placement = await placeOnField({
        player_id,
        troops,
        cargo: movement.resources,
        resume: null,
        kind: 'halt',
        cells: [ cell ],
        event: 'arrived',
        at: arrived_at,
      })
      await repository.movement.delete(movement.id)
      if (placement?.post && state && 'meet_at' in state) {
        const waiting: FieldPost = {
          ...placement.post,
          kind: 'halt',
          stance: 'intercept',
          combat_strategy: movement.combat_strategy ?? CombatStrategy.BALANCED,
          intercept_movement_id: state.target.id,
          intercept_meet_at: state.meet_at,
        }
        await repository.field_post.save(waiting)
        emitPostUpdated({
          post: waiting,
          event: 'intercept_waiting',
          vision_changed: false,
          member_ids: [ player_id ],
        })
        // The encounter job may have been scheduled for an earlier entry: it follows the target's timeline.
        await Factory.getJobQueue().scheduleFieldEncounter({
          movement_id: state.target.id,
          x: cell.x,
          y: cell.y,
          execute_at: state.meet_at,
        })
        Factory.afterCommit(() => {
          Factory.getEventBus().emit(AppEvent.InterceptionUpdated, {
            player_id,
            movement_id: null,
            post_id: waiting.id,
            event: 'waiting',
            outcome: null,
            report_id: null,
          })
        })
        return
      }
    }
    if (outcome) {
      await reportMissedInterception({
        player_id,
        target_owner_player_id: state?.target?.player_id ?? null,
        outcome,
        coordinates: cell,
        movement_id: movement.id,
        post_id: null,
        at: arrived_at,
      })
    }
  })
}

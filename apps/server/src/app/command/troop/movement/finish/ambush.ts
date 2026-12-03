import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { scheduleAmbushScan } from '#app/command/troop/encounter'
import { createTripHome } from '#app/command/troop/movement/shared'
import { loadMovementTimeline } from '#app/command/troop/movement/timeline'
import { placeOnField } from '#app/command/troop/post/merge'
import {
  emitPostUpdated,
  nearestHome,
} from '#app/command/troop/post/shared'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { TroopError } from '#core/troop/error'
import { FieldPostService } from '#core/troop/post/service'

/**
 * `finishTroopAmbushMovement` (§7.1): the troops become (or merge into) an `ambush` post on their cell. When it is no
 * longer free, on the previous free cell of their path (§3.2 rule 4), still in ambush; an own settlement on the way
 * takes them in its garrison. The in-flight movements already crossing the cell get their encounter jobs (§7.2 step 2).
 */
export async function finishTroopAmbushMovement({
  player_id,
  movement_id,
  arrived_at,
}: {
  player_id: string
  movement_id: string
  arrived_at: number
}): Promise<void> {
  await runCommand('troop:movement:finish-ambush', async () => {
    const repository = Factory.getRepository()
    const movement = await repository.movement.getById(movement_id)
    if (!movement.isOwnedBy(player_id)) {
      throw new Error(TroopError.MOVEMENT_NOT_OWNER)
    }
    const troops = await repository.troop.listByMovement({ movement_id })
    const timeline = await loadMovementTimeline(movement)
    const placement = await placeOnField({
      player_id,
      troops,
      cargo: movement.resources,
      resume: null,
      kind: 'halt',
      cells: [ ...timeline.cells ].reverse(),
      event: 'arrived',
      at: arrived_at,
    })
    await repository.movement.delete(movement.id)
    if (!placement) {
      const home = await nearestHome({
        player_id,
        from: movement.destination,
      }) ?? movement.origin
      await createTripHome({
        player_id,
        from: movement.destination,
        home,
        troops,
        start_at: arrived_at,
        resources: movement.resources,
        schedule: 'if_future',
      })
      return
    }
    if (!placement.post || placement.post.stance === 'intercept') {
      return
    }
    const ambush = FieldPostService.withStance(placement.post, 'ambush', movement.combat_strategy ?? CombatStrategy.BALANCED)
    await repository.field_post.save(ambush)
    emitPostUpdated({
      post: ambush,
      event: 'ambush_on',
      vision_changed: false,
      member_ids: [ player_id ],
    })
    await scheduleAmbushScan({
      post: ambush,
      at: arrived_at,
    })
  })
}

import { Factory } from '#adapter/factory'
import { emitPostUpdated } from '#app/command/troop/post/shared'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import type { InterceptionOutcome } from '#core/troop/interception/constant'
import { MovementEntity } from '#core/troop/movement/entity'
import type { MovementTimeline } from '#core/troop/movement/timeline'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostService } from '#core/troop/post/service'
import type { Coordinates } from '#core/world/value/coordinates'
import { id } from '#shared/identification'

const NOTHING = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

/**
 * A missed interception (§6.5): the `interception` report for the interceptor's owner, `interception:updated`
 * (`missed`) to them and `movement:incoming-withdrawn` to the target's owner (the entry leaves « Entrants »).
 */
export async function reportMissedInterception({
  player_id,
  target_owner_player_id,
  outcome,
  coordinates,
  movement_id,
  post_id,
  at,
}: {
  player_id: string
  target_owner_player_id: string | null
  outcome: InterceptionOutcome
  coordinates: Coordinates
  /** The interceptor's movement, while it travels. */
  movement_id: string | null
  /** The interceptor's post, once it waits. */
  post_id: string | null
  at: number
}): Promise<string> {
  const repository = Factory.getRepository()
  const report = ReportEntity.create({
    id: id(),
    type: ReportType.INTERCEPTION,
    was_read: false,
    troops: [],
    player_id,
    recorded_at: at,
    origin: coordinates,
    destination: coordinates,
    resources: NOTHING,
    remaining_resources: NOTHING,
  })
  // Writes the report row and its `report_interception` row.
  await repository.report.createInterceptionReport({
    report,
    metadata: {
      outcome,
      target_owner_player_id,
      x: coordinates.x,
      y: coordinates.y,
    },
  })
  Factory.afterCommit(() => {
    const event_bus = Factory.getEventBus()
    event_bus.emit(AppEvent.InterceptionUpdated, {
      player_id,
      movement_id,
      post_id,
      event: 'missed',
      outcome,
      report_id: report.id,
    })
    const withdrawn = movement_id ?? post_id
    if (target_owner_player_id && withdrawn) {
      event_bus.emit(AppEvent.MovementIncomingWithdrawn, {
        player_id: target_owner_player_id,
        movement_id: withdrawn,
      })
    }
  })
  return report.id
}

/** An `intercept` post whose target is lost goes back to `hold` with its troops, as a halt (§6.5). */
async function releaseInterceptPost({
  post,
  outcome,
  target_owner_player_id,
  at,
}: {
  post: FieldPost
  outcome: InterceptionOutcome
  target_owner_player_id: string | null
  at: number
}): Promise<FieldPost> {
  const held = FieldPostService.withStance(post, 'hold', null)
  await Factory.getRepository().field_post.save(held)
  const report_id = await reportMissedInterception({
    player_id: post.player_id,
    target_owner_player_id,
    outcome,
    coordinates: post.coordinates,
    movement_id: null,
    post_id: post.id,
    at,
  })
  emitPostUpdated({
    post: held,
    event: 'arrived',
    report_id,
    vision_changed: false,
    member_ids: [ post.player_id ],
  })
  return held
}

/**
 * The interceptions aimed at `target` (§3.3, §5.3 step 5): when the target halts, is redirected, arrives or is
 * destroyed. With `timeline` (a redirection), interceptions whose meeting cell is still ahead on the new path are
 * kept (their encounter job checks the timing); the others fail at once with « Cible perdue ». A travelling
 * interceptor keeps going but forgets its target: it becomes a plain `hold` post on arrival.
 */
export async function dropInterceptionsAimedAt({
  target,
  timeline = null,
  at,
}: {
  target: Pick<MovementEntity, 'id' | 'player_id'>
  timeline?: MovementTimeline | null
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  const stillAhead = (cell: Coordinates): boolean => {
    if (!timeline) {
      return false
    }
    const index = timeline.indexAhead(cell, at)
    return index !== null && index < timeline.cells.length - 1
  }
  const [
    movements,
    posts,
  ] = await Promise.all([
    repository.movement.listByTarget({ target_movement_id: target.id }),
    repository.field_post.listInterceptingFor(target.id),
  ])
  for (const movement of movements) {
    if (stillAhead(movement.destination)) {
      continue
    }
    await repository.movement.updateOne(MovementEntity.create({
      ...movement,
      target_movement_id: null,
    }))
    await reportMissedInterception({
      player_id: movement.player_id,
      target_owner_player_id: target.player_id,
      outcome: 'target_lost',
      coordinates: movement.destination,
      movement_id: movement.id,
      post_id: null,
      at,
    })
  }
  for (const post of posts) {
    if (stillAhead(post.coordinates)) {
      continue
    }
    await releaseInterceptPost({
      post,
      outcome: 'target_lost',
      target_owner_player_id: target.player_id,
      at,
    })
  }
}

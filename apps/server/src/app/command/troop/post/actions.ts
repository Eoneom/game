import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { createTroopMovement } from '#app/command/troop/movement/create'
import {
  closePost,
  emitPostUpdated,
  getOwnPostForUpdate,
  listOwnPlaces,
  sendPostHome,
} from '#app/command/troop/post/shared'
import { listKnowledgeMembers } from '#app/query/world/knowledge'
import type { Stance } from '#core/expedition/constant/stance'
import { SiteService } from '#core/site/service'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { FIELD_POST_LOCAL_EXPLORE_MS } from '#core/troop/post/constant'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostError } from '#core/troop/post/error'
import { FieldPostService } from '#core/troop/post/service'
import type { TroopCount } from '#core/troop/type'
import type { Coordinates } from '#core/world/value/coordinates'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { now } from '#shared/time'

/**
 * « Avancer vers… » (slice 064 §5): an explore from the post's cell, with the whole stack by default (the post goes
 * and the movement takes its slot) or a subset (the rest stays, the movement is checked against the cap). The post's
 * own cell is a valid destination only when it holds a site visible to the player (a 10 min expedition).
 */
export async function advanceFromPost({
  player_id,
  post_id,
  destination,
  troops,
  site_stance,
}: {
  player_id: string
  post_id: string
  destination: Coordinates
  troops?: TroopCount[]
  site_stance?: Stance
}): Promise<{ movement_id: string }> {
  return runCommand('troop:post:advance', async () => {
    const repository = Factory.getRepository()
    const at = now()
    const post = await getOwnPostForUpdate({
      player_id,
      post_id,
    })
    const stack = (await repository.troop.listInCell({
      cell_id: post.cell_id,
      player_id,
    })).filter(troop => troop.count > 0)
    const move_troops = (troops ?? stack.map(troop => ({
      code: troop.code,
      count: troop.count,
    }))).filter(troop => troop.count > 0)
    if (move_troops.length === 0) {
      throw new Error(TroopError.NOT_ENOUGH_TROOPS)
    }
    const whole = stack.every(troop => (move_troops.find(entry => entry.code === troop.code)?.count ?? 0) >= troop.count)

    const same_cell = destination.x === post.coordinates.x && destination.y === post.coordinates.y
    if (same_cell) {
      const sites = await repository.site.listOnCell({ cell_id: post.cell_id })
      if (!SiteService.pickVisibleOnCell(sites, player_id, at)) {
        throw new Error(FieldPostError.SAME_CELL)
      }
    }

    // The whole stack leaves: the post goes first, so the movement takes its slot.
    if (whole) {
      await repository.field_post.delete(post.id)
    }
    const { movement_id } = await createTroopMovement({
      player_id,
      action: MovementAction.EXPLORE,
      origin: post.coordinates,
      destination,
      move_troops,
      site_stance,
      from_post: true,
      local_duration_ms: same_cell ? scaleGameDurationMs(FIELD_POST_LOCAL_EXPLORE_MS) : undefined,
    })
    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'reconnaissance_hops',
    })
    if (whole) {
      // The row is already gone: snapshot and events only.
      await closePost({
        post,
        event: 'advanced',
        at,
        already_deleted: true,
      })
    } else {
      emitPostUpdated({
        post,
        event: 'advanced',
        vision_changed: false,
        member_ids: [ player_id ],
      })
    }
    return { movement_id }
  })
}

/**
 * « Rentrer » (slice 064 §5): the whole stack goes home on a return trip (never checked against the cap: it replaces
 * the post), to the chosen own city or outpost, by default the nearest own city, else outpost.
 */
export async function returnFromPost({
  player_id,
  post_id,
  location_id,
}: {
  player_id: string
  post_id: string
  location_id?: string
}): Promise<{ movement_id: string | null }> {
  return runCommand('troop:post:return', async () => {
    const post = await getOwnPostForUpdate({
      player_id,
      post_id,
    })
    let home: Coordinates | null = null
    if (location_id) {
      const places = await listOwnPlaces(player_id)
      const place = [
        ...places.cities,
        ...places.outposts,
      ].find(entry => entry.id === location_id)
      if (!place) {
        throw new Error(FieldPostError.INVALID_HOME)
      }
      home = place.coordinates
    }
    return sendPostHome({
      post,
      home,
      event: 'returned',
      at: now(),
    })
  })
}

/** « Prolonger »: the stay is reset to now + 24 h. */
export async function extendPost({
  player_id,
  post_id,
}: {
  player_id: string
  post_id: string
}): Promise<FieldPost> {
  return runCommand('troop:post:extend', async () => {
    const post = await getOwnPostForUpdate({
      player_id,
      post_id,
    })
    const extended = FieldPostService.extend(post, now())
    await Factory.getRepository().field_post.save(extended)
    await Factory.getJobQueue().scheduleFieldPostExpire({
      post_id: extended.id,
      execute_at: extended.expires_at,
    })
    emitPostUpdated({
      post: extended,
      event: 'extended',
      vision_changed: false,
      member_ids: await listKnowledgeMembers(player_id),
    })
    return extended
  })
}

/**
 * Job `field-post.expire` (slice 064 §5): a post still due goes home on its own; extended or gone, nothing happens.
 */
export async function expireFieldPost({
  post_id,
  at,
}: {
  post_id: string
  at: number
}): Promise<void> {
  await runCommand('troop:post:expire', async () => {
    const post = await Factory.getRepository().field_post.findByIdForUpdate(post_id)
    if (!post || post.expires_at > at + 1000) {
      return
    }
    await sendPostHome({
      post,
      event: 'expired',
      at,
    })
  })
}

import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { scheduleAmbushScan } from '#app/command/troop/encounter'
import { reportMissedInterception } from '#app/command/troop/interception'
import { findMovementInFlight } from '#app/command/troop/movement/intercept'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import {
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

    const same_cell = destination.x === post.coordinates.x && destination.y === post.coordinates.y
    if (same_cell) {
      const sites = await repository.site.listOnCell({ cell_id: post.cell_id })
      if (!SiteService.pickVisibleOnCell(sites, player_id, at)) {
        throw new Error(FieldPostError.SAME_CELL)
      }
    }

    // The whole stack takes the post's slot and its cargo (`createTroopMovement`, slice 068 §4.3).
    const { movement_id } = await createTroopMovement({
      player_id,
      action: MovementAction.EXPLORE,
      origin: post.coordinates,
      destination,
      move_troops,
      site_stance,
      post_event: 'advanced',
      local_duration_ms: same_cell ? scaleGameDurationMs(FIELD_POST_LOCAL_EXPLORE_MS) : undefined,
    })
    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'reconnaissance_hops',
    })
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
    // §6.5: an interception post that expires before its target comes fails (« Cible jamais venue »).
    if (post.stance === 'intercept') {
      const target = post.intercept_movement_id ? await findMovementInFlight(post.intercept_movement_id, at) : null
      await reportMissedInterception({
        player_id: post.player_id,
        target_owner_player_id: target?.player_id ?? null,
        outcome: 'never_came',
        coordinates: post.coordinates,
        movement_id: null,
        post_id: post.id,
        at,
      })
    }
    await sendPostHome({
      post,
      event: 'expired',
      at,
    })
  })
}

/**
 * « Reprendre » (§4.3): the halted order again, from the post's cell, with the whole stack and its cargo, through
 * `createTroopMovement`: every check runs again, and the movement replaces the post's slot.
 */
export async function resumeFromPost({
  player_id,
  post_id,
}: {
  player_id: string
  post_id: string
}): Promise<{ movement_id: string }> {
  return runCommand('troop:post:resume', async () => {
    const repository = Factory.getRepository()
    const post = await getOwnPostForUpdate({
      player_id,
      post_id,
    })
    if (!post.resume) {
      throw new Error(FieldPostError.NO_RESUME)
    }
    const stack = (await repository.troop.listInCell({
      cell_id: post.cell_id,
      player_id,
    })).filter(troop => troop.movement_id === null && troop.count > 0)
    if (stack.length === 0) {
      throw new Error(TroopError.NOT_ENOUGH_TROOPS)
    }
    const { movement_id } = await createTroopMovement({
      player_id,
      action: post.resume.action,
      origin: post.coordinates,
      destination: post.resume.destination,
      move_troops: stack.map(troop => ({
        code: troop.code,
        count: troop.count,
      })),
      combat_strategy: post.resume.combat_strategy ?? undefined,
      site_stance: post.resume.site_stance ?? undefined,
      post_event: 'resumed',
    })
    return { movement_id }
  })
}

/**
 * « Embuscade » on / off (§4.3): on, the stack must pass 024's attack composition and the post attacks every hostile
 * movement crossing its cell (§7); off, back to `hold`. Not on a post waiting for an interception.
 */
export async function setPostAmbush({
  player_id,
  post_id,
  enabled,
  combat_strategy,
}: {
  player_id: string
  post_id: string
  enabled: boolean
  combat_strategy?: CombatStrategy
}): Promise<FieldPost> {
  return runCommand('troop:post:ambush', async () => {
    const repository = Factory.getRepository()
    const at = now()
    const post = await getOwnPostForUpdate({
      player_id,
      post_id,
    })
    if (post.stance === 'intercept') {
      throw new Error(FieldPostError.INTERCEPT_PENDING)
    }
    if (enabled) {
      const stack = (await repository.troop.listInCell({
        cell_id: post.cell_id,
        player_id,
      })).filter(troop => troop.movement_id === null && troop.count > 0)
      const problem = FieldPostService.attackProblem(stack)
      if (problem) {
        throw new Error(problem)
      }
    }
    const updated = FieldPostService.withStance(post, enabled ? 'ambush' : 'hold', enabled ? combat_strategy ?? CombatStrategy.BALANCED : null)
    await repository.field_post.save(updated)
    if (enabled) {
      await scheduleAmbushScan({
        post: updated,
        at,
      })
    }
    emitPostUpdated({
      post: updated,
      event: enabled ? 'ambush_on' : 'ambush_off',
      vision_changed: false,
      member_ids: [ player_id ],
    })
    return updated
  })
}

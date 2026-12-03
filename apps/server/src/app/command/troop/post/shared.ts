import { Factory } from '#adapter/factory'
import { createTripHome } from '#app/command/troop/movement/shared'
import { snapshotVision } from '#app/command/map/sightings'
import { listKnowledgeMembers } from '#app/query/world/knowledge'
import { WorldCellCache } from '#app/query/world/world-cells'
import type { FieldPostEvent } from '#app/event-bus'
import { AppEvent } from '#core/events'
import { FieldPostError } from '#core/troop/post/error'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostService } from '#core/troop/post/service'
import { RECONNAISSANCE_VISION_RADIUS } from '#core/world/fog/constant'
import type { Coordinates } from '#core/world/value/coordinates'

/** The player's post, locked for the command; `post:not-found` for anyone else's. */
export async function getOwnPostForUpdate({
  player_id,
  post_id,
}: { player_id: string, post_id: string }): Promise<FieldPost> {
  const post = await Factory.getRepository().field_post.findByIdForUpdate(post_id)
  if (!post || post.player_id !== player_id) {
    throw new Error(FieldPostError.NOT_FOUND)
  }
  return post
}

/** Own cities and outposts with their coordinates, for « Rentrer » and hop returns. */
export async function listOwnPlaces(player_id: string): Promise<{
  cities: { id: string, coordinates: Coordinates }[]
  outposts: { id: string, coordinates: Coordinates }[]
}> {
  const repository = Factory.getRepository()
  const [
    world,
    cities,
    outposts,
  ] = await Promise.all([
    WorldCellCache.get(repository),
    repository.city.list({ player_id }),
    repository.outpost.list({ player_id }),
  ])
  const locate = <T extends { id: string, cell_id: string }>(places: T[]) => places.flatMap((place) => {
    const cell = world.by_id.get(place.cell_id)
    return cell
      ? [
        {
          id: place.id,
          coordinates: cell.coordinates,
        },
      ]
      : []
  })
  return {
    cities: locate(cities),
    outposts: locate(outposts),
  }
}

/** The nearest own city, else outpost (slice 064 §5); `null` when the player holds no settlement. */
export async function nearestHome({
  player_id,
  from,
}: { player_id: string, from: Coordinates }): Promise<Coordinates | null> {
  const places = await listOwnPlaces(player_id)
  return FieldPostService.nearestHome({
    from,
    ...places,
  })?.coordinates ?? null
}

export function emitPostUpdated({
  post,
  event,
  report_id = null,
  vision_changed,
  member_ids,
}: {
  post: FieldPost
  event: FieldPostEvent
  report_id?: string | null
  vision_changed: boolean
  member_ids: string[]
}): void {
  Factory.afterCommit(() => {
    const event_bus = Factory.getEventBus()
    event_bus.emit(AppEvent.FieldPostUpdated, {
      player_id: post.player_id,
      post_id: post.id,
      kind: post.kind,
      stance: post.stance,
      event,
      coordinates: post.coordinates,
      report_id,
    })
    if (vision_changed) {
      event_bus.emit(AppEvent.WorldVisionChanged, { player_ids: member_ids })
    }
  })
}

/**
 * The post ends (left, expired, lost): its row goes, and what its vision showed stays as sightings for its owner
 * (slice 064 §4).
 */
export async function closePost({
  post,
  event,
  at,
  report_id = null,
  already_deleted = false,
}: {
  post: FieldPost
  event: FieldPostEvent
  at: number
  report_id?: string | null
  already_deleted?: boolean
}): Promise<void> {
  if (!already_deleted) {
    await Factory.getRepository().field_post.delete(post.id)
  }
  // Every post is a vision source (slice 068): a reconnaissance's scouts saw their neighbours, a halt at least its cell.
  await snapshotVision({
    player_id: post.player_id,
    center: post.coordinates,
    radius: post.kind === 'reconnaissance' ? RECONNAISSANCE_VISION_RADIUS : 0,
    at,
  })
  emitPostUpdated({
    post,
    event,
    report_id,
    vision_changed: true,
    member_ids: await listKnowledgeMembers(post.player_id),
  })
}

/**
 * Sends the post's whole stack home (« Rentrer », expiry, a camp settling on its cell) and closes the post. With no
 * settlement left the troops are lost.
 */
export async function sendPostHome({
  post,
  home,
  event,
  at,
}: {
  post: FieldPost
  home?: Coordinates | null
  event: FieldPostEvent
  at: number
}): Promise<{ movement_id: string | null }> {
  const repository = Factory.getRepository()
  const troops = (await repository.troop.listInCell({
    cell_id: post.cell_id,
    player_id: post.player_id,
  })).filter(troop => troop.count > 0)
  const destination = home ?? await nearestHome({
    player_id: post.player_id,
    from: post.coordinates,
  })
  let movement_id: string | null = null
  if (troops.length > 0 && destination) {
    const { movement } = await createTripHome({
      player_id: post.player_id,
      from: post.coordinates,
      home: destination,
      troops,
      start_at: at,
      resources: post.cargo,
      schedule: 'always',
    })
    movement_id = movement.id
  } else if (troops.length > 0) {
    await Promise.all(troops.map(troop => repository.troop.delete(troop.id)))
  }
  await closePost({
    post,
    event: destination || troops.length === 0 ? event : 'lost',
    at,
  })
  return { movement_id }
}

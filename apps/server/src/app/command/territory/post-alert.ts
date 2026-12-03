import { Factory } from '#adapter/factory'
import { territoryKey } from '#app/port/territory'
import { effectiveDetection } from '#app/query/world/knowledge'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import { SHADE_DETECTION_LEVEL } from '#core/guild/constant/rules'
import type {
  ReportTerritoryPostMetadata,
  TerritoryPostEntry,
} from '#core/territory/type'
import {
  TERRITORY_POST_GROUP_MAX,
  TERRITORY_POST_GROUP_WINDOW_MS,
} from '#core/troop/post/constant'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostService } from '#core/troop/post/service'
import type { Coordinates } from '#core/world/value/coordinates'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { id } from '#shared/identification'

const EMPTY_RESOURCES = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

async function areAllied(left: string, right: string): Promise<boolean> {
  const repository = Factory.getRepository()
  const [
    left_membership,
    right_membership,
  ] = await Promise.all([
    repository.alliance.findMembership(left),
    repository.alliance.findMembership(right),
  ])
  return left_membership !== null && left_membership.alliance_id === right_membership?.alliance_id
}

/**
 * The stationing alert of one post to the owner of its cell (slice 068 §4.4), in the caller's transaction: the owner
 * must be human, neither the post's owner nor an ally; whatever their Détection, except an Ombre-only post below
 * Détection 5. Appended to an unread report about the same post owner of the last 15 game minutes (up to 20).
 */
async function alertOwner({
  post,
  owner_player_id,
  at,
}: {
  post: FieldPost
  owner_player_id: string
  at: number
}): Promise<{ report_id: string, grouped: boolean } | null> {
  if (owner_player_id === post.player_id) {
    return null
  }
  const repository = Factory.getRepository()
  const [
    owner,
    post_owner,
  ] = await Promise.all([
    repository.player.get(owner_player_id),
    repository.player.get(post.player_id),
  ])
  if (owner.system_controlled) {
    return null
  }
  if (await areAllied(owner_player_id, post.player_id)) {
    return null
  }
  const troops = (await repository.troop.listInCell({
    cell_id: post.cell_id,
    player_id: post.player_id,
  })).filter(troop => troop.movement_id === null && troop.count > 0)
  if (FieldPostService.isShadeOnly(troops) && await effectiveDetection(owner_player_id) < SHADE_DETECTION_LEVEL) {
    return null
  }

  const [ tag ] = await repository.alliance.listTagsByPlayerIds([ post_owner.id ])
  const post_owner_view = {
    id: post_owner.id,
    name: post_owner.name,
    alliance_tag: tag?.tag ?? null,
    faction_code: post_owner.faction_code,
  }
  const entry: TerritoryPostEntry = {
    post_id: post.id,
    x: post.coordinates.x,
    y: post.coordinates.y,
    at,
  }
  const groupable = await repository.territory.findGroupablePostReport({
    player_id: owner_player_id,
    post_owner_player_id: post_owner.id,
    since: at - scaleGameDurationMs(TERRITORY_POST_GROUP_WINDOW_MS),
  })
  let report_id: string
  let metadata: ReportTerritoryPostMetadata
  let grouped = false
  if (groupable && groupable.metadata.posts.length < TERRITORY_POST_GROUP_MAX) {
    metadata = {
      post_owner: post_owner_view,
      posts: [
        ...groupable.metadata.posts,
        entry,
      ],
    }
    await repository.territory.updatePostReport({
      report_id: groupable.report_id,
      metadata,
    })
    report_id = groupable.report_id
    grouped = true
  } else {
    // The post's cell lies on the owner's own land: storing it reveals nothing.
    const report = ReportEntity.create({
      id: id(),
      type: ReportType.TERRITORY_POST,
      was_read: false,
      troops: [],
      player_id: owner_player_id,
      recorded_at: at,
      origin: post.coordinates,
      destination: post.coordinates,
      resources: EMPTY_RESOURCES,
      remaining_resources: EMPTY_RESOURCES,
    })
    metadata = {
      post_owner: post_owner_view,
      posts: [ entry ],
    }
    await repository.report.create(report)
    await repository.territory.savePostReport({
      report_id: report.id,
      post_owner_player_id: post_owner.id,
      metadata,
    })
    report_id = report.id
  }

  Factory.afterCommit(() => {
    Factory.getEventBus().emit(AppEvent.TerritoryPost, {
      player_id: owner_player_id,
      report_id,
      post_id: post.id,
      post_owner: {
        id: post_owner_view.id,
        name: post_owner_view.name,
        alliance_tag: post_owner_view.alliance_tag,
      },
      coordinates: post.coordinates,
      at,
      post_count: metadata.posts.length,
      grouped,
    })
  })
  return {
    report_id,
    grouped,
  }
}

/** A post appeared (halt, arrival, missed interception, occupation, fall-back cell): alert the owner of its cell. */
export async function alertPostAppeared({
  post,
  at,
}: {
  post: FieldPost
  at: number
}): Promise<{ report_id: string, grouped: boolean } | null> {
  const claims = await Factory.getTerritoryPort().claimsAt([ post.coordinates ])
  const claim = claims.get(territoryKey(post.coordinates))
  if (!claim) {
    return null
  }
  return alertOwner({
    post,
    owner_player_id: claim.player_id,
    at,
  })
}

/**
 * The territory grew under existing posts (§4.4, `recomputeTerritory`): each post on a cell whose claimant changed
 * alerts its new owner. `previous` maps `x:y` to the former claimant of each changed cell.
 */
export async function alertPostsOnClaimedCells({
  cells,
  previous,
  at,
}: {
  cells: Coordinates[]
  previous: Map<string, string | null>
  at: number
}): Promise<number> {
  if (cells.length === 0) {
    return 0
  }
  const repository = Factory.getRepository()
  const posts = await repository.field_post.listAt(cells)
  if (posts.length === 0) {
    return 0
  }
  const claims = await Factory.getTerritoryPort().claimsAt(posts.map(post => post.coordinates))
  let alerted = 0
  for (const post of posts) {
    const key = territoryKey(post.coordinates)
    const claim = claims.get(key)
    if (!claim || previous.get(key) === claim.player_id) {
      continue
    }
    if (await alertOwner({
      post,
      owner_player_id: claim.player_id,
      at,
    })) {
      alerted++
    }
  }
  return alerted
}

import { GenericQuery } from '#query/generic'
import { listVisibleWorldSites } from '#app/query/world/sites'
import type { WorldSite } from '@eoneom/api-client/src/endpoints/world/sites'
import type { TroopCode } from '#core/troop/constant/code'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type {
  FieldPostKind,
  FieldPostResume,
  FieldPostStance,
} from '#core/troop/post/constant'
import type { Resource } from '#shared/resource'
import { FieldPostService } from '#core/troop/post/service'
import type { Coordinates } from '#core/world/value/coordinates'

interface TroopPostListQueryRequest {
  player_id: string
}

interface TroopPostListQueryResponse {
  posts: {
    id: string
    kind: FieldPostKind
    stance: FieldPostStance
    coordinates: Coordinates
    troops: { code: TroopCode, count: number }[]
    cargo: Resource
    resume: FieldPostResume | null
    combat_strategy: CombatStrategy | null
    intercept: { meet_at: number } | null
    arrived_at: number
    expires_at: number
    site: WorldSite | null
    vision_radius: number
  }[]
}

/** `GET /troop/post` (slices 064 / 068): the player's field posts with their troops and the site on their cell. */
export class TroopPostListQuery extends GenericQuery<TroopPostListQueryRequest, TroopPostListQueryResponse> {
  constructor() {
    super({ name: 'troop:post:list' })
  }

  protected async get({ player_id }: TroopPostListQueryRequest): Promise<TroopPostListQueryResponse> {
    const posts = await this.repository.field_post.listByPlayers([ player_id ])
    if (posts.length === 0) {
      return { posts: [] }
    }
    const sites = await listVisibleWorldSites({ player_id })
    const entries = await Promise.all(posts.map(async (post) => {
      const troops = (await this.repository.troop.listInCell({
        cell_id: post.cell_id,
        player_id,
      }))
        .filter(troop => troop.movement_id === null && troop.count > 0)
        .map(troop => ({
          code: troop.code,
          count: troop.count,
        }))
      const on_cell = sites.filter(site => site.coordinates.x === post.coordinates.x && site.coordinates.y === post.coordinates.y)
      return {
        id: post.id,
        kind: post.kind,
        stance: post.stance,
        coordinates: post.coordinates,
        troops,
        cargo: post.cargo,
        resume: post.resume,
        combat_strategy: post.combat_strategy,
        intercept: post.stance === 'intercept' && post.intercept_meet_at !== null ? { meet_at: post.intercept_meet_at } : null,
        arrived_at: post.arrived_at,
        expires_at: post.expires_at,
        site: on_cell.find(site => site.kind !== 'public') ?? on_cell[0] ?? null,
        vision_radius: FieldPostService.visionRadius(troops),
      }
    }))
    return {
      posts: entries.sort((left, right) => left.arrived_at - right.arrived_at),
    }
  }
}

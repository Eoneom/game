import { Factory } from '#adapter/factory'
import { isInViewOf } from '#app/port/fog'
import { territoryKey } from '#app/port/territory'
import {
  assertWorldBounds,
  type WorldBounds,
} from '#app/query/world/bounds'
import { GenericQuery } from '#query/generic'
import type { FactionCode } from '#core/faction/constant/code'
import type { TerritoryCellWithSeat } from '#core/territory/type'
import { MAX_MARKER_VIEWPORT_SIDE } from '#core/world/constant/size'
import {
  type MarkerRelation,
  WorldMarkerService,
} from '#core/world/marker'
import type { Coordinates } from '#core/world/value/coordinates'
import { now } from '#shared/time'

/** A territory owner as the viewer sees them (slice 065 §6). */
export interface TerritoryOwnerView {
  player_id: string
  name: string
  alliance_tag: string | null
  faction_code: FactionCode
  relation: MarkerRelation
}

/** A claimed cell the viewer may see, with its owner as seen. */
interface VisibleTerritoryCell {
  x: number
  y: number
  owner: TerritoryOwnerView
}

/** `[y, x_start, x_end, owner_index]`: a run of cells of one owner on one row. */
type TerritoryRow = [number, number, number, number]

const boundsOf = (cells: Coordinates[]): WorldBounds => ({
  min_x: Math.min(...cells.map(cell => cell.x)),
  max_x: Math.max(...cells.map(cell => cell.x)),
  min_y: Math.min(...cells.map(cell => cell.y)),
  max_y: Math.max(...cells.map(cell => cell.y)),
})

/**
 * The claimed cells the viewer may see (§8): territory follows the visibility of the settlement claiming it under
 * slice 064's rule. Live when the claimant is the viewer's or an ally's, or its seat is En vue; otherwise only when
 * the viewer (or an ally) has a sighting of that settlement, with the owner it was seen with. Mist (053) hides the
 * territory of others. Everything when the viewer ignores the fog.
 */
async function describeVisibleTerritory({
  viewer_id,
  claims,
  at = now(),
}: {
  viewer_id: string
  claims: TerritoryCellWithSeat[]
  at?: number
}): Promise<VisibleTerritoryCell[]> {
  if (claims.length === 0) {
    return []
  }
  const repository = Factory.getRepository()
  const viewer = await Factory.getFogPort().viewer(viewer_id)
  const members = new Set(viewer.member_ids)

  // Owner per claimant as the viewer sees it, `null` when hidden.
  const shown_owner = new Map<string, string | null>()
  const claimant_key = (claim: TerritoryCellWithSeat) => `${claim.location_kind}:${claim.location_id}`
  const unresolved: TerritoryCellWithSeat[] = []
  for (const claim of claims) {
    const key = claimant_key(claim)
    if (shown_owner.has(key)) {
      continue
    }
    if (viewer.knowledge === null || members.has(claim.player_id) || isInViewOf(viewer, claim.seat)) {
      shown_owner.set(key, claim.player_id)
    } else {
      shown_owner.set(key, null)
      unresolved.push(claim)
    }
  }
  if (unresolved.length > 0) {
    const sightings = await viewer.sightings(boundsOf(unresolved.map(claim => claim.seat)))
    const seen = new Map(sightings.map(sighting => [
      `${sighting.kind}:${sighting.settlement_id}`,
      sighting,
    ]))
    for (const claim of unresolved) {
      const sighting = seen.get(claimant_key(claim))
      if (sighting && sighting.coordinates.x === claim.seat.x && sighting.coordinates.y === claim.seat.y) {
        shown_owner.set(claimant_key(claim), sighting.owner_player_id)
      }
    }
  }

  const owner_ids = [ ...new Set([ ...shown_owner.values() ].filter((owner): owner is string => owner !== null)) ]
  if (owner_ids.length === 0) {
    return []
  }
  const [
    players,
    tags,
    viewer_player,
  ] = await Promise.all([
    repository.player.listByIds([
      ...owner_ids,
      viewer_id,
    ]),
    repository.alliance.listTagsByPlayerIds([
      ...owner_ids,
      viewer_id,
    ]),
    repository.player.get(viewer_id),
  ])
  const tag_by_player = new Map(tags.map(entry => [
    entry.player_id,
    entry,
  ]))
  const viewer_party = {
    player_id: viewer_id,
    faction_code: viewer_player.faction_code,
    alliance_id: tag_by_player.get(viewer_id)?.alliance_id ?? null,
  }
  const owners = new Map<string, TerritoryOwnerView>()
  for (const player of players) {
    if (!owner_ids.includes(player.id)) {
      continue
    }
    const tag = tag_by_player.get(player.id) ?? null
    owners.set(player.id, {
      player_id: player.id,
      name: player.name,
      alliance_tag: tag?.tag ?? null,
      faction_code: player.faction_code,
      relation: WorldMarkerService.getRelation({
        viewer: viewer_party,
        owner: {
          player_id: player.id,
          faction_code: player.faction_code,
          alliance_id: tag?.alliance_id ?? null,
          system_controlled: player.system_controlled,
        },
      }),
    })
  }

  const world_events = Factory.getWorldEventService()
  const cells: VisibleTerritoryCell[] = []
  for (const claim of claims) {
    const owner_id = shown_owner.get(claimant_key(claim))
    const owner = owner_id ? owners.get(owner_id) : undefined
    if (!owner) {
      continue
    }
    if (owner.relation !== 'mine' && owner.relation !== 'ally' && world_events.isMisted(claim, at)) {
      continue
    }
    cells.push({
      x: claim.x,
      y: claim.y,
      owner,
    })
  }
  return cells
}

/** Runs of consecutive cells of one owner per row, rows bottom to top, runs left to right. */
export function encodeTerritoryRows(cells: { x: number, y: number, owner_index: number }[]): TerritoryRow[] {
  const sorted = [ ...cells ].sort((left, right) => left.y - right.y || left.x - right.x)
  const rows: TerritoryRow[] = []
  for (const cell of sorted) {
    const last = rows[rows.length - 1]
    if (last && last[0] === cell.y && last[3] === cell.owner_index && last[2] === cell.x - 1) {
      last[2] = cell.x
    } else {
      rows.push([
        cell.y,
        cell.x,
        cell.x,
        cell.owner_index,
      ])
    }
  }
  return rows
}

type WorldTerritoryQueryRequest = WorldBounds & {
  player_id: string
}

interface WorldTerritoryQueryResponse {
  owners: TerritoryOwnerView[]
  rows: TerritoryRow[]
}

/** `GET /world/territory` (§6): the visible claimed cells in bounds, run-length encoded by row. */
export class WorldTerritoryQuery extends GenericQuery<WorldTerritoryQueryRequest, WorldTerritoryQueryResponse> {
  constructor() {
    super({ name: 'world:territory:get' })
  }

  protected async get({
    player_id,
    ...bounds
  }: WorldTerritoryQueryRequest): Promise<WorldTerritoryQueryResponse> {
    assertWorldBounds(bounds, MAX_MARKER_VIEWPORT_SIDE)
    const claims = await this.repository.territory.listCellsInBounds(bounds)
    const cells = await describeVisibleTerritory({
      viewer_id: player_id,
      claims,
    })
    const owners: TerritoryOwnerView[] = []
    const index_of = new Map<string, number>()
    for (const cell of cells) {
      if (!index_of.has(cell.owner.player_id)) {
        index_of.set(cell.owner.player_id, owners.length)
        owners.push(cell.owner)
      }
    }
    return {
      owners,
      rows: encodeTerritoryRows(cells.map(cell => ({
        x: cell.x,
        y: cell.y,
        owner_index: index_of.get(cell.owner.player_id) ?? 0,
      }))),
    }
  }
}

/** The visible territory on each of these cells, keyed `x:y` (`GET /world/cells`, the estimate). */
export async function visibleTerritoryAt({
  viewer_id,
  cells,
}: {
  viewer_id: string
  cells: Coordinates[]
}): Promise<Map<string, TerritoryOwnerView>> {
  const claims = await Factory.getTerritoryPort().claimsAt(cells)
  if (claims.size === 0) {
    return new Map()
  }
  const visible = await describeVisibleTerritory({
    viewer_id,
    claims: [ ...claims.values() ],
  })
  return new Map(visible.map(cell => [
    territoryKey(cell),
    cell.owner,
  ]))
}

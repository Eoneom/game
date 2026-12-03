import { Factory } from '#adapter/factory'
import { GenericQuery } from '#query/generic'
import { isInViewOf } from '#app/port/fog'
import { WorldCellCache } from '#app/query/world/world-cells'
import { SHADE_DETECTION_LEVEL } from '#core/guild/constant/rules'
import { FieldPostService } from '#core/troop/post/service'
import type { TroopCode } from '#core/troop/constant/code'
import { SIGHTING_LOOKAHEAD_MS } from '#core/world/fog/constant'
import { cellIndexOf } from '#core/world/fog/knowledge'
import {
  type VisibleStretch,
  visibleStretches,
} from '#core/world/fog/sighting'
import {
  BASE_STEP,
  DIAGONAL_FACTOR,
} from '#core/world/constant/terrain'
import { decodePath } from '#core/world/path/encoding'
import { stepCostFactor } from '#core/world/path/cost'
import { WorldMarkerService } from '#core/world/marker'
import type { Coordinates } from '#core/world/value/coordinates'
import { terrainAt } from '#core/world/value/terrain'
import { WORLD_SIZE } from '#core/world/constant/size'
import type { FactionCode } from '#core/faction/constant/code'
import { now } from '#shared/time'

interface WorldSightingsQueryRequest {
  player_id: string
}

type Relation = 'ally' | 'faction' | 'enemy' | 'system'

interface SightingOwner {
  player_id: string
  name: string
  faction_code: FactionCode
  alliance_tag: string | null
}

interface WorldSightingsQueryResponse {
  stacks: {
    coordinates: Coordinates
    owner: SightingOwner
    relation: Relation
    reconnaissance: boolean
  }[]
  movements: {
    id: string
    owner: SightingOwner
    relation: Relation
    stretches: VisibleStretch[]
  }[]
}

/** One in-flight movement with its path timed by step cost. */
interface TimedMovement {
  id: string
  player_id: string
  started_at: number
  arrive_at: number
  cells: Coordinates[]
  cumulative: number[]
  shade_only: boolean
}

interface FieldStack {
  player_id: string
  coordinates: Coordinates
  shade_only: boolean
  reconnaissance: boolean
}

interface WorldSnapshot {
  at: number
  movements: TimedMovement[]
  stacks: FieldStack[]
}

/** The in-flight movements and field stacks of the world, shared by every viewer for this long. */
const SNAPSHOT_TTL_MS = 5_000
let snapshot: Promise<WorldSnapshot> | null = null
let snapshot_at = 0

/** Forget the shared snapshot (tests). */
export const resetSightingsCache = (): void => {
  snapshot = null
  snapshot_at = 0
}

const key = ({
  x, y
}: Coordinates): string => `${x}:${y}`

async function loadSnapshot(at: number): Promise<WorldSnapshot> {
  const repository = Factory.getRepository()
  const world_events = Factory.getWorldEventService()
  const [
    world,
    in_flight,
    field_troops,
    posts,
  ] = await Promise.all([
    WorldCellCache.get(repository),
    repository.movement.listInFlight({ at }),
    repository.troop.listFieldStacks(),
    repository.field_post.listInBounds({
      min_x: 1,
      max_x: WORLD_SIZE,
      min_y: 1,
      max_y: WORLD_SIZE,
    }),
  ])
  // Concealed attacks (050) and movements in a mist region (053) are never sighted.
  const visible = in_flight.filter(movement => !movement.concealed
    && movement.arrive_at !== null
    && movement.path
    && !world_events.isMisted(movement.origin, at)
    && !world_events.isMisted(movement.destination, at))
  const troops = visible.length > 0
    ? await repository.troop.listByMovementIds({ movement_ids: visible.map(movement => movement.id) })
    : []
  const codes_by_movement = new Map<string, { code: TroopCode, count: number }[]>()
  for (const troop of troops) {
    const list = codes_by_movement.get(troop.movement_id ?? '') ?? []
    list.push({
      code: troop.code,
      count: troop.count,
    })
    codes_by_movement.set(troop.movement_id ?? '', list)
  }
  const movements = visible.map((movement): TimedMovement => {
    const cells = decodePath(movement.path)
    const cumulative: number[] = [ 0 ]
    for (let index = 1; index < cells.length; index += 1) {
      const cell_index = cellIndexOf(cells[index])
      const factor = stepCostFactor(terrainAt(world.terrain[cell_index]), world.features[cell_index]) ?? 1
      const diagonal = cells[index].x !== cells[index - 1].x && cells[index].y !== cells[index - 1].y
      cumulative.push(cumulative[index - 1] + factor * BASE_STEP * (diagonal ? DIAGONAL_FACTOR : 1))
    }
    return {
      id: movement.id,
      player_id: movement.player_id,
      started_at: movement.started_at,
      arrive_at: movement.arrive_at as number,
      cells,
      cumulative,
      shade_only: FieldPostService.isShadeOnly(codes_by_movement.get(movement.id) ?? []),
    }
  })
  const post_cells = new Set(posts.filter(post => post.kind === 'reconnaissance').map(post => `${post.player_id}@${key(post.coordinates)}`))
  const stacks_by_owner_cell = new Map<string, { player_id: string, coordinates: Coordinates, troops: { code: TroopCode, count: number }[] }>()
  for (const troop of field_troops) {
    const stack_key = `${troop.player_id}@${key(troop.coordinates)}`
    const stack = stacks_by_owner_cell.get(stack_key) ?? {
      player_id: troop.player_id,
      coordinates: troop.coordinates,
      troops: [],
    }
    stack.troops.push({
      code: troop.code,
      count: troop.count,
    })
    stacks_by_owner_cell.set(stack_key, stack)
  }
  const stacks = [ ...stacks_by_owner_cell.entries() ].map(([
    stack_key,
    stack,
  ]): FieldStack => ({
    player_id: stack.player_id,
    coordinates: stack.coordinates,
    shade_only: FieldPostService.isShadeOnly(stack.troops),
    reconnaissance: post_cells.has(stack_key),
  }))
  return {
    at,
    movements,
    stacks,
  }
}

const getSnapshot = (at: number): Promise<WorldSnapshot> => {
  if (!snapshot || at - snapshot_at > SNAPSHOT_TTL_MS) {
    snapshot_at = at
    snapshot = loadSnapshot(at).catch((error: unknown) => {
      snapshot = null
      throw error
    })
  }
  return snapshot
}

/**
 * `GET /world/sightings` (slice 064 §7): other players' stationary stacks on En vue cells without a settlement, and
 * their movements in flight along the stretches the viewer's vision covers. The world's in-flight movements and
 * field stacks are read once per 5 s per process; each request intersects them with its vision. Ombre-only stacks
 * and missions stay hidden below Détection 5 (056).
 */
export class WorldSightingsQuery extends GenericQuery<WorldSightingsQueryRequest, WorldSightingsQueryResponse> {
  constructor() {
    super({ name: 'world:sightings:get' })
  }

  protected async get({ player_id }: WorldSightingsQueryRequest): Promise<WorldSightingsQueryResponse> {
    const at = now()
    const [
      viewer,
      world,
    ] = await Promise.all([
      Factory.getFogPort().viewer(player_id),
      getSnapshot(at),
    ])
    const sees_shades = viewer.detection_level >= SHADE_DETECTION_LEVEL
    const members = new Set(viewer.member_ids)
    // Own and allied troops have their own sources; only foreign troops are sighted.
    const foreign = (owner_id: string, shade_only: boolean) => !members.has(owner_id) && (sees_shades || !shade_only)
    const inView = (cell: Coordinates) => isInViewOf(viewer, cell)

    const stacks = world.stacks.filter(stack => foreign(stack.player_id, stack.shade_only) && inView(stack.coordinates))
    const movements = world.movements
      .filter(movement => foreign(movement.player_id, movement.shade_only))
      .map(movement => ({
        movement,
        stretches: visibleStretches({
          cells: movement.cells,
          cumulative: movement.cumulative,
          started_at: movement.started_at,
          arrive_at: movement.arrive_at,
          inView,
          now: at,
          lookahead_ms: SIGHTING_LOOKAHEAD_MS,
        }),
      }))
      .filter(entry => entry.stretches.length > 0)

    const owner_ids = [ ...new Set([
      player_id,
      ...stacks.map(stack => stack.player_id),
      ...movements.map(entry => entry.movement.player_id),
    ]) ]
    if (owner_ids.length === 1) {
      return {
        stacks: [],
        movements: [],
      }
    }
    const [
      players,
      tags,
    ] = await Promise.all([
      this.repository.player.listByIds(owner_ids),
      this.repository.alliance.listTagsByPlayerIds(owner_ids),
    ])
    const player_by_id = new Map(players.map(player => [
      player.id,
      player,
    ]))
    const tag_by_id = new Map(tags.map(entry => [
      entry.player_id,
      entry,
    ]))
    const self = player_by_id.get(player_id)
    const describe = (owner_id: string): { owner: SightingOwner, relation: Relation } | null => {
      const owner = player_by_id.get(owner_id)
      if (!owner || !self) {
        return null
      }
      const relation = WorldMarkerService.getRelation({
        viewer: {
          player_id,
          faction_code: self.faction_code,
          alliance_id: tag_by_id.get(player_id)?.alliance_id ?? null,
        },
        owner: {
          player_id: owner.id,
          faction_code: owner.faction_code,
          alliance_id: tag_by_id.get(owner.id)?.alliance_id ?? null,
          system_controlled: owner.system_controlled,
        },
      })
      return {
        owner: {
          player_id: owner.id,
          name: owner.name,
          faction_code: owner.faction_code,
          alliance_tag: tag_by_id.get(owner.id)?.tag ?? null,
        },
        relation: relation === 'mine' ? 'ally' : relation,
      }
    }

    return {
      stacks: stacks.flatMap((stack) => {
        const described = describe(stack.player_id)
        return described
          ? [
            {
              coordinates: stack.coordinates,
              ...described,
              reconnaissance: stack.reconnaissance,
            },
          ]
          : []
      }),
      movements: movements.flatMap(({
        movement,
        stretches,
      }) => {
        const described = describe(movement.player_id)
        return described
          ? [
            {
              id: movement.id,
              ...described,
              stretches,
            },
          ]
          : []
      }),
    }
  }
}

import { Factory } from '#adapter/factory'
import { ProductionService } from '#app/service/production'
import { createTripHome } from '#app/command/troop/movement/shared'
import { isFreeForPost } from '#app/command/troop/post/cell'
import {
  emitPostUpdated,
  nearestHome,
} from '#app/command/troop/post/shared'
import { writeWreckageStorage } from '#app/command/wreckage/storage'
import { listKnowledgeMembers } from '#app/query/world/knowledge'
import type { FieldPostEvent } from '#app/event-bus'
import type { TroopEntity } from '#core/troop/entity'
import type {
  FieldPostKind,
  FieldPostResume,
} from '#core/troop/post/constant'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostService } from '#core/troop/post/service'
import { TroopService } from '#core/troop/service'
import type { Coordinates } from '#core/world/value/coordinates'
import {
  NO_WRECKAGE,
  WreckageService,
} from '#core/wreckage/service'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'

const EMPTY_CARGO: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

/** Where troops stopping in the field ended up (slice 068 §3.2). */
interface FieldPlacement {
  joined: 'post' | 'garrison' | 'host'
  coordinates: Coordinates
  /** The post they joined or made; `null` in a garrison or at the host. */
  post: FieldPost | null
  /** A new post was made (stationing alert, vision). */
  created: boolean
  /** Cargo the settlement could not take: wreckage on the cell (plastic, mushroom, plasma); water is lost. */
  spilled: Resource
}

/** Writes `incoming` troops into the player's stationary troops of the cell, and deletes the rows merged away. */
export async function mergeIntoCell({
  player_id,
  cell_id,
  incoming,
}: {
  player_id: string
  cell_id: string
  incoming: TroopEntity[]
}): Promise<void> {
  const repository = Factory.getRepository()
  const stationary = (await repository.troop.listInCell({
    cell_id,
    player_id,
  })).filter(troop => troop.movement_id === null)
  const merged = TroopService.mergeTroopsInCell({
    movement_troops: incoming.filter(troop => troop.count > 0),
    destination_troops: stationary,
    cell_id,
  })
  const kept_ids = new Set(merged.map(troop => troop.id))
  await Promise.all([
    ...merged.map(troop => repository.troop.updateOne(troop, { upsert: true })),
    ...incoming.filter(troop => !kept_ids.has(troop.id)).map(troop => repository.troop.delete(troop.id)),
  ])
}

/**
 * Cargo into an own settlement's stock (§3.2 rule 1): a city takes everything its warehouses hold, an outpost
 * plastic, mushroom and plasma up to its warehouses. What stays becomes wreckage on the cell; water is lost.
 */
export async function depositCargo({
  player_id,
  cell_id,
  city_id,
  cargo,
  at,
}: {
  player_id: string
  cell_id: string
  city_id: string | null
  cargo: Resource
  at: number
}): Promise<Resource> {
  if (!FieldPostService.hasCargo(cargo)) {
    return { ...EMPTY_CARGO }
  }
  const repository = Factory.getRepository()
  const warehouses_capacity = city_id
    ? await ProductionService.getCityWarehousesCapacity({ city_id })
    : await ProductionService.getOutpostWarehousesCapacity({ player_id })
  let remaining: Resource = { ...cargo }
  try {
    const stock = await repository.resource_stock.getByCellId({ cell_id })
    const result = stock.depositUpToCapacity({
      resource: city_id ? cargo : {
        ...cargo,
        water: 0,
      },
      warehouses_capacity,
    })
    await repository.resource_stock.updateOne(result.stock)
    remaining = city_id ? result.remaining : {
      ...result.remaining,
      water: cargo.water,
    }
  } catch {
    // No stock on the cell: everything spills.
  }
  const spilled: Resource = {
    plastic: remaining.plastic,
    mushroom: remaining.mushroom,
    plasma: remaining.plasma,
    water: remaining.water,
  }
  const wreck = {
    plastic: spilled.plastic,
    mushroom: spilled.mushroom,
    plasma: spilled.plasma,
  }
  if (!WreckageService.isEmpty(wreck)) {
    const previous = await repository.cell_wreckage.getForUpdate({ cell_id })
    await writeWreckageStorage({
      cell_id,
      previous,
      amounts: WreckageService.add(previous ?? NO_WRECKAGE, wreck),
      at,
    })
  }
  return spilled
}

/** Saves the post, schedules its expiry and tells its owner (and, for a new post, the territory owner). */
async function publishPost({
  post,
  created,
  event,
  at,
  alert = true,
}: {
  post: FieldPost
  created: boolean
  event: FieldPostEvent
  at: number
  alert?: boolean
}): Promise<void> {
  await Factory.getRepository().field_post.save(post)
  await Factory.getJobQueue().scheduleFieldPostExpire({
    post_id: post.id,
    execute_at: post.expires_at,
  })
  emitPostUpdated({
    post,
    event,
    vision_changed: created,
    member_ids: created ? await listKnowledgeMembers(post.player_id) : [ post.player_id ],
  })
  if (created && alert) {
    await Factory.getTerritoryPort().onPostAppeared({
      post,
      at,
    })
  }
}

/**
 * Troops stopping in the field (§3.2), the first cell of `cells` where a rule applies, in the caller's transaction:
 * 1. an own city or outpost → the garrison, cargo into the stock;
 * 2. an own post → merged into it;
 * 3. a free cell → a new post of `kind`.
 * Otherwise the next cell (walking back along the cells already crossed). `host` is the allied city a recall left
 * (033): reaching it, the troops are stationed there again. `null` when no cell fits.
 */
export async function placeOnField({
  player_id,
  troops,
  cargo,
  resume,
  kind,
  cells,
  host = null,
  event,
  at,
}: {
  player_id: string
  /** The troops to place (a movement's rows, or rows already detached). */
  troops: TroopEntity[]
  cargo: Resource
  resume: FieldPostResume | null
  kind: FieldPostKind
  cells: Coordinates[]
  host?: Coordinates | null
  event: FieldPostEvent
  at: number
}): Promise<FieldPlacement | null> {
  const repository = Factory.getRepository()
  for (const coordinates of cells) {
    const cell = await repository.cell.getCell({ coordinates })
    const [
      city,
      outpost,
    ] = await Promise.all([
      repository.city.searchByCell({ cell_id: cell.id }),
      repository.outpost.searchByCell({ cell_id: cell.id }),
    ])
    if (city?.isOwnedBy(player_id) || outpost?.isOwnedBy(player_id)) {
      await mergeIntoCell({
        player_id,
        cell_id: cell.id,
        incoming: troops,
      })
      const spilled = await depositCargo({
        player_id,
        cell_id: cell.id,
        city_id: city?.isOwnedBy(player_id) ? city.id : null,
        cargo,
        at,
      })
      return {
        joined: 'garrison',
        coordinates,
        post: null,
        created: false,
        spilled,
      }
    }
    if (city && host && host.x === coordinates.x && host.y === coordinates.y) {
      // A recall halted before leaving its host (033): stationed there again, as before the recall.
      await mergeIntoCell({
        player_id,
        cell_id: cell.id,
        incoming: troops,
      })
      return {
        joined: 'host',
        coordinates,
        post: null,
        created: false,
        spilled: { ...EMPTY_CARGO },
      }
    }
    if (!await isFreeForPost({
      player_id,
      cell_id: cell.id,
    })) {
      continue
    }
    await mergeIntoCell({
      player_id,
      cell_id: cell.id,
      incoming: troops,
    })
    const existing = await repository.field_post.findOnCell({
      player_id,
      cell_id: cell.id,
    })
    const post = existing
      ? FieldPostService.merge(existing, {
        kind,
        cargo,
        resume,
        at,
      })
      : FieldPostService.create({
        id: id(),
        player_id,
        cell_id: cell.id,
        coordinates: cell.coordinates,
        at,
        kind,
        cargo,
        resume,
      })
    await publishPost({
      post,
      created: !existing,
      event: existing ? 'merged' : event,
      at,
    })
    return {
      joined: 'post',
      coordinates,
      post,
      created: !existing,
      spilled: { ...EMPTY_CARGO },
    }
  }
  return null
}

/**
 * `FieldPort.settleFieldStack` (§4.2): a player's stationary troops left on a field cell by a battle (024 occupation
 * survivors, an attack retreating to its post) join the player's post there, or become a `halt` post (slot counted
 * without check), or go home on a return trip when the cell is not free. Nothing on an own city or outpost.
 */
export async function settleFieldStack({
  player_id,
  coordinates,
  at,
}: {
  player_id: string
  coordinates: Coordinates
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  const cell = await repository.cell.getCell({ coordinates })
  const [
    city,
    outpost,
  ] = await Promise.all([
    repository.city.searchByCell({ cell_id: cell.id }),
    repository.outpost.searchByCell({ cell_id: cell.id }),
  ])
  if (city?.isOwnedBy(player_id) || outpost?.isOwnedBy(player_id)) {
    return
  }
  // Slice 070: an occupation garrison stays in the place it holds (an attack from it retreats into it).
  const departure = await Factory.getOccupationPort().departureRole({
    player_id,
    cell_id: cell.id,
  })
  if (departure === 'occupier' || departure === 'garrison_ally') {
    return
  }
  const stack = (await repository.troop.listInCell({
    cell_id: cell.id,
    player_id,
  })).filter(troop => troop.movement_id === null && troop.count > 0)
  if (stack.length === 0) {
    return
  }
  if (!city && !outpost && await isFreeForPost({
    player_id,
    cell_id: cell.id,
  })) {
    const existing = await repository.field_post.findOnCell({
      player_id,
      cell_id: cell.id,
    })
    const post = existing
      ? FieldPostService.merge(existing, {
        kind: 'halt',
        cargo: EMPTY_CARGO,
        resume: null,
        at,
      })
      : FieldPostService.create({
        id: id(),
        player_id,
        cell_id: cell.id,
        coordinates: cell.coordinates,
        at,
      })
    await publishPost({
      post,
      created: !existing,
      event: existing ? 'merged' : 'arrived',
      at,
    })
    return
  }
  const home = await nearestHome({
    player_id,
    from: coordinates,
  })
  if (!home) {
    return
  }
  await createTripHome({
    player_id,
    from: coordinates,
    home,
    troops: stack,
    start_at: at,
    schedule: 'always',
  })
}

/**
 * `ensureFieldPosts` support (§14): a silent `halt` post over a stack that has none (boot data step), no alert, no
 * event.
 */
export async function adoptFieldStack({
  player_id,
  cell_id,
  coordinates,
  at,
}: {
  player_id: string
  cell_id: string
  coordinates: Coordinates
  at: number
}): Promise<FieldPost> {
  const post = FieldPostService.create({
    id: id(),
    player_id,
    cell_id,
    coordinates,
    at,
  })
  await Factory.getRepository().field_post.save(post)
  await Factory.getJobQueue().scheduleFieldPostExpire({
    post_id: post.id,
    execute_at: post.expires_at,
  })
  return post
}

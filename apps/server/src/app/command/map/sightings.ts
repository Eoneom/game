import { Factory } from '#adapter/factory'
import type {
  MapSighting,
  ReportMapContact,
} from '#app/port/repository/map-knowledge'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import type { FactionCode } from '#core/faction/constant/code'
import type { OutpostType } from '#core/outpost/constant/type'
import { TechnologyCode } from '#core/technology/constant/code'
import {
  RECONNAISSANCE_VISION_RADIUS,
  SETTLEMENT_VISION_DETECTION_BONUS,
  CITY_VISION_RADIUS,
  settlementVisionRadius,
} from '#core/world/fog/constant'
import { isInWorld } from '#core/world/fog/knowledge'
import { discCells } from '#core/world/fog/vision'
import {
  type CitySize,
  WorldMarkerService,
} from '#core/world/marker'
import type { Coordinates } from '#core/world/value/coordinates'
import { WORLD_SIZE } from '#core/world/constant/size'
import { id } from '#shared/identification'

/** A city or outpost standing on a cell right now. */
interface SettlementSeen {
  kind: 'city' | 'outpost'
  settlement_id: string
  owner_player_id: string
  coordinates: Coordinates
  city_name: string | null
  city_size: CitySize | null
  outpost_type: OutpostType | null
}

const key = ({
  x, y
}: Coordinates): string => `${x}:${y}`

const clamp = (value: number): number => Math.max(1, Math.min(WORLD_SIZE, value))

const boundsOf = (cells: Coordinates[]) => ({
  min_x: clamp(Math.min(...cells.map(cell => cell.x))),
  max_x: clamp(Math.max(...cells.map(cell => cell.x))),
  min_y: clamp(Math.min(...cells.map(cell => cell.y))),
  max_y: clamp(Math.max(...cells.map(cell => cell.y))),
})

/** Every settlement on these cells, in two bounded reads and one size read. */
export async function listSettlementsOnCells(cells: Coordinates[]): Promise<SettlementSeen[]> {
  const inside = cells.filter(isInWorld)
  if (inside.length === 0) {
    return []
  }
  const repository = Factory.getRepository()
  const wanted = new Set(inside.map(key))
  const bounds = boundsOf(inside)
  const [
    cities,
    outposts,
  ] = await Promise.all([
    repository.city.listInBounds(bounds),
    repository.outpost.listInBounds(bounds),
  ])
  const on_cities = cities.filter(entry => wanted.has(key(entry.coordinates)))
  const on_outposts = outposts.filter(entry => wanted.has(key(entry.coordinates)))
  const levels = on_cities.length > 0
    ? await repository.building.sumLevelsByCityIds(on_cities.map(entry => entry.city.id))
    : []
  const total_by_city = new Map(levels.map(entry => [
    entry.city_id,
    entry.total,
  ]))
  return [
    ...on_cities.map((entry): SettlementSeen => ({
      kind: 'city',
      settlement_id: entry.city.id,
      owner_player_id: entry.city.player_id,
      coordinates: entry.coordinates,
      city_name: entry.city.name,
      city_size: WorldMarkerService.getCitySize(total_by_city.get(entry.city.id) ?? 0),
      outpost_type: null,
    })),
    ...on_outposts.map((entry): SettlementSeen => ({
      kind: 'outpost',
      settlement_id: entry.outpost.id,
      owner_player_id: entry.outpost.player_id,
      coordinates: entry.coordinates,
      city_name: null,
      city_size: null,
      outpost_type: entry.outpost.type,
    })),
  ]
}

const toSighting = (player_id: string, settlement: SettlementSeen, at: number): MapSighting => ({
  player_id,
  coordinates: settlement.coordinates,
  kind: settlement.kind,
  settlement_id: settlement.settlement_id,
  owner_player_id: settlement.owner_player_id,
  city_name: settlement.city_name,
  city_size: settlement.city_size,
  outpost_type: settlement.outpost_type,
  seen_at: at,
})

/**
 * Writes what the player sees on these cells now (slice 064 §4): their foreign settlements, the cells seen empty
 * lose their rows. Returns the settlements seen (own ones excluded).
 */
export async function refreshPlayerSightings({
  player_id,
  cells,
  at,
  settlements,
}: {
  player_id: string
  cells: Coordinates[]
  at: number
  /** Already read by the caller (several players watch the same cells). */
  settlements?: SettlementSeen[]
}): Promise<SettlementSeen[]> {
  const inside = cells.filter(isInWorld)
  if (inside.length === 0) {
    return []
  }
  const wanted = new Set(inside.map(key))
  const seen = (settlements ?? await listSettlementsOnCells(inside))
    .filter(settlement => settlement.owner_player_id !== player_id && wanted.has(key(settlement.coordinates)))
  await Factory.getRepository().map_knowledge.replaceSightingsAt({
    player_id,
    cells: inside,
    rows: seen.map(settlement => toSighting(player_id, settlement, at)),
  })
  return seen
}

/**
 * « Premier contact » (slice 064 §9): a `player_contact` row for every owner the player never saw; unless silent,
 * a `contact` report, the counter and a radio event each. Human viewers only.
 */
export async function recordContacts({
  player_id,
  settlements,
  at,
  silent,
}: {
  player_id: string
  settlements: SettlementSeen[]
  at: number
  silent: boolean
}): Promise<ReportMapContact[]> {
  const first_by_owner = new Map<string, SettlementSeen>()
  for (const settlement of settlements) {
    if (settlement.owner_player_id !== player_id && !first_by_owner.has(settlement.owner_player_id)) {
      first_by_owner.set(settlement.owner_player_id, settlement)
    }
  }
  if (first_by_owner.size === 0) {
    return []
  }
  const repository = Factory.getRepository()
  const inserted = await repository.map_knowledge.insertContacts([ ...first_by_owner.values() ].map(settlement => ({
    player_id,
    other_player_id: settlement.owner_player_id,
    first_seen_at: at,
    coordinates: settlement.coordinates,
  })))
  if (inserted.length === 0) {
    return []
  }
  const owners = await repository.player.listByIds(inserted.map(row => row.other_player_id))
  const owner_by_id = new Map(owners.map(owner => [
    owner.id,
    owner,
  ]))
  const contacts: ReportMapContact[] = []
  for (const row of inserted) {
    const owner = owner_by_id.get(row.other_player_id)
    const settlement = first_by_owner.get(row.other_player_id)
    if (!owner || !settlement) {
      continue
    }
    contacts.push({
      player_id: owner.id,
      name: owner.name,
      faction_code: owner.faction_code as FactionCode,
      kind: settlement.kind,
      x: settlement.coordinates.x,
      y: settlement.coordinates.y,
    })
    if (silent) {
      continue
    }
    const report = ReportEntity.create({
      id: id(),
      type: ReportType.CONTACT,
      was_read: false,
      troops: [],
      player_id,
      recorded_at: at,
      origin: settlement.coordinates,
      destination: settlement.coordinates,
    })
    await repository.report.create(report)
    await repository.map_knowledge.saveContactReport({
      report_id: report.id,
      contact: {
        other_player_id: owner.id,
        coordinates: settlement.coordinates,
        kind: settlement.kind,
        faction_code: owner.faction_code as FactionCode,
      },
    })
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldFirstContact, {
      player_id,
      report_id: report.id,
      other: {
        player_id: owner.id,
        name: owner.name,
        faction_code: owner.faction_code as FactionCode,
      },
      coordinates: settlement.coordinates,
    }))
  }
  if (!silent && contacts.length > 0) {
    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'first_contacts',
      delta: contacts.length,
    })
  }
  return contacts
}

/**
 * Vision lost (slice 064 §4): a reconnaissance left, an outpost was abandoned or a settlement captured; what the
 * disc showed at that moment stays as sightings for its former owner.
 */
export async function snapshotVision({
  player_id,
  center,
  radius,
  at,
}: {
  player_id: string
  center: Coordinates
  radius: number
  at: number
}): Promise<void> {
  const owner = await Factory.getRepository().player.get(player_id)
  if (owner.system_controlled) {
    return
  }
  await refreshPlayerSightings({
    player_id,
    cells: discCells(center, radius),
    at,
  })
}

/** Largest vision radius any source may have: the bounded search of `refreshSightingsAt`. */
const MAX_VISION_RADIUS = CITY_VISION_RADIUS + SETTLEMENT_VISION_DETECTION_BONUS

/**
 * A settlement appeared, changed hands or disappeared on the cell (slice 064 §4): every human player who has the cell
 * En vue through their own sources gets the change at once (allies read it through the union).
 */
export async function refreshSightingsAt({
  coordinates,
  at,
}: {
  coordinates: Coordinates
  at: number
}): Promise<string[]> {
  const repository = Factory.getRepository()
  const bounds = {
    min_x: clamp(coordinates.x - MAX_VISION_RADIUS),
    max_x: clamp(coordinates.x + MAX_VISION_RADIUS),
    min_y: clamp(coordinates.y - MAX_VISION_RADIUS),
    max_y: clamp(coordinates.y + MAX_VISION_RADIUS),
  }
  const [
    cities,
    outposts,
    posts,
  ] = await Promise.all([
    repository.city.listInBounds(bounds),
    repository.outpost.listInBounds(bounds),
    repository.field_post.listInBounds(bounds),
  ])
  const distance = (other: Coordinates) => Math.abs(other.x - coordinates.x) + Math.abs(other.y - coordinates.y)
  const candidates = new Map<string, { kind: 'city' | 'outpost' | 'reconnaissance', distance: number }[]>()
  const add = (player_id: string, kind: 'city' | 'outpost' | 'reconnaissance', at_cell: Coordinates) => {
    const list = candidates.get(player_id) ?? []
    list.push({
      kind,
      distance: distance(at_cell),
    })
    candidates.set(player_id, list)
  }
  cities.forEach(entry => add(entry.city.player_id, 'city', entry.coordinates))
  outposts.forEach(entry => add(entry.outpost.player_id, 'outpost', entry.coordinates))
  posts.filter(post => post.kind === 'reconnaissance').forEach(post => add(post.player_id, 'reconnaissance', post.coordinates))
  if (candidates.size === 0) {
    return []
  }
  const players = await repository.player.listByIds([ ...candidates.keys() ])
  const humans = players.filter(player => !player.system_controlled)
  const settlements = await listSettlementsOnCells([ coordinates ])
  const watchers: string[] = []
  for (const player of humans) {
    const sources = candidates.get(player.id) ?? []
    const needs_detection = sources.some(source => source.kind !== 'reconnaissance'
      && source.distance > settlementVisionRadius(source.kind, 0))
    const detection = needs_detection
      ? await repository.technology.getLevel({
        player_id: player.id,
        code: TechnologyCode.DETECTION,
      })
      : 0
    const sees = sources.some(source => source.distance <= (source.kind === 'reconnaissance'
      ? RECONNAISSANCE_VISION_RADIUS
      : settlementVisionRadius(source.kind, detection)))
    if (!sees) {
      continue
    }
    watchers.push(player.id)
    const seen = await refreshPlayerSightings({
      player_id: player.id,
      cells: [ coordinates ],
      at,
      settlements,
    })
    await recordContacts({
      player_id: player.id,
      settlements: seen,
      at,
      silent: false,
    })
  }
  return watchers
}

import { Factory } from '#app/factory'
import { worldEventScale } from '#app/command/world-event/shared'
import { ProductionService } from '#app/service/production'
import { CityError } from '#core/city/error'
import type { CityEntity } from '#core/city/entity'
import { OutpostType } from '#core/outpost/constant/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { scaleWorldEventMs } from '#core/world-event/calendar'
import {
  clearingCost,
  clearingEndsAt,
  clearingRadius,
  isCoveredSoon,
} from '#core/world-event/clearing'
import {
  isSeedableWorldEventCode,
  type SeedableWorldEventCode,
} from '#core/world-event/constant/code'
import {
  CLEARING_LEAD_MS,
  CLEARING_MAX_DURATION_MS,
  CLEARING_MAX_PER_PLAYER,
  CLEARING_RANGE,
} from '#core/world-event/constant/rules'
import {
  coverWindow,
  type CoverWindow,
  type DriftingRegion,
} from '#core/world-event/drift'
import { WorldEventError } from '#core/world-event/error'
import {
  driftingRegionOf,
  manhattan,
} from '#core/world-event/region'
import type {
  ClearingCost,
  WorldEventClearingRecord,
  WorldEventRecord,
} from '#core/world-event/type'
import type { ClearingRefusal } from '#core/world-event/view'
import type { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import type { Coordinates } from '#core/world/value/coordinates'

/** A city or permanent outpost of the player or an ally (slice 076 §5.2 check 4). */
export type ClearingCandidate = {
  kind: 'city' | 'outpost'
  id: string
  name: string | null
  coordinates: Coordinates
  owner_id: string
}

/** Everything both the Ensemencement and its options read once (slice 076 §5). */
export type ClearingContext = {
  event: WorldEventRecord & { code: SeedableWorldEventCode }
  region: DriftingRegion
  player_id: string
  meteorology_level: number
  radius: number
  launch_city: CityEntity
  launch_coordinates: Coordinates
  stock: ResourceStockEntity
  /** The player and the members of their current Alliance. */
  friendly_ids: Set<string>
  clearings: WorldEventClearingRecord[]
  remaining: number
  max_duration_ms: number
}

/** An evaluated target: its cover window, its cost, the Trouée's end if launched now and why it is refused. */
export type EvaluatedTarget = ClearingCandidate & {
  window: CoverWindow | null
  cost: ClearingCost
  ends_at: number | null
  reason: ClearingRefusal | null
}

/**
 * Loads the context of an Ensemencement from `city_id` on `event` (§5.2 checks 1–3): a storm or a mist announced or
 * active and not past its end, Météorologie ≥ 1, an own city not under an Occupation.
 */
export async function loadClearingContext({
  event,
  player_id,
  city_id,
  at,
}: {
  event: WorldEventRecord
  player_id: string
  city_id: string
  at: number
}): Promise<ClearingContext> {
  const repository = Factory.getRepository()
  const scale = worldEventScale()
  const region = driftingRegionOf(event, scale)
  if (!isSeedableWorldEventCode(event.code) || (event.status !== 'announced' && event.status !== 'active') || at >= event.ends_at || !region) {
    throw new Error(WorldEventError.CLEARING_WRONG_EVENT)
  }
  const meteorology_level = await repository.technology.getLevel({
    player_id,
    code: TechnologyCode.METEOROLOGY,
  })
  if (meteorology_level < 1) {
    throw new Error(WorldEventError.CLEARING_LOCKED)
  }
  const launch_city = await repository.city.get(city_id).catch(() => null)
  if (!launch_city || !launch_city.isOwnedBy(player_id)) {
    throw new Error(CityError.NOT_FOUND)
  }
  if (await Factory.getOccupationPort().openAt({
    kind: 'city',
    id: launch_city.id,
  })) {
    throw new Error(WorldEventError.CLEARING_CITY_OCCUPIED)
  }
  const [
    cell,
    stock,
    membership,
    clearings,
  ] = await Promise.all([
    repository.cell.getById(launch_city.cell_id),
    repository.resource_stock.getByCellId({ cell_id: launch_city.cell_id }),
    repository.alliance.findMembership(player_id),
    repository.world_event.listClearings([ event.id ]),
  ])
  const members = membership ? await repository.alliance.listMembers(membership.alliance_id) : []
  const open = clearings.filter(clearing => clearing.refunded_at === null)
  return {
    event: event as ClearingContext['event'],
    region,
    player_id,
    meteorology_level,
    radius: clearingRadius(meteorology_level),
    launch_city,
    launch_coordinates: cell.coordinates,
    stock,
    friendly_ids: new Set([
      player_id,
      ...members.map(member => member.player_id),
    ]),
    clearings: open,
    remaining: Math.max(0, CLEARING_MAX_PER_PLAYER - open.filter(clearing => clearing.player_id === player_id).length),
    max_duration_ms: scaleWorldEventMs(CLEARING_MAX_DURATION_MS, scale),
  }
}

/** The own and allied cities and permanent outposts within range of the launching city (§5.2 checks 4–5). */
export async function listClearingCandidates(context: ClearingContext): Promise<ClearingCandidate[]> {
  const repository = Factory.getRepository()
  const { x, y } = context.launch_coordinates
  const bounds = {
    min_x: x - CLEARING_RANGE,
    max_x: x + CLEARING_RANGE,
    min_y: y - CLEARING_RANGE,
    max_y: y + CLEARING_RANGE,
  }
  const [
    cities,
    outposts,
  ] = await Promise.all([
    repository.city.listInBounds(bounds),
    repository.outpost.listInBounds(bounds),
  ])
  const inRange = (coordinates: Coordinates) => manhattan(context.launch_coordinates, coordinates) <= CLEARING_RANGE
  return [
    ...cities
      .filter(entry => context.friendly_ids.has(entry.city.player_id) && inRange(entry.coordinates))
      .map(entry => ({
        kind: 'city' as const,
        id: entry.city.id,
        name: entry.city.name,
        coordinates: entry.coordinates,
        owner_id: entry.city.player_id,
      })),
    ...outposts
      .filter(entry => entry.outpost.type === OutpostType.PERMANENT && context.friendly_ids.has(entry.outpost.player_id) && inRange(entry.coordinates))
      .map(entry => ({
        kind: 'outpost' as const,
        id: entry.outpost.id,
        name: null,
        coordinates: entry.coordinates,
        owner_id: entry.outpost.player_id,
      })),
  ]
}

/**
 * One target of an Ensemencement (§5.2 check 4): the launching city, or a city or permanent outpost of the player or
 * of a member of their Alliance. Temporary camps and other players' places are refused; the range is checked apart.
 */
export async function findClearingCandidate(context: ClearingContext, target: { kind: string, id: string }): Promise<ClearingCandidate> {
  const repository = Factory.getRepository()
  if (target.kind === 'city') {
    const city = await repository.city.get(target.id).catch(() => null)
    if (city && context.friendly_ids.has(city.player_id)) {
      const cell = await repository.cell.getById(city.cell_id)
      return {
        kind: 'city',
        id: city.id,
        name: city.name,
        coordinates: cell.coordinates,
        owner_id: city.player_id,
      }
    }
  }
  if (target.kind === 'outpost') {
    const outpost = await repository.outpost.getById(target.id).catch(() => null)
    if (outpost && outpost.type === OutpostType.PERMANENT && context.friendly_ids.has(outpost.player_id)) {
      const cell = await repository.cell.getById(outpost.cell_id)
      return {
        kind: 'outpost',
        id: outpost.id,
        name: null,
        coordinates: cell.coordinates,
        owner_id: outpost.player_id,
      }
    }
  }
  throw new Error(WorldEventError.CLEARING_TARGET_INVALID)
}

/** One game hour of the target's base production (§5.3: world events ignored, ÷ the game time scale). */
async function hourlyBaseProduction(candidate: ClearingCandidate): Promise<{ plastic: number, mushroom: number, plasma: number }> {
  const per_second = candidate.kind === 'city'
    ? await ProductionService.getCityEarningsBySecond({
      city_id: candidate.id,
      player_id: candidate.owner_id,
      world_events: false,
    })
    : await ProductionService.getOutpostEarningsBySecond({
      outpost_id: candidate.id,
      world_events: false,
    })
  const factor = 3600 / worldEventScale()
  return {
    plastic: per_second.plastic * factor,
    mushroom: per_second.mushroom * factor,
    plasma: per_second.plasma * factor,
  }
}

const hasEnough = (stock: ResourceStockEntity, cost: ClearingCost): boolean => stock.plastic >= cost.plastic
  && stock.mushroom >= cost.mushroom
  && stock.plasma >= cost.plasma

/** The window, cost, end and refusal of a candidate (§5.2 checks 6–9, in that order). */
export async function evaluateClearingTarget(context: ClearingContext, candidate: ClearingCandidate, at: number): Promise<EvaluatedTarget> {
  const { event } = context
  const window = coverWindow(context.region, event.starts_at, event.ends_at, candidate.coordinates)
  const cost = clearingCost({
    hourly: await hourlyBaseProduction(candidate),
    code: event.code,
    meteorology_level: context.meteorology_level,
  })
  const covered = isCoveredSoon(window, at, scaleWorldEventMs(CLEARING_LEAD_MS, worldEventScale()))
  let reason: ClearingRefusal | null = null
  if (!covered) {
    reason = 'not-covered-yet'
  } else if (context.clearings.some(clearing => clearing.target_kind === candidate.kind && clearing.target_id === candidate.id)) {
    reason = 'exists'
  } else if (context.remaining <= 0) {
    reason = 'limit'
  } else if (!hasEnough(context.stock, cost)) {
    reason = 'not-enough-resources'
  }
  return {
    ...candidate,
    window,
    cost,
    ends_at: covered
      ? clearingEndsAt({
        window,
        now: at,
        max_duration_ms: context.max_duration_ms,
        event_ends_at: event.ends_at,
      })
      : null,
    reason,
  }
}

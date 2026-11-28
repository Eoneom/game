import { Factory } from '#adapter/factory'
import { gameHourlyProduction } from '#app/command/world-event/shared'
import { seededUnit } from '#core/world-event/calendar'
import {
  ACTIVE_PLAYER_WINDOW_MS,
  CARAVAN_FALLBACK_PRICES,
  CARAVAN_LOTS_PER_ACTIVE_PLAYER,
  CARAVAN_MAX_LOTS,
  CARAVAN_MEDIAN_WINDOW_MS,
  CARAVAN_MIN_TRADES,
  CARAVAN_PLAYER_CAP_MIN,
  CARAVAN_PLAYER_CAP_SHARE,
  CARAVAN_PRICE_MULTIPLIER,
  CARAVAN_REACH,
  CONVOY_MIN_SETTLEMENT_DISTANCE,
  CONVOY_PRODUCTION_HOURS,
} from '#core/world-event/constant/rules'
import {
  chebyshev,
  manhattan,
} from '#core/world-event/region'
import type { WorldEventRecord } from '#core/world-event/type'
import { ExchangeResource } from '#core/exchange/value/resource'
import type { FactionCode } from '#core/faction/constant/code'
import { playableFactionCodes } from '#core/faction/constant/playable'
import { isPassableTerrain } from '#core/world/constant/terrain'
import {
  isWaterTerrain,
  type Terrain,
} from '#core/world/value/terrain'
import type { Coordinates } from '#core/world/value/coordinates'
import {
  RELIC_CODES,
  type RelicCode,
} from '#core/journal/constant/arc'

const isRelicCode = (value: string): value is RelicCode => (RELIC_CODES as readonly string[]).includes(value)

type PlacementCell = { id: string, coordinates: Coordinates, terrain: Terrain, settled: boolean }

const median = (values: number[]): number => {
  const sorted = [ ...values ].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** Water per lot: `ceil(1.5 × median)` of the faction's trades over 7 days, or the fallback under 5 trades. */
export async function caravanPrice({
  faction_code,
  resource,
  at,
}: {
  faction_code: FactionCode
  resource: ExchangeResource
  at: number
}): Promise<number> {
  const prices = await Factory.getRepository().world_event.listTradePrices({
    faction_code,
    resource,
    since: at - CARAVAN_MEDIAN_WINDOW_MS,
  })
  if (prices.length < CARAVAN_MIN_TRADES) {
    return CARAVAN_FALLBACK_PRICES[resource]
  }
  return Math.ceil(CARAVAN_PRICE_MULTIPLIER * median(prices))
}

/** Demand: `min(3 000, 30 × active human players)` lots, per-player cap `max(10, 10 %)`. */
const caravanDemand = (active_players: number): { total_lots: number, player_cap: number } => {
  const total_lots = Math.min(CARAVAN_MAX_LOTS, CARAVAN_LOTS_PER_ACTIVE_PLAYER * active_players)
  return {
    total_lots,
    player_cap: Math.max(CARAVAN_PLAYER_CAP_MIN, Math.floor(total_lots * CARAVAN_PLAYER_CAP_SHARE)),
  }
}

const RESOURCES = [
  ExchangeResource.PLASTIC,
  ExchangeResource.MUSHROOM,
  ExchangeResource.PLASMA,
]

/** The caravan's resource, seeded, unless an admin chose one. */
const caravanResource = (seed: string): ExchangeResource => RESOURCES[Math.floor(seededUnit(`resource:${seed}`) * RESOURCES.length)]

/** Passable land without a city or outpost (slice 055: no water, no peak, no drowned city). */
const isEmptyLand = (cell: PlacementCell): boolean => !cell.settled && isPassableTerrain(cell.terrain) && !isWaterTerrain(cell.terrain)

/** An empty land cell maximising the human cities within 20 cells (seeded tie-break). */
async function pickCaravanCell(seed: string): Promise<Coordinates | null> {
  const repository = Factory.getRepository()
  const [
    cells,
    settlements,
  ] = await Promise.all([
    repository.world_event.listCellsForPlacement(),
    repository.world_event.listHumanSettlements(),
  ])
  const cities = settlements.filter(settlement => settlement.kind === 'city').map(settlement => settlement.coordinates)
  let best: { cell: Coordinates, score: number } | null = null
  for (const cell of cells) {
    if (!isEmptyLand(cell)) {
      continue
    }
    const score = cities.filter(city => manhattan(city, cell.coordinates) <= CARAVAN_REACH).length
      + seededUnit(`${seed}:${cell.coordinates.x}:${cell.coordinates.y}`)
    if (!best || score > best.score) {
      best = {
        cell: cell.coordinates,
        score,
      }
    }
  }
  return best?.cell ?? null
}

/** Announcement of a caravan: point, resource, prices per playable faction and demand are fixed now. */
export async function announceCaravan({
  event,
  at,
}: {
  event: WorldEventRecord
  at: number
}): Promise<WorldEventRecord> {
  if (event.params.prices && event.params.total_lots !== undefined && event.point) {
    return event
  }
  const resource = event.params.resource ?? caravanResource(event.id)
  const point = event.point ?? await pickCaravanCell(event.id)
  const prices: Partial<Record<FactionCode, number>> = {}
  for (const faction_code of playableFactionCodes()) {
    prices[faction_code] = await caravanPrice({
      faction_code,
      resource,
      at,
    })
  }
  const active = await Factory.getRepository().world_event.listActiveHumanIds(at - ACTIVE_PLAYER_WINDOW_MS)
  return {
    ...event,
    point,
    params: {
      ...event.params,
      resource,
      prices,
      ...caravanDemand(active.length),
    },
    state: {
      ...event.state,
      sold_lots: event.state.sold_lots ?? 0,
    },
  }
}

/** An empty land cell not within 3 cells of a settlement and without wreckage (seeded). */
async function pickConvoyCell(seed: string): Promise<{ id: string, coordinates: Coordinates } | null> {
  const repository = Factory.getRepository()
  const cells = await repository.world_event.listCellsForPlacement()
  const settled = cells.filter(cell => cell.settled).map(cell => cell.coordinates)
  const candidates = cells
    .filter(cell => isEmptyLand(cell) && !settled.some(other => chebyshev(other, cell.coordinates) <= CONVOY_MIN_SETTLEMENT_DISTANCE))
    .map(cell => ({
      cell,
      order: seededUnit(`${seed}:${cell.id}`),
    }))
    .sort((a, b) => a.order - b.order)
    .slice(0, 50)
    .map(({ cell }) => cell)
  if (candidates.length === 0) {
    return null
  }
  const taken = new Set((await repository.cell_wreckage.listByCellIds({ cell_ids: candidates.map(cell => cell.id) })).map(row => row.cell_id))
  const free = candidates.find(cell => !taken.has(cell.id))
  return free
    ? {
      id: free.id,
      coordinates: free.coordinates,
    }
    : null
}

/** Stash per resource: median base hourly production of active human players × 6 (no water). */
async function convoyStash(at: number): Promise<{ plastic: number, mushroom: number, plasma: number }> {
  const active = await Factory.getRepository().world_event.listActiveHumanIds(at - ACTIVE_PLAYER_WINDOW_MS)
  const productions = await Promise.all(active.map(player_id => gameHourlyProduction(player_id)))
  const of = (key: 'plastic' | 'mushroom' | 'plasma') => productions.length === 0
    ? 0
    : Math.round(median(productions.map(production => production[key])) * CONVOY_PRODUCTION_HOURS)
  return {
    plastic: Math.max(500, of('plastic')),
    mushroom: Math.max(500, of('mushroom')),
    plasma: Math.max(50, of('plasma')),
  }
}

/** Start of a « Convoi écrasé »: the point (when not chosen yet) and the visible stash of slice 048. */
export async function startConvoy({
  event,
  at,
}: {
  event: WorldEventRecord
  at: number
}): Promise<WorldEventRecord> {
  const repository = Factory.getRepository()
  let target: { id: string, coordinates: Coordinates } | null = null
  if (event.point) {
    const cell = await repository.cell.getCell({ coordinates: event.point })
    const existing = await repository.cell_wreckage.listByCellIds({ cell_ids: [ cell.id ] })
    target = existing.length === 0 ? {
      id: cell.id,
      coordinates: cell.coordinates,
    } : null
  }
  target ??= await pickConvoyCell(event.id)
  if (!target) {
    Factory.getLogger('app:command:world-event').warn('no cell for the crashed convoy', { world_event_id: event.id })
    await repository.world_event.transition({
      id: event.id,
      from: [ 'active' ],
      to: 'cancelled',
      finished_at: at,
    })
    return {
      ...event,
      status: 'cancelled',
      finished_at: at,
    }
  }
  const stash = await convoyStash(at)
  await repository.cell_wreckage.createVisible({
    cell_id: target.id,
    world_event_id: event.id,
    amounts: stash,
  })
  return {
    ...event,
    point: target.coordinates,
    state: {
      ...event.state,
      stash: {
        ...stash,
        water: 0,
      },
    },
  }
}

/** End or cancel of a convoy: the visible row and the cell's knowledge records go. */
export async function endConvoy({ event }: { event: WorldEventRecord }): Promise<void> {
  await Factory.getRepository().cell_wreckage.deleteByWorldEvent({ world_event_id: event.id })
}

/** An empty land cell near human settlements for a « Résurgence » (slice 050 moves it to the nearest free cell). */
async function pickRelicCell(seed: string): Promise<Coordinates | null> {
  const repository = Factory.getRepository()
  const [
    cells,
    settlements,
  ] = await Promise.all([
    repository.world_event.listCellsForPlacement(),
    repository.world_event.listHumanSettlements(),
  ])
  const near = cells.filter(cell => isEmptyLand(cell)
    && (settlements.length === 0 || settlements.some(settlement => manhattan(settlement.coordinates, cell.coordinates) <= CARAVAN_REACH)))
  if (near.length === 0) {
    return null
  }
  return near[Math.floor(seededUnit(`relic:${seed}`) * near.length)].coordinates
}

/** Start of a « Résurgence »: slice 050 creates the surfacing site; without a candidate or a cell the event ends. */
export async function startRelicSurfacing({
  event,
  at,
}: {
  event: WorldEventRecord
  at: number
}): Promise<WorldEventRecord> {
  const repository = Factory.getRepository()
  const relic_world = Factory.getRelicWorldPort()
  const planned = event.state.relic_code
  const relic_code = planned && isRelicCode(planned) ? planned : await relic_world.pickSurfacingCandidate()
  const cell = relic_code ? event.point ?? await pickRelicCell(event.id) : null
  const site = relic_code && cell
    ? await relic_world.surfaceSite({
      relic_code,
      cell,
      world_event_id: event.id,
      expires_at: event.ends_at,
      at,
    })
    : null
  if (!site) {
    Factory.getLogger('app:command:world-event').warn('no surfacing site', {
      world_event_id: event.id,
      relic_code,
    })
    await repository.world_event.transition({
      id: event.id,
      from: [ 'active' ],
      to: 'cancelled',
      finished_at: at,
    })
    return {
      ...event,
      status: 'cancelled',
      finished_at: at,
    }
  }
  return {
    ...event,
    point: site.coordinates,
    state: {
      ...event.state,
      relic_code: site.relic_code ?? relic_code ?? undefined,
    },
  }
}

/** End without a winner, or cancel: slice 050 deletes the site, the copy stays unclaimed. */
export async function endRelicSurfacing({
  event,
  at,
}: {
  event: WorldEventRecord
  at: number
}): Promise<void> {
  await Factory.getRelicWorldPort().endSurfacing({
    world_event_id: event.id,
    at,
  })
}

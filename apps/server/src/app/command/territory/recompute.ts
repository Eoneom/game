import { Factory } from '#adapter/factory'
import { territoryKey } from '#app/port/territory'
import { rescheduleTerritoryPassages } from '#app/command/territory/passage'
import { alertPostsOnClaimedCells } from '#app/command/territory/post-alert'
import { AppEvent } from '#core/events'
import {
  MAX_TERRITORY_RADIUS,
  TerritoryService,
  territoryRadius,
} from '#core/territory/service'
import type {
  TerritoryCell,
  TerritoryLocationKind,
} from '#core/territory/type'
import { WORLD_SIZE } from '#core/world/constant/size'
import { discCells } from '#core/world/fog/vision'
import type { Coordinates } from '#core/world/value/coordinates'

type Bounds = { min_x: number, max_x: number, min_y: number, max_y: number }

const clamp = (value: number): number => Math.min(WORLD_SIZE, Math.max(1, value))

const squareAround = (seat: Coordinates, radius: number): Bounds => ({
  min_x: clamp(seat.x - radius),
  max_x: clamp(seat.x + radius),
  min_y: clamp(seat.y - radius),
  max_y: clamp(seat.y + radius),
})

/**
 * After the commit of a territory change (§1): `world:territory-updated` with the bounds, then the in-flight hostile
 * movements meeting the changed cells get their passage jobs. Errors are logged: the change is committed.
 */
function afterTerritoryChange({
  bounds,
  changed,
  at,
}: {
  bounds: Bounds
  changed: Coordinates[]
  at: number
}): void {
  Factory.afterCommit(() => {
    Factory.getEventBus().emit(AppEvent.WorldTerritoryUpdated, bounds)
    if (changed.length === 0) {
      return
    }
    rescheduleTerritoryPassages({
      cells: changed,
      at,
    }).catch((err: unknown) => {
      Factory.getLogger('app:command:territory').error('passage reschedule failed', { err })
    })
  })
}

/**
 * `territory_peak` (slice 052): raised to each player's current territory size when it exceeds the stored value, so
 * it never drops. System players are ignored by the recorder.
 */
export async function raiseTerritoryPeaks(player_ids: string[]): Promise<void> {
  const repository = Factory.getRepository()
  const unique = [ ...new Set(player_ids) ]
  if (unique.length === 0) {
    return
  }
  const sizes = await repository.territory.countByPlayers(unique)
  for (const player_id of unique) {
    const size = sizes.get(player_id) ?? 0
    if (size <= 0) {
      continue
    }
    const counters = await repository.player_counter.listByPlayer({ player_id })
    const stored = Number(counters.territory_peak ?? 0)
    if (size > stored) {
      await Factory.getObjectiveRecorder().count({
        player_id,
        counter: 'territory_peak',
        delta: size - stored,
      })
    }
  }
}

/**
 * `recomputeTerritory` (§1): the cells within `radius` of the seat get their owner again from the settlements that
 * can cover them (cities within 3, permanent outposts within 1), in the caller's transaction and under the territory
 * lock. Returns the cells whose owner changed.
 */
export async function recomputeTerritory({
  seat,
  radius,
  at,
}: {
  seat: Coordinates
  radius: number
  at: number
}): Promise<Coordinates[]> {
  const repository = Factory.getRepository()
  await repository.territory.lock()
  const cells = discCells(seat, radius)
  const [
    claimants,
    before,
  ] = await Promise.all([
    repository.territory.listClaimants(squareAround(seat, radius + MAX_TERRITORY_RADIUS)),
    repository.territory.listCellsAt(cells),
  ])
  const rows = TerritoryService.claimsOf(cells, claimants)
  await repository.territory.replaceCells({
    cells,
    rows,
  })

  const owner_before = new Map(before.map(row => [
    territoryKey(row),
    row.player_id,
  ]))
  const owner_after = new Map<string, TerritoryCell>(rows.map(row => [
    territoryKey(row),
    row,
  ]))
  const changed = cells.filter(cell => owner_before.get(territoryKey(cell)) !== owner_after.get(territoryKey(cell))?.player_id)
  await raiseTerritoryPeaks(rows.map(row => row.player_id))
  // Slice 068 §4.4: posts already standing on newly claimed cells alert their new owner.
  await alertPostsOnClaimedCells({
    cells: changed.filter(cell => owner_after.has(territoryKey(cell))),
    previous: owner_before,
    at,
  })
  afterTerritoryChange({
    bounds: squareAround(seat, radius),
    changed,
    at,
  })
  return changed
}

/** A capture (024): the settlement's rows go to the new owner with their claim time; nothing else moves. */
export async function transferTerritory({
  kind,
  location_id,
  player_id,
  seat,
  at,
}: {
  kind: TerritoryLocationKind
  location_id: string
  player_id: string
  seat: Coordinates
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  await repository.territory.lock()
  const moved = await repository.territory.reassignLocation({
    location_kind: kind,
    location_id,
    player_id,
  })
  if (moved === 0) {
    return
  }
  await raiseTerritoryPeaks([ player_id ])
  const radius = territoryRadius(kind)
  afterTerritoryChange({
    bounds: squareAround(seat, radius),
    changed: discCells(seat, radius),
    at,
  })
}

import { TERRITORY_RADIUS } from '#core/territory/constant'
import type {
  TerritoryCell,
  TerritoryClaimant,
  TerritoryLocationKind,
} from '#core/territory/type'
import { discCells } from '#core/world/fog/vision'
import type { Coordinates } from '#core/world/value/coordinates'

const manhattan = (left: Coordinates, right: Coordinates): number => Math.abs(left.x - right.x) + Math.abs(left.y - right.y)

const cellKey = ({
  x, y,
}: Coordinates): string => `${x}:${y}`

/** Claim radius of a city or a permanent outpost (temporary camps never take part). */
export const territoryRadius = (kind: TerritoryLocationKind): number => kind === 'city'
  ? TERRITORY_RADIUS.city
  : TERRITORY_RADIUS.permanent_outpost

/** The largest claim radius: a cell can only be covered by settlements this close. */
export const MAX_TERRITORY_RADIUS = Math.max(TERRITORY_RADIUS.city, TERRITORY_RADIUS.permanent_outpost)

/**
 * Territory rules of slice 065: Manhattan discs around cities (3) and permanent outposts (1), clipped to the world,
 * terrain ignored. The owner of a cell is a pure function of the settlements around it, so the table can always be
 * rebuilt and gives the same rows.
 */
export class TerritoryService {
  /** The full shape a settlement covers, its seat first. */
  static claimCells(seat: Coordinates, kind: TerritoryLocationKind): Coordinates[] {
    return discCells(seat, territoryRadius(kind))
  }

  static covers(claimant: TerritoryClaimant, cell: Coordinates): boolean {
    return manhattan(claimant.seat, cell) <= territoryRadius(claimant.kind)
  }

  /**
   * Who owns a cell (§1): the settlement standing on it; otherwise the covering settlement with the earliest claim,
   * then the shortest distance to its seat, then a city before an outpost, then the smallest id; `null` when free.
   */
  static claimantOf(cell: Coordinates, claimants: readonly TerritoryClaimant[]): TerritoryClaimant | null {
    let best: TerritoryClaimant | null = null
    for (const claimant of claimants) {
      if (claimant.seat.x === cell.x && claimant.seat.y === cell.y) {
        return claimant
      }
      if (!TerritoryService.covers(claimant, cell)) {
        continue
      }
      if (!best || TerritoryService.compare(cell, claimant, best) < 0) {
        best = claimant
      }
    }
    return best
  }

  /** The rows of these cells under the rule (free cells give no row). */
  static claimsOf(cells: readonly Coordinates[], claimants: readonly TerritoryClaimant[]): TerritoryCell[] {
    const seen = new Set<string>()
    const rows: TerritoryCell[] = []
    for (const cell of cells) {
      const key = cellKey(cell)
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      const claimant = TerritoryService.claimantOf(cell, claimants)
      if (claimant) {
        rows.push(TerritoryService.toRow(cell, claimant))
      }
    }
    return rows
  }

  /** Every claimed cell of the world from the settlements alone (`rebuildTerritory`). */
  static rebuild(claimants: readonly TerritoryClaimant[]): TerritoryCell[] {
    const cells = claimants.flatMap(claimant => TerritoryService.claimCells(claimant.seat, claimant.kind))
    // Only the settlements near each cell matter: index them by cell to keep the pass linear.
    const near = new Map<string, TerritoryClaimant[]>()
    for (const claimant of claimants) {
      for (const cell of TerritoryService.claimCells(claimant.seat, claimant.kind)) {
        const key = cellKey(cell)
        const list = near.get(key)
        if (list) {
          list.push(claimant)
        } else {
          near.set(key, [ claimant ])
        }
      }
    }
    const rows: TerritoryCell[] = []
    const seen = new Set<string>()
    for (const cell of cells) {
      const key = cellKey(cell)
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      const claimant = TerritoryService.claimantOf(cell, near.get(key) ?? [])
      if (claimant) {
        rows.push(TerritoryService.toRow(cell, claimant))
      }
    }
    return rows
  }

  /**
   * Index (≥ `from_index` ≥ 1, the origin excluded) of the first path cell each owner claims. `ownerAt` answers the
   * owner of a cell or `null`. Only cells on the path count: a diagonal step grazing a corner is not a crossing.
   */
  static firstCrossings(path: readonly Coordinates[], ownerAt: (cell: Coordinates) => string | null, from_index = 1): Map<string, number> {
    const first = new Map<string, number>()
    for (let index = Math.max(1, from_index); index < path.length; index++) {
      const owner = ownerAt(path[index])
      if (owner !== null && !first.has(owner)) {
        first.set(owner, index)
      }
    }
    return first
  }

  /**
   * When a movement reaches path cell `index` (§4): its duration spread along the path in proportion to the summed
   * step costs (`cumulative[i]`, 0 at the origin).
   */
  static timeAt({
    started_at,
    arrive_at,
    cumulative,
    index,
  }: {
    started_at: number
    arrive_at: number
    cumulative: readonly number[]
    index: number
  }): number {
    const total = cumulative[cumulative.length - 1] ?? 0
    if (total <= 0) {
      return arrive_at
    }
    const reached = cumulative[Math.min(Math.max(index, 0), cumulative.length - 1)] ?? total
    return Math.round(started_at + (arrive_at - started_at) * reached / total)
  }

  /** The path cell a movement stands on at `at`: the last one it has reached. */
  static indexAt({
    started_at,
    arrive_at,
    cumulative,
    at,
  }: {
    started_at: number
    arrive_at: number
    cumulative: readonly number[]
    at: number
  }): number {
    let current = 0
    for (let index = 0; index < cumulative.length; index++) {
      if (TerritoryService.timeAt({
        started_at,
        arrive_at,
        cumulative,
        index,
      }) <= at) {
        current = index
      } else {
        break
      }
    }
    return current
  }

  private static compare(cell: Coordinates, left: TerritoryClaimant, right: TerritoryClaimant): number {
    return left.claimed_since - right.claimed_since
      || manhattan(left.seat, cell) - manhattan(right.seat, cell)
      || (left.kind === right.kind ? 0 : left.kind === 'city' ? -1 : 1)
      || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  }

  private static toRow(cell: Coordinates, claimant: TerritoryClaimant): TerritoryCell {
    return {
      x: cell.x,
      y: cell.y,
      player_id: claimant.player_id,
      location_kind: claimant.kind,
      location_id: claimant.id,
      claimed_at: claimant.claimed_since,
    }
  }
}

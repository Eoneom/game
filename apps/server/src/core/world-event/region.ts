import { WORLD_SIZE } from '#core/world/constant/size'
import type { Coordinates } from '#core/world/value/coordinates'
import { seededUnit } from '#core/world-event/calendar'
import {
  REGION_MAX_RADIUS,
  REGION_MIN_HUMAN_SETTLEMENTS,
  REGION_MIN_RADIUS,
} from '#core/world-event/constant/rules'
import type { WorldEventRegion } from '#core/world-event/type'
import { REGION_EXTENT_FACTOR, regionShapeContains } from '#core/world-event/region-shape'

export const chebyshev = (a: Coordinates, b: Coordinates): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

export const manhattan = (a: Coordinates, b: Coordinates): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** The region's organic outline (`region-shape.ts`, clipped to the world) contains the cell. */
export const regionContains = (region: WorldEventRegion, cell: Coordinates): boolean => cell.x >= 1 && cell.y >= 1 && cell.x <= WORLD_SIZE && cell.y <= WORLD_SIZE && regionShapeContains(region, cell)

/**
 * Two regions may overlap unless their centres are farther apart than both outlines can reach (`REGION_EXTENT_FACTOR`):
 * a conservative test, so two regions never share a cell.
 */
export const regionsOverlap = (a: WorldEventRegion, b: WorldEventRegion): boolean =>
  Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y) <= (a.radius + b.radius) * REGION_EXTENT_FACTOR

/** Radius 13–20, seeded (5–8 before the larger map of slice 055). */
export const seededRadius = (seed: string): number => REGION_MIN_RADIUS + Math.floor(seededUnit(`radius:${seed}`) * (REGION_MAX_RADIUS - REGION_MIN_RADIUS + 1))

/**
 * Centre of a new region: a cell with at least 3 human settlements within the radius, not overlapping `taken`,
 * preferring the cells farther from `recent` centres (so events spread over time). On a world where no cell gathers
 * 3 settlements (a handful of players), the best cell covering at least one settlement is used instead. Seeded
 * tie-break; `null` when no cell covers a settlement. Regions skip water: the centre is never a water cell (slice 055).
 */
export const pickRegionCenter = ({
  radius,
  settlements,
  taken,
  recent,
  seed,
  isLand = () => true,
}: {
  radius: number
  /** Human cities and outposts. */
  settlements: Coordinates[]
  /** Regions announced or active over the same window. */
  taken: WorldEventRegion[]
  /** Centres of recent environmental events. */
  recent: Coordinates[]
  seed: string
  /** False on water cells (sea, lakes, drowned cities). */
  isLand?: (cell: Coordinates) => boolean
}): Coordinates | null => {
  // A settlement is inside a region only within the outline's reach, so centres farther than that never cover one.
  const reach = Math.ceil(radius * REGION_EXTENT_FACTOR)
  const candidates = new Map<string, Coordinates>()
  for (const settlement of settlements) {
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const x = settlement.x + dx
        const y = settlement.y + dy
        if (x < 1 || y < 1 || x > WORLD_SIZE || y > WORLD_SIZE || !isLand({
          x,
          y,
        })) {
          continue
        }
        candidates.set(`${x}:${y}`, {
          x,
          y,
        })
      }
    }
  }
  let best: { center: Coordinates, score: number, enough: boolean } | null = null
  for (const center of candidates.values()) {
    const region = {
      center,
      radius,
    }
    if (taken.some(other => regionsOverlap(region, other))) {
      continue
    }
    const inside = settlements.filter(settlement => regionShapeContains(region, settlement)).length
    if (inside === 0) {
      continue
    }
    const enough = inside >= REGION_MIN_HUMAN_SETTLEMENTS
    const spread = recent.length === 0 ? WORLD_SIZE : Math.min(...recent.map(other => chebyshev(center, other)))
    const score = Math.min(spread, 3 * radius) * 10 + inside + seededUnit(`${seed}:${center.x}:${center.y}`)
    if (!best || (enough && !best.enough) || (enough === best.enough && score > best.score)) {
      best = {
        center,
        score,
        enough,
      }
    }
  }
  return best?.center ?? null
}

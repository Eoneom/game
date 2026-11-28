import {
  DRY_RIVERBED_COST,
  RIVER_CROSSING_COST,
  ROAD_COST,
  TERRAIN_COST,
} from '#core/world/constant/terrain'
import {
  Feature,
  hasFeature,
} from '#core/world/value/feature'
import type { Terrain } from '#core/world/value/terrain'

/**
 * Cost factor of stepping onto a cell (slice 055 §4), before `BASE_STEP` and the diagonal factor; `null` when the
 * cell is impassable. A road makes any passable cell cost 0.5; a dry riverbed 0.8; a river without bridge, dam nor
 * road doubles the terrain cost.
 */
export const stepCostFactor = (terrain: Terrain, features: number): number | null => {
  const base = TERRAIN_COST[terrain]
  if (base === null) {
    return null
  }
  if (hasFeature(features, Feature.ROAD)) {
    return ROAD_COST
  }
  if (hasFeature(features, Feature.DRY_RIVERBED)) {
    return DRY_RIVERBED_COST
  }
  const crossing = hasFeature(features, Feature.RIVER) && !hasFeature(features, Feature.BRIDGE) && !hasFeature(features, Feature.DAM)
  return crossing ? base * RIVER_CROSSING_COST : base
}

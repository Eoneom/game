import { Factory } from '#adapter/factory'
import { WorldCellCache } from '#app/query/world/world-cells'
import {
  siteSpawnPerRun,
  siteTargetCount,
} from '#core/site/constant/rules'
import { isWaterTerrain } from '#core/world/value/terrain'

/** Public site target and refill pace of this world, from its land cells (slice 055 §9). */
export async function publicSiteTarget(): Promise<{ target: number, per_run: number }> {
  const { cells } = await WorldCellCache.get(Factory.getRepository())
  const land = cells.reduce((count, cell) => count + (isWaterTerrain(cell.terrain) ? 0 : 1), 0)
  const target = siteTargetCount(land)
  return {
    target,
    per_run: siteSpawnPerRun(target),
  }
}

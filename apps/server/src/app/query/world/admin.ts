import { Factory } from '#adapter/factory'
import { WorldCellCache } from '#app/query/world/world-cells'
import {
  measureWorld,
  type WorldProportions,
} from '#core/world/generation/generator'
import { WORLD_SIZE } from '#core/world/constant/size'

interface AdminWorldView {
  seed: number | null
  size: number
  generator_version: number | null
  generated_at: number | null
  proportions: WorldProportions
}

/** Admin world page (slices 021 / 055): the stored seed and version, and the proportions of the live world. */
export async function getAdminWorld(): Promise<AdminWorldView> {
  const world = await WorldCellCache.get(Factory.getRepository())
  return {
    seed: world.info?.seed ?? null,
    size: WORLD_SIZE,
    generator_version: world.info?.generator_version ?? null,
    generated_at: world.info?.generated_at ?? null,
    proportions: measureWorld({
      size: WORLD_SIZE,
      terrain: world.terrain,
      features: world.features,
    }),
  }
}

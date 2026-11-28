import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { WorldError } from '#core/world/error'
import { WORLD_SIZE } from '#core/world/constant/size'
import { CellEntity } from '#core/world/cell/entity'
import {
  type GeneratedWorld,
  WorldGenerator,
} from '#core/world/generation/generator'
import { terrainAt } from '#core/world/value/terrain'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { id } from '#shared/identification'
import { now } from '#shared/time'

/** `WORLD_SEED` when set to an integer, else a random seed (slice 055 §3 « Configuration »). */
export const resolveWorldSeed = (value: string | undefined, random: () => number = Math.random): number => {
  const parsed = value === undefined || value.trim() === '' ? NaN : Number(value)
  if (Number.isInteger(parsed)) {
    return parsed | 0
  }
  return Math.floor(random() * 2 ** 31)
}

/** The cell entities of a generation, row-major from (1, 1). */
export const worldCells = (world: GeneratedWorld): CellEntity[] => {
  const cells: CellEntity[] = new Array(world.size * world.size)
  for (let index = 0; index < cells.length; index += 1) {
    cells[index] = CellEntity.create({
      id: id(),
      coordinates: {
        x: (index % world.size) + 1,
        y: Math.floor(index / world.size) + 1,
      },
      terrain: terrainAt(world.terrain[index]),
      altitude: world.altitude[index],
      features: world.features[index],
      resource_coefficient: {
        plastic: world.plastic[index],
        mushroom: world.mushroom[index],
        plasma: 1,
        water: world.water[index],
      },
      solar_coefficient: world.solar[index],
    })
  }
  return cells
}

/**
 * First boot (slices 005 / 055): generates the continent from `WORLD_SEED` (random when unset), stores the `world` row,
 * the 160 000 cells and their resource stocks in batches. Throws `world:already-exists` once cells exist.
 */
export async function generateWorld({ seed }: { seed?: number } = {}): Promise<void> {
  return runCommand('world:generate', async () => {
    const repository = Factory.getRepository()
    const logger = Factory.getLogger('app:command:world:generate')

    const is_world_initialized = await repository.cell.isInitialized()
    if (is_world_initialized) {
      throw new Error(WorldError.ALREADY_EXISTS)
    }

    const started = Date.now()
    const world_seed = seed ?? resolveWorldSeed(process.env.WORLD_SEED)
    const world = WorldGenerator.generate({
      seed: world_seed,
      size: WORLD_SIZE,
    })
    const generated = Date.now()
    const cells = worldCells(world)
    const gather_at = now()
    await repository.world.create({
      seed: world.seed,
      size: world.size,
      generator_version: world.generator_version,
      generated_at: gather_at,
    })
    await repository.cell.createMany(cells)
    await repository.resource_stock.createMany(cells.map(cell => ResourceStockEntity.initForWorldCell({
      cell_id: cell.id,
      gather_at,
    })))
    logger.info('world generated', {
      seed: world.seed,
      size: world.size,
      generator_version: world.generator_version,
      generate_ms: generated - started,
      insert_ms: Date.now() - generated,
    })
  })
}

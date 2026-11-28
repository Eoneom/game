import { getDatabase } from '#adapter/database/context'
import {
  fromTimestampRequired,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import type { WorldRepository } from '#app/port/repository/world'
import type { WorldInfo } from '#core/world/value/world-info'

const WORLD_ROW_ID = 1

export class PostgresWorldRepository implements WorldRepository {
  async get(): Promise<WorldInfo | null> {
    const row = await getDatabase()
      .selectFrom('world')
      .selectAll()
      .where('id', '=', WORLD_ROW_ID)
      .executeTakeFirst()
    if (!row) {
      return null
    }
    return {
      seed: row.seed,
      size: row.size,
      generator_version: row.generator_version,
      generated_at: fromTimestampRequired(row.generated_at),
      road_revision: row.road_revision,
    }
  }

  async create(world: WorldInfo): Promise<void> {
    await getDatabase()
      .insertInto('world')
      .values({
        id: WORLD_ROW_ID,
        seed: world.seed,
        size: world.size,
        generator_version: world.generator_version,
        generated_at: toTimestampRequired(world.generated_at),
      })
      .execute()
  }
}

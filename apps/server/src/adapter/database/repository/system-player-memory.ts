import type { DB } from '#adapter/database/types'
import type { SystemPlayerMemoryRepository } from '#app/port/repository/system-player-memory'
import {
  EMPTY_SYSTEM_PLAYER_MEMORY,
  parseSystemPlayerMemory,
  type SystemPlayerMemory,
} from '#core/player/system/memory'
import type { Kysely } from 'kysely'

export class PostgresSystemPlayerMemoryRepository implements SystemPlayerMemoryRepository {
  constructor(private readonly db: Kysely<DB>) {}

  async get(player_id: string): Promise<SystemPlayerMemory> {
    const row = await this.db
      .selectFrom('system_player_memory')
      .select('memory_json')
      .where('player_id', '=', player_id)
      .executeTakeFirst()
    if (!row) {
      return EMPTY_SYSTEM_PLAYER_MEMORY
    }
    return parseSystemPlayerMemory(row.memory_json)
  }

  async upsert(player_id: string, memory: SystemPlayerMemory): Promise<void> {
    const memory_json = JSON.stringify(memory)
    await this.db
      .insertInto('system_player_memory')
      .values({
        player_id,
        memory_json,
      })
      .onConflict((oc) => oc
        .column('player_id')
        .doUpdateSet({ memory_json }))
      .execute()
  }
}

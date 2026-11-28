import { vi } from 'vitest'
import { CellWreckage } from '#core/wreckage/type'

/**
 * In-memory `cell_wreckage` and `wreckage_knowledge` repositories for command tests (slice 048).
 * `storage` is keyed by cell id; `knowledge` by `player_id:cell_id`.
 */
export function testWreckageRepositories(initial: CellWreckage[] = []) {
  const storage = new Map<string, CellWreckage>(initial.map(row => [
    row.cell_id,
    { ...row },
  ]))
  const knowledge = new Map<string, { player_id: string, cell_id: string, plastic: number, mushroom: number, plasma: number, seen_at: number, source: string }>()

  const cell_wreckage = {
    getForUpdate: vi.fn(async ({ cell_id }: { cell_id: string }) => {
      const row = storage.get(cell_id)
      return row ? { ...row } : null
    }),
    listByCellIds: vi.fn(async ({ cell_ids }: { cell_ids: string[] }) => cell_ids
      .map(cell_id => storage.get(cell_id))
      .filter((row): row is CellWreckage => Boolean(row))
      .map(row => ({ ...row }))),
    add: vi.fn(async ({
      cell_id, amounts 
    }: { cell_id: string, amounts: { plastic: number, mushroom: number, plasma: number } }) => {
      const row = storage.get(cell_id)
      storage.set(cell_id, {
        cell_id,
        plastic: (row?.plastic ?? 0) + amounts.plastic,
        mushroom: (row?.mushroom ?? 0) + amounts.mushroom,
        plasma: (row?.plasma ?? 0) + amounts.plasma,
        visible: row?.visible ?? false,
        world_event_id: row?.world_event_id ?? null,
      })
    }),
    save: vi.fn(async ({
      cell_id, amounts 
    }: { cell_id: string, amounts: { plastic: number, mushroom: number, plasma: number } }) => {
      const row = storage.get(cell_id)
      storage.set(cell_id, {
        cell_id,
        ...amounts,
        visible: row?.visible ?? false,
        world_event_id: row?.world_event_id ?? null,
      })
    }),
    delete: vi.fn(async ({ cell_id }: { cell_id: string }) => {
      storage.delete(cell_id)
    }),
    // World event stash (slice 053).
    createVisible: vi.fn(async ({
      cell_id, world_event_id, amounts
    }: { cell_id: string, world_event_id: string, amounts: { plastic: number, mushroom: number, plasma: number } }) => {
      storage.set(cell_id, {
        cell_id,
        ...amounts,
        visible: true,
        world_event_id,
      })
    }),
    deleteByWorldEvent: vi.fn(async ({ world_event_id }: { world_event_id: string }) => {
      for (const [
        cell_id,
        row,
      ] of storage) {
        if (row.world_event_id === world_event_id) {
          storage.delete(cell_id)
        }
      }
    }),
  }

  const wreckage_knowledge = {
    upsertMany: vi.fn(async (rows: { player_id: string, cell_id: string, plastic: number, mushroom: number, plasma: number, seen_at: number, source: string }[]) => {
      for (const row of rows) {
        knowledge.set(`${row.player_id}:${row.cell_id}`, { ...row })
      }
    }),
    deleteMany: vi.fn(async (keys: { player_id: string, cell_id: string }[]) => {
      for (const key of keys) {
        knowledge.delete(`${key.player_id}:${key.cell_id}`)
      }
    }),
  }

  return {
    storage,
    knowledge,
    repositories: {
      cell_wreckage,
      wreckage_knowledge,
    },
  }
}

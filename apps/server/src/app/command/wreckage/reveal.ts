import { Factory } from '#adapter/factory'
import { WreckageService } from '#core/wreckage/service'
import {
  Wreckage,
  WreckageKnowledge,
  WreckageSource
} from '#core/wreckage/type'

/**
 * Writes what the players see on the listed cells right now (slice 048), in the caller's transaction: one read of
 * the cells' storage, then an upsert of each (player, cell) record, or its deletion when the cell is empty.
 * System players keep no records. Callers write the storage first (battle haul, pickup), so the record holds what is
 * left. Slices 049 and 050 call it for their reveals too.
 */
export async function revealWreckage({
  player_ids,
  cell_ids,
  seen_at,
  source,
}: {
  player_ids: string[]
  cell_ids: string[]
  seen_at: number
  source: WreckageSource
}): Promise<void> {
  const unique_players = [ ...new Set(player_ids) ]
  const unique_cells = [ ...new Set(cell_ids) ]
  if (unique_players.length === 0 || unique_cells.length === 0) {
    return
  }

  const repository = Factory.getRepository()
  const players = await repository.player.listByIds(unique_players)
  const humans = players.filter(player => !player.system_controlled).map(player => player.id)
  if (humans.length === 0) {
    return
  }

  const stored = await repository.cell_wreckage.listByCellIds({ cell_ids: unique_cells })
  const by_cell = new Map<string, Wreckage>(stored.map(row => [
    row.cell_id,
    {
      plastic: row.plastic,
      mushroom: row.mushroom,
      plasma: row.plasma,
    },
  ]))

  const upserts: WreckageKnowledge[] = []
  const deletes: { player_id: string, cell_id: string }[] = []
  for (const cell_id of unique_cells) {
    const seen = by_cell.get(cell_id)
    for (const player_id of humans) {
      if (!seen || WreckageService.isEmpty(seen)) {
        deletes.push({
          player_id,
          cell_id,
        })
        continue
      }
      upserts.push({
        player_id,
        cell_id,
        plastic: seen.plastic,
        mushroom: seen.mushroom,
        plasma: seen.plasma,
        seen_at,
        source,
      })
    }
  }

  await repository.wreckage_knowledge.upsertMany(upserts)
  await repository.wreckage_knowledge.deleteMany(deletes)
}

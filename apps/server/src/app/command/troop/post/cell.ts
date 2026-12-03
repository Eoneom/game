import { Factory } from '#adapter/factory'

/**
 * Slice 068 §3.2: a post may stand on a cell with no settlement and no stationary troops of another player, so it stays
 * a single-owner field stack that 024 can attack. Territory plays no part.
 */
export async function isFreeForPost({
  player_id,
  cell_id,
}: {
  player_id: string
  cell_id: string
}): Promise<boolean> {
  const repository = Factory.getRepository()
  const [
    city,
    outpost,
    troops,
  ] = await Promise.all([
    repository.city.searchByCell({ cell_id }),
    repository.outpost.searchByCell({ cell_id }),
    repository.troop.listAllInCell({ cell_id }),
  ])
  if (city || outpost) {
    return false
  }
  return !troops.some(troop => troop.player_id !== player_id && troop.movement_id === null && troop.count > 0)
}

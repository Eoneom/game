import { finishTroopBaseMovement } from '#app/command/troop/movement/finish/base'
import { rebaseTroopMovement } from '#app/command/troop/movement/rebase'
import { Factory } from '#adapter/factory'
import { territoryKey } from '#app/port/territory'
import { OutpostError } from '#core/outpost/error'
import { TerritoryError } from '#core/territory/error'

export const sagaFinishBase = async ({
  player_id,
  movement_id,
  arrived_at,
}: {
  player_id: string
  movement_id: string
  arrived_at: number
}): Promise<{ is_outpost_created: boolean }> => {
  try {
    return await finishTroopBaseMovement({
      player_id,
      movement_id,
      arrived_at,
    })
  } catch (err: unknown) {
    if ((err as Error).message === OutpostError.LIMIT_REACHED) {
      await rebaseTroopMovement({
        player_id,
        movement_id,
        arrived_at,
      })
      return { is_outpost_created: false }
    }
    if ((err as Error).message === TerritoryError.CELL_CLAIMED) {
      // Slice 065: the land was claimed while the troops travelled; they saw who holds it.
      const movement = await Factory.getRepository().movement.getById(movement_id)
      const claims = await Factory.getTerritoryPort().claimsAt([ movement.destination ])
      await rebaseTroopMovement({
        player_id,
        movement_id,
        arrived_at,
        reason: 'territory_claimed',
        claimant_player_id: claims.get(territoryKey(movement.destination))?.player_id ?? null,
      })
      return { is_outpost_created: false }
    }

    throw err
  }
}

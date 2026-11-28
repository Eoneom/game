import { finishTroopBaseMovement } from '#app/command/troop/movement/finish/base'
import { finishTroopCollectMovement } from '#app/command/troop/movement/finish/collect'
import { now } from '#shared/time'

/** « Récupérer » arrival (slice 048), then the return trip right away when it is already due. */
export const sagaFinishCollect = async ({
  player_id,
  movement_id,
  arrived_at,
}: {
  player_id: string
  movement_id: string
  arrived_at: number
}) => {
  const {
    base_movement,
    base_arrive_at,
  } = await finishTroopCollectMovement({
    player_id,
    movement_id,
    arrived_at,
  })

  if (base_movement && base_arrive_at <= now()) {
    await finishTroopBaseMovement({
      player_id,
      movement_id: base_movement.id,
      arrived_at: base_arrive_at,
    })
  }
}

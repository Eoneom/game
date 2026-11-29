import { finishTroopBaseMovement } from '#app/command/troop/movement/finish/base'
import { finishTerraformConvoy } from '#app/command/terraform/work'
import { now } from '#shared/time'

/** A `terraform` convoy arrived (slice 060): the work starts, the carriers head home. */
export const sagaFinishTerraform = async ({
  player_id,
  movement_id,
  arrived_at,
}: {
  player_id: string
  movement_id: string
  arrived_at: number
}) => {
  const {
    base_movement, base_arrive_at 
  } = await finishTerraformConvoy({
    player_id,
    movement_id,
    arrived_at,
  })

  if (base_arrive_at <= now()) {
    await finishTroopBaseMovement({
      player_id,
      movement_id: base_movement.id,
      arrived_at: base_arrive_at,
    })
  }
}

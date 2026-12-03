import { Factory } from '#adapter/factory'
import { TroopMovementGetActionQuery } from '#query/troop/movement/get-action'
import { sagaFinishBase } from '#app/saga/finish/base'
import { sagaFinishExplore } from '#app/saga/finish/explore'
import { sagaFinishTransport } from '#app/saga/finish/transport'
import { sagaFinishAttack } from '#app/saga/finish/attack'
import { sagaFinishSpy } from '#app/saga/finish/spy'
import { sagaFinishReinforce } from '#app/saga/finish/reinforce'
import { sagaFinishExchange } from '#app/saga/finish/exchange'
import { sagaFinishCollect } from '#app/saga/finish/collect'
import { sagaFinishCaravan } from '#app/saga/finish/caravan'
import { sagaFinishSupport } from '#app/saga/finish/support'
import { sagaFinishTerraform } from '#app/saga/finish/terraform'
import { finishTroopInterceptMovement } from '#app/command/troop/movement/finish/intercept'
import { finishTroopAmbushMovement } from '#app/command/troop/movement/finish/ambush'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { AppEvent } from '#core/events'

export const sagaFinishOneMovement = async ({
  player_id,
  movement_id,
  arrived_at,
}: {
  player_id: string
  movement_id: string
  arrived_at: number
}): Promise<void> => {
  const logger = Factory.getLogger('app:saga:finish:movement')

  try {
    const { action } = await new TroopMovementGetActionQuery().run({ movement_id })

    let is_outpost_created = false

    // Slice 070: an occupied place takes the occupier's troops into its garrison and halts the owner's combat units at
    // the door.
    if (await Factory.getOccupationPort().onMovementArrival({
      movement_id,
      at: arrived_at,
    })) {
      Factory.getEventBus().emit(AppEvent.TroopMovementFinished, { player_id })
      return
    }

    switch (action) {
    case MovementAction.EXPLORE:
      await sagaFinishExplore({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    case MovementAction.BASE:
      ({ is_outpost_created } = await sagaFinishBase({
        player_id,
        movement_id,
        arrived_at,
      }))
      break
    case MovementAction.TRANSPORT:
      await sagaFinishTransport({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    case MovementAction.ATTACK:
      await sagaFinishAttack({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    case MovementAction.SPY:
      await sagaFinishSpy({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    case MovementAction.REINFORCE:
      await sagaFinishReinforce({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    case MovementAction.EXCHANGE:
      await sagaFinishExchange({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    case MovementAction.COLLECT:
      await sagaFinishCollect({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    case MovementAction.CARAVAN:
      await sagaFinishCaravan({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    case MovementAction.SUPPORT:
      await sagaFinishSupport({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    case MovementAction.TERRAFORM:
      await sagaFinishTerraform({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    // Slice 068: interceptions wait on their meeting cell, ambushes take their post.
    case MovementAction.INTERCEPT:
      await finishTroopInterceptMovement({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    case MovementAction.AMBUSH:
      await finishTroopAmbushMovement({
        player_id,
        movement_id,
        arrived_at,
      })
      break
    default:
      throw new Error(TroopError.MOVEMENT_ACTION_NOT_IMPLEMENTED)
    }

    Factory.getEventBus().emit(AppEvent.TroopMovementFinished, { player_id })

    if (is_outpost_created) {
      Factory.getEventBus().emit(AppEvent.OutpostCreated, { player_id })
    }
  } catch (err: unknown) {
    if ((err as Error).message === TroopError.MOVEMENT_NOT_FOUND) {
      logger.info('movement already finished or missing', {
        movement_id,
        player_id 
      })
      return
    }

    throw err
  }
}

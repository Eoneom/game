import { Factory } from '#adapter/factory'
import { createReturnBaseTrip } from '#app/command/troop/movement/shared'
import { runCommand } from '#command/run'
import { AppService } from '#app/service'
import { ReportFactory } from '#core/communication/report/factory'
import { ReportType } from '#core/communication/value/report-type'
import { revealWreckage } from '#app/command/wreckage/reveal'
import { WreckageSource } from '#core/wreckage/type'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'

export interface FinishTroopExploreMovementParams {
  player_id: string
  movement_id: string
  arrived_at: number
}

export interface FinishTroopExploreMovementResult {
  base_movement: MovementEntity
  base_arrive_at: number
}

export async function finishTroopExploreMovement({
  player_id,
  movement_id,
  arrived_at,
}: FinishTroopExploreMovementParams): Promise<FinishTroopExploreMovementResult> {
  return runCommand('troop:finish:explore', async () => {
    const repository = Factory.getRepository()

    const movement = await repository.movement.getById(movement_id)

    if (!movement.isOwnedBy(player_id)) {
      throw new Error(TroopError.MOVEMENT_NOT_OWNER)
    }

    const [
      troops,
      exploration,
      explored_cell_ids
    ] = await Promise.all([
      repository.troop.listByMovement({ movement_id }),
      repository.exploration.get({ player_id }),
      AppService.getExploredCellIds({ coordinates: movement.destination }),
    ])

    const updated_exploration = exploration.exploreCells(explored_cell_ids)

    // The explorer sees the wreckage of the explored cells (slice 048); the report holds the destination's.
    await revealWreckage({
      player_ids: [ player_id ],
      cell_ids: explored_cell_ids,
      seen_at: arrived_at,
      source: WreckageSource.EXPLORATION,
    })
    const destination_cell = await repository.cell.getCell({ coordinates: movement.destination })
    const [ seen ] = await repository.cell_wreckage.listByCellIds({ cell_ids: [ destination_cell.id ] })

    const report = ReportFactory.generateUnread({
      type: ReportType.EXPLORATION,
      movement,
      troops,
      recorded_at: arrived_at,
      resources: {
        plastic: seen?.plastic ?? 0,
        mushroom: seen?.mushroom ?? 0,
        plasma: seen?.plasma ?? 0,
        water: 0,
      },
    })

    const {
      base_movement, base_arrive_at 
    } = await createReturnBaseTrip({
      inbound_movement: movement,
      troops,
      arrived_at,
      schedule: 'if_future',
    })

    await Promise.all([
      repository.exploration.updateOne(updated_exploration),
      repository.report.create(report),
    ])
    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'explorations_finished',
    })

    return {
      base_movement,
      base_arrive_at 
    }
  })
}

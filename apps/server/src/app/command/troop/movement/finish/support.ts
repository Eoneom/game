import assert from 'assert'
import { Factory } from '#adapter/factory'
import { resolveSupportTarget } from '#app/command/troop/movement/support-target'
import { createReturnBaseTrip } from '#app/command/troop/movement/shared'
import { runCommand } from '#command/run'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { GuildError } from '#core/guild/error'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import type { MovementEntity } from '#core/troop/movement/entity'
import { TroopService } from '#core/troop/service'
import { id } from '#shared/identification'

type FinishTroopSupportMovementResult =
  | { outcome: 'stationed', host_player_id: string, city_id: string, report_id: string | null }
  | { outcome: 'returned', base_movement: MovementEntity, base_arrive_at: number }

/**
 * `support` arrival (slice 056): the team is stationed on the city cell with its owner's `player_id` (in an own city
 * it simply joins the garrison); a foreign host gets a `reinforcement` report and the guild board hears of it. When
 * the city is no longer a valid target the team comes back.
 */
export async function finishTroopSupportMovement({
  player_id,
  movement_id,
  arrived_at,
}: {
  player_id: string
  movement_id: string
  arrived_at: number
}): Promise<FinishTroopSupportMovementResult> {
  return runCommand('troop:finish:support', async () => {
    const repository = Factory.getRepository()
    const movement = await repository.movement.getById(movement_id)
    assert.strictEqual(movement.action, MovementAction.SUPPORT)
    if (!movement.isOwnedBy(player_id)) {
      throw new Error(TroopError.MOVEMENT_NOT_OWNER)
    }
    const movement_troops = await repository.troop.listByMovement({ movement_id })

    let target: Awaited<ReturnType<typeof resolveSupportTarget>> | null = null
    try {
      target = await resolveSupportTarget({
        player_id,
        destination: movement.destination,
      })
    } catch (err) {
      if ((err as Error).message !== GuildError.INVALID_SUPPORT_TARGET) {
        throw err
      }
    }
    if (!target) {
      const {
        base_movement,
        base_arrive_at,
      } = await createReturnBaseTrip({
        inbound_movement: movement,
        troops: movement_troops,
        arrived_at,
        schedule: 'if_future',
      })
      return {
        outcome: 'returned',
        base_movement,
        base_arrive_at,
      }
    }

    const owner_troops_on_cell = await repository.troop.listInCell({
      cell_id: target.destination_cell_id,
      player_id,
    })
    const stationed = TroopService.mergeTroopsInCell({
      movement_troops,
      destination_troops: owner_troops_on_cell,
      cell_id: target.destination_cell_id,
    })
    await Promise.all([
      repository.movement.delete(movement.id),
      ...stationed.map(troop => repository.troop.updateOne(troop, { upsert: true })),
      ...movement_troops
        .filter(troop => !stationed.some(stationed_troop => stationed_troop.id === troop.id))
        .map(troop => repository.troop.delete(troop.id)),
    ])

    let report_id: string | null = null
    if (target.host_player_id !== player_id) {
      const host_report = ReportEntity.create({
        id: id(),
        type: ReportType.REINFORCEMENT,
        was_read: false,
        player_id: target.host_player_id,
        troops: movement_troops.map(troop => ({
          code: troop.code,
          count: troop.count,
        })),
        recorded_at: arrived_at,
        origin: movement.origin,
        destination: movement.destination,
      })
      await repository.report.createReinforcementReport({
        report: host_report,
        owner_player_id: player_id,
      })
      report_id = host_report.id
    }

    await Factory.getGuildPort().onStationed({
      player_id,
      city_id: target.city_id,
      arrived_at,
    })

    return {
      outcome: 'stationed',
      host_player_id: target.host_player_id,
      city_id: target.city_id,
      report_id,
    }
  })
}

import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import { createReturnBaseTrip } from '#app/command/troop/movement/shared'
import { runCommand } from '#command/run'
import { ReportFactory } from '#core/communication/report/factory'
import { ReportType } from '#core/communication/value/report-type'
import { appendFailedBaseCell } from '#core/player/system/memory'
import type { RebaseReason } from '#core/territory/type'
import { TroopError } from '#core/troop/error'
import type { MovementEntity } from '#core/troop/movement/entity'
import { WorldService } from '#core/world/service'
import type { Coordinates } from '#core/world/value/coordinates'

export interface RebaseTroopMovementParams {
  player_id: string
  movement_id: string
  arrived_at: number
  /** Why the troops could not settle (slice 065); `outpost_limit` when absent, the only case before. */
  reason?: RebaseReason
  /** Who holds the land, for `territory_claimed`. */
  claimant_player_id?: string | null
}

/** The player's city nearest to the cell, by straight line; `null` without a city. */
async function nearestOwnCity(player_id: string, from: Coordinates): Promise<Coordinates | null> {
  const repository = Factory.getRepository()
  const cities = await repository.city.list({ player_id })
  const cells = await Promise.all(cities.map(city => repository.cell.getById(city.cell_id)))
  const [ nearest ] = cells.sort((left, right) => WorldService.getDistance({
    origin: from,
    destination: left.coordinates,
  }) - WorldService.getDistance({
    origin: from,
    destination: right.coordinates,
  }))
  return nearest?.coordinates ?? null
}

/** A system player's `base` refused on claimed land is remembered like any failed camp (slice 065 §9). */
async function rememberFailedBase(movement: MovementEntity): Promise<void> {
  const repository = Factory.getRepository()
  const player = await repository.player.get(movement.player_id)
  if (!player.system_controlled) {
    return
  }
  const memory = await repository.system_player_memory.get(movement.player_id)
  await repository.system_player_memory.upsert(movement.player_id, appendFailedBaseCell(memory, movement.destination))
}

export async function rebaseTroopMovement({
  movement_id,
  player_id,
  arrived_at,
  reason,
  claimant_player_id = null,
}: RebaseTroopMovementParams): Promise<void> {
  return runCommand('troop:rebase', async () => {
    const repository = Factory.getRepository()

    const movement = await repository.movement.getById(movement_id)

    if (!movement.isOwnedBy(player_id)) {
      throw new Error(TroopError.MOVEMENT_NOT_OWNER)
    }

    // The return trip replaces the inbound movement, so it does not count against the cap.
    await AppService.assertMovementCapacity({
      player_id,
      replaced_movement_count: 1,
    })

    const troops = await repository.troop.listByMovement({ movement_id })

    const report = ReportFactory.generateUnread({
      type: ReportType.REBASE,
      movement,
      troops,
      recorded_at: arrived_at,
    })

    const territory_claimed = reason === 'territory_claimed'
    // Slice 065: turned back from claimed land, the troops go to their nearest city with their cargo.
    const home = territory_claimed ? await nearestOwnCity(player_id, movement.destination) : null
    await createReturnBaseTrip({
      inbound_movement: movement,
      troops,
      arrived_at,
      schedule: 'always',
      ...(territory_claimed
        ? {
          home: home ?? movement.origin,
          resources: movement.hasResources() ? movement.resources : undefined,
        }
        : {}),
    })

    await repository.report.create(report)
    if (territory_claimed) {
      await repository.territory.saveRebaseReason({
        report_id: report.id,
        reason: 'territory_claimed',
        claimant_player_id,
      })
      await rememberFailedBase(movement)
    }
  })
}

import { Factory } from '#adapter/factory'
import { createReturnBaseTrip } from '#app/command/troop/movement/shared'
import { runCommand } from '#command/run'
import { AppService } from '#app/service'
import { ReportFactory } from '#core/communication/report/factory'
import { ReportType } from '#core/communication/value/report-type'
import { revealWreckage } from '#app/command/wreckage/reveal'
import {
  arriveAtSite,
  findTrouvaille,
  resolveTrouvaille,
  resolveWithoutEvent,
} from '#app/command/expedition/arrive'
import { WreckageSource } from '#core/wreckage/type'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import { SiteService } from '#core/site/service'
import { TROUVAILLE_CHANCE } from '#core/expedition/constant/rules'

export interface FinishTroopExploreMovementParams {
  player_id: string
  movement_id: string
  arrived_at: number
}

export interface FinishTroopExploreMovementResult {
  /** `null` while an expedition waits at its site for a choice (slice 049). */
  base_movement: MovementEntity | null
  base_arrive_at: number | null
}

/** Shown in the report when an expedition finds its site gone or already searched (slice 049). */
export const SITE_GONE_NOTE = 'Le site a été vidé avant votre arrivée.'
export const SITE_ALREADY_VISITED_NOTE = 'Vous avez déjà fouillé ce site.'

/**
 * Arrival of an `explore` movement (slices 010, 048, 049): the cell is explored and its wreckage seen; then, for a
 * human player, an expedition draws its site event and waits at the site, or a plain explore may find a trouvaille.
 * Otherwise the `exploration` report and the return trip as before. System players never trigger site events.
 */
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
    const wreckage_seen = {
      plastic: seen?.plastic ?? 0,
      mushroom: seen?.mushroom ?? 0,
      plasma: seen?.plasma ?? 0,
    }

    await repository.exploration.updateOne(updated_exploration)
    // « Repérage » (slice 056): the requester learns the cells around the explored one.
    await Factory.getGuildPort().onExploreArrived({
      player_id,
      destination: movement.destination,
      at: arrived_at,
    })
    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'explorations_finished',
    })

    // Slice 049: expeditions and trouvailles, for human players only.
    const owner = await repository.player.get(player_id)
    if (!owner.system_controlled) {
      if (movement.site_id) {
        const site = await repository.site.getForUpdate(movement.site_id)
        const visible = site && SiteService.isVisibleTo(site, player_id, arrived_at)
        const already_visited = site?.kind === 'public' && visible
          && await repository.site.hasVisited({
            site_id: site.id,
            player_id,
          })
        if (site && visible && !already_visited) {
          const waiting = await arriveAtSite({
            owner,
            movement,
            site,
            troops,
            arrived_at,
          })
          if (waiting) {
            return {
              base_movement: null,
              base_arrive_at: null,
            }
          }
        }
        return resolveWithoutEvent({
          owner,
          movement,
          site,
          arrived_at,
          wreckage_seen,
          note: already_visited ? SITE_ALREADY_VISITED_NOTE : SITE_GONE_NOTE,
        })
      }

      const trouvaille = Factory.getRandomSource().next() < TROUVAILLE_CHANCE ? findTrouvaille() : null
      if (trouvaille) {
        return resolveTrouvaille({
          owner,
          movement,
          event: trouvaille,
          troops,
          arrived_at,
          wreckage_seen,
        })
      }
    }

    const report = ReportFactory.generateUnread({
      type: ReportType.EXPLORATION,
      movement,
      troops,
      recorded_at: arrived_at,
      resources: {
        ...wreckage_seen,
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

    await repository.report.create(report)

    return {
      base_movement,
      base_arrive_at
    }
  })
}

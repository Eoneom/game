import { Factory } from '#adapter/factory'
import { createReturnBaseTrip } from '#app/command/troop/movement/shared'
import { runCommand } from '#command/run'
import { AppService } from '#app/service'
import { ReportFactory } from '#core/communication/report/factory'
import { ReportType } from '#core/communication/value/report-type'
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
import { TechnologyCode } from '#core/technology/constant/code'
import { FieldPostService } from '#core/troop/post/service'
import {
  scoutRevealRadius,
  TROUVAILLE_MIN_NEW_CELLS,
} from '#core/world/fog/constant'
import type { ArrivalMap } from '#core/world/fog/report'
import { discCells } from '#core/world/fog/vision'
import { decodePath } from '#core/world/path/encoding'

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
 * Arrival of an `explore` movement (slices 010, 048, 049, 064): every cell of the path and the scout disc around the
 * destination become Cartographié, with their wreckage. Then, for a human player, an expedition draws its site event
 * and waits at the site, or a plain explore that mapped new ground may find a trouvaille. Otherwise a scout-only party
 * stays in reconnaissance on the cell, and anything else goes home (a hop's return goes to the nearest own city).
 */
export async function finishTroopExploreMovement({
  player_id,
  movement_id,
  arrived_at,
}: FinishTroopExploreMovementParams): Promise<FinishTroopExploreMovementResult> {
  return runCommand('troop:finish:explore', async () => {
    const repository = Factory.getRepository()
    const fog = Factory.getFogPort()

    const movement = await repository.movement.getById(movement_id)

    if (!movement.isOwnedBy(player_id)) {
      throw new Error(TroopError.MOVEMENT_NOT_OWNER)
    }

    const troops = await repository.troop.listByMovement({ movement_id })
    const has_scout = FieldPostService.hasScout(troops)
    const espionage_level = has_scout
      ? (await AppService.getTechnologyLevels({
        player_id,
        codes: [ TechnologyCode.ESPIONAGE ],
      }))[TechnologyCode.ESPIONAGE]
      : 0

    // Slice 064 §4: the path crossed and the scout disc around the destination (radius 0 without a scout).
    const radius = scoutRevealRadius({
      has_scout,
      espionage_level,
    })
    const path_cells = movement.path ? decodePath(movement.path) : [ movement.destination ]
    const revealed = await fog.reveal({
      player_id,
      cells: [
        ...path_cells,
        ...discCells(movement.destination, radius),
      ],
      at: arrived_at,
      source: 'explore',
      // The explorer sees the wreckage of the mapped cells (slice 048); the report holds the destination's.
      wreckage: WreckageSource.EXPLORATION,
    })
    const map: ArrivalMap = {
      cells_revealed: revealed.newly,
      path_cells: path_cells.length,
      radius,
      sites_found: revealed.sites_found,
      contacts: revealed.contacts,
    }
    const destination_cell = await repository.cell.getCell({ coordinates: movement.destination })
    const [ seen ] = await repository.cell_wreckage.listByCellIds({ cell_ids: [ destination_cell.id ] })
    const wreckage_seen = {
      plastic: seen?.plastic ?? 0,
      mushroom: seen?.mushroom ?? 0,
      plasma: seen?.plasma ?? 0,
    }

    // « Repérage » (slice 056): the requester learns the cells around the explored one.
    await Factory.getGuildPort().onExploreArrived({
      player_id,
      destination: movement.destination,
      at: arrived_at,
    })
    // A hop starts on a field cell: its way home leads to the nearest own settlement (slice 064 §5).
    const home = await fog.returnHome({ movement })
    const is_hop = !home || home.x !== movement.origin.x || home.y !== movement.origin.y
    // A hop that mapped nothing new does not count (no farming of « Éclaireur »).
    if (!is_hop || revealed.newly > 0) {
      await Factory.getObjectiveRecorder().count({
        player_id,
        counter: 'explorations_finished',
      })
    }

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
            map,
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
          map,
        })
      }

      // The trouvaille rewards new ground only (slice 064 §9).
      const rolls = revealed.newly >= TROUVAILLE_MIN_NEW_CELLS
      const trouvaille = rolls && Factory.getRandomSource().next() < TROUVAILLE_CHANCE ? findTrouvaille() : null
      if (trouvaille) {
        return resolveTrouvaille({
          owner,
          movement,
          event: trouvaille,
          troops,
          arrived_at,
          wreckage_seen,
          map,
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

    const post = await fog.stay({
      movement,
      troops,
      cargo: movement.resources,
      at: arrived_at,
    })

    let base_movement: MovementEntity | null = null
    let base_arrive_at: number | null = null
    if (!post && home) {
      ({
        base_movement, base_arrive_at
      } = await createReturnBaseTrip({
        inbound_movement: movement,
        troops,
        arrived_at,
        schedule: 'if_future',
        home,
      }))
    } else if (!post) {
      // No settlement left to go home to: the troops are lost (slice 064 §5).
      await Promise.all(troops.map(troop => repository.troop.delete(troop.id)))
      await repository.movement.delete(movement.id)
    }

    await repository.report.create(report)
    await fog.saveReportMap({
      report_id: report.id,
      map: {
        ...map,
        outcome: post ? 'reconnaissance' : 'return',
      },
    })

    return {
      base_movement,
      base_arrive_at
    }
  })
}

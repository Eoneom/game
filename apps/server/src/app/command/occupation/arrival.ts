import { Factory } from '#adapter/factory'
import {
  allianceIds,
  emitOccupationUpdated,
  isCombatTroop,
  loadPlace,
} from '#app/command/occupation/shared'
import { loadMovementTimeline } from '#app/command/troop/movement/timeline'
import {
  mergeIntoCell,
  placeOnField,
} from '#app/command/troop/post/merge'
import { createTripHome } from '#app/command/troop/movement/shared'
import { nearestHome } from '#app/command/troop/post/shared'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import { addTribute } from '#core/occupation/service'
import { MovementAction } from '#core/troop/constant/movement-action'
import type { MovementEntity } from '#core/troop/movement/entity'

/** Orders that bring troops into a place; attacks and spies keep their own flow (a liberation is an attack). */
const ARRIVING_ACTIONS = new Set<MovementAction>([
  MovementAction.BASE,
  MovementAction.TRANSPORT,
  MovementAction.REINFORCE,
  MovementAction.SUPPORT,
])

/**
 * `OccupationPort.onMovementArrival` (§3.2, §3.3), its own transaction: a movement reaching an occupied place.
 * - The occupier's troops, and their allies', join the garrison; their cargo goes into the tribute stock.
 * - The owner's movements, and their allies', with combat units halt on the last cell before the place as a 068 `halt`
 *   post with their cargo, and the owner hears « vos troupes attendent aux portes ». Non-combat movements arrive.
 * `false` when the arrival is not the occupation's business.
 */
export async function handleOccupiedArrival({
  movement,
  at,
}: {
  movement: MovementEntity
  at: number
}): Promise<boolean> {
  if (!ARRIVING_ACTIONS.has(movement.action)) {
    return false
  }
  const repository = Factory.getRepository()
  const cell = await repository.cell.getCell({ coordinates: movement.destination })
  const open = await repository.occupation.findOpenOnCell(cell.id)
  if (!open) {
    return false
  }
  return runCommand('occupation:arrival', async () => {
    const occupation = await repository.occupation.findByIdForUpdate(open.id)
    if (!occupation || occupation.ended_at !== null) {
      return false
    }
    const troops = (await repository.troop.listByMovement({ movement_id: movement.id })).filter(troop => troop.count > 0)
    const occupier_side = new Set(await allianceIds(occupation.occupier_player_id))
    occupier_side.delete(occupation.owner_player_id)

    if (occupier_side.has(movement.player_id)) {
      await mergeIntoCell({
        player_id: movement.player_id,
        cell_id: cell.id,
        incoming: troops,
      })
      await repository.movement.delete(movement.id)
      const tribute = addTribute(occupation.tribute, movement.resources)
      const saved = {
        ...occupation,
        tribute,
      }
      await repository.occupation.save(saved)
      const place = await loadPlace({
        kind: occupation.location_kind,
        id: occupation.location_id,
      })
      emitOccupationUpdated({
        occupation: saved,
        name: place.name,
        resistance: saved.resistance,
        coverage: null,
        tribute,
      })
      emitArrival(movement)
      return true
    }

    const owner_side = new Set(await allianceIds(occupation.owner_player_id))
    if (!owner_side.has(movement.player_id) || !troops.some(isCombatTroop)) {
      return false
    }
    // §3.3: halt at the door, walking back along the path from the cell before the place.
    const timeline = await loadMovementTimeline(movement)
    const before = timeline.cells.slice(0, -1).reverse()
    const placement = await placeOnField({
      player_id: movement.player_id,
      troops,
      cargo: movement.resources,
      resume: {
        action: movement.action,
        destination: movement.destination,
        combat_strategy: movement.combat_strategy,
        site_id: movement.site_id,
        site_stance: movement.site_stance,
        origin: movement.origin,
      },
      kind: 'halt',
      cells: before,
      event: 'halted',
      at,
    })
    await repository.movement.delete(movement.id)
    if (!placement) {
      // No cell fits: the troops turn back to the nearest other home.
      const home = await nearestHome({
        player_id: movement.player_id,
        from: movement.destination,
      })
      await createTripHome({
        player_id: movement.player_id,
        from: movement.destination,
        home: home && !(home.x === movement.destination.x && home.y === movement.destination.y) ? home : movement.origin,
        troops,
        start_at: at,
        resources: movement.resources,
        schedule: 'always',
      })
    }
    const place = await loadPlace({
      kind: occupation.location_kind,
      id: occupation.location_id,
    })
    emitOccupationUpdated({
      occupation,
      name: place.name,
      resistance: occupation.resistance,
      coverage: null,
      tribute: occupation.tribute,
      alert: 'troops_waiting',
      to: [ movement.player_id ],
    })
    emitArrival(movement)
    return true
  })
}

function emitArrival(movement: MovementEntity): void {
  Factory.afterCommit(() => {
    Factory.getEventBus().emit(AppEvent.TroopMovementUpdated, {
      player_id: movement.player_id,
      movement_id: movement.id,
      event: 'removed',
    })
  })
}

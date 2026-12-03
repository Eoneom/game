import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { raiseTerritoryPeaks } from '#app/command/territory/recompute'
import { AppEvent } from '#core/events'
import { TerritoryService } from '#core/territory/service'
import { WORLD_SIZE } from '#core/world/constant/size'

export interface RebuildTerritoryResult {
  cells: number
  players: number
}

/**
 * `rebuildTerritory` (§7): the whole table again from every city and permanent outpost, under the territory lock.
 * Idempotent: the rule is a pure function of the settlements. Used by the boot build and the admin action.
 */
export async function rebuildTerritory(): Promise<RebuildTerritoryResult> {
  return runCommand('territory:rebuild', async () => {
    const repository = Factory.getRepository()
    await repository.territory.lock()
    const claimants = await repository.territory.listAllClaimants()
    const rows = TerritoryService.rebuild(claimants)
    await repository.territory.replaceAll(rows)
    const players = [ ...new Set(rows.map(row => row.player_id)) ]
    await raiseTerritoryPeaks(players)
    Factory.afterCommit(() => {
      Factory.getEventBus().emit(AppEvent.WorldTerritoryUpdated, {
        min_x: 1,
        max_x: WORLD_SIZE,
        min_y: 1,
        max_y: WORLD_SIZE,
      })
    })
    return {
      cells: rows.length,
      players: players.length,
    }
  })
}

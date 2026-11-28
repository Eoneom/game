import { Factory } from '#adapter/factory'
import { GuildError } from '#core/guild/error'
import { CombatRole } from '#core/troop/constant/combat-role'
import { TroopService } from '#core/troop/service'
import type { TroopCount } from '#core/troop/type'
import type { Coordinates } from '#core/world/value/coordinates'

/**
 * « Soutenir » targets (slice 056): an own city, or a city of a human player of the same faction. Outposts, cells
 * and other factions are rejected.
 */
export async function resolveSupportTarget({
  player_id,
  destination,
}: {
  player_id: string
  destination: Coordinates
}): Promise<{ host_player_id: string, city_id: string, destination_cell_id: string }> {
  const repository = Factory.getRepository()
  const destination_cell = await repository.cell.getCell({ coordinates: destination })
  const city = await repository.city.searchByCell({ cell_id: destination_cell.id })
  if (!city) {
    throw new Error(GuildError.INVALID_SUPPORT_TARGET)
  }
  if (!city.isOwnedBy(player_id)) {
    const [
      player,
      host,
    ] = await Promise.all([
      repository.player.get(player_id),
      repository.player.get(city.player_id),
    ])
    if (host.system_controlled || host.faction_code !== player.faction_code) {
      throw new Error(GuildError.INVALID_SUPPORT_TARGET)
    }
  }
  return {
    host_player_id: city.player_id,
    city_id: city.id,
    destination_cell_id: destination_cell.id,
  }
}

/** A support team carries no combat unit, at least one unit. */
export function assertSupportArmy({ move_troops }: { move_troops: TroopCount[] }): void {
  const moving = move_troops.filter(troop => troop.count > 0)
  if (moving.length === 0 || moving.some(troop => TroopService.combatRoleFor(troop.code) === CombatRole.COMBAT)) {
    throw new Error(GuildError.SUPPORT_ARMY)
  }
}

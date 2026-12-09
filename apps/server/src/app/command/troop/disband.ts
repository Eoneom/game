import { Factory } from '#app/factory'
import { runCommand } from '#command/run'
import { ExchangeService } from '#core/exchange/service'
import { TroopCode } from '#core/troop/constant/code'
import { TroopError } from '#core/troop/error'

/** Where units are disbanded: an own city or outpost garrison. */
export type DisbandLocation = { kind: 'city' | 'outpost', id: string }

/** Why « Démobiliser » is refused (`detail` of `troop:disband-not-allowed`). */
export type DisbandBlocker = 'battle' | 'occupied'

const refused = (reason: DisbandBlocker): Error => Object.assign(new Error(TroopError.DISBAND_NOT_ALLOWED), { detail: reason })

/**
 * « Démobiliser » (slice 077 §3.4): removes `count` free units of `code` from an own city or outpost garrison, with no
 * refund. Carriers reserved by an exchange Order or Assigned to a Route are not free. Refused during a battle on the
 * cell and on an occupied place. Disbanded units are not losses anywhere.
 */
export async function disbandTroops({
  player_id,
  location,
  code,
  count,
}: {
  player_id: string
  location: DisbandLocation
  code: string
  count: number
}): Promise<{ disbanded: number }> {
  if (!Object.values(TroopCode).includes(code as TroopCode) || !Number.isInteger(count) || count < 1) {
    throw new Error(TroopError.NOT_ENOUGH_TROOPS)
  }
  const troop_code = code as TroopCode
  return runCommand('troop:disband', async () => {
    const repository = Factory.getRepository()
    const place = location.kind === 'city'
      ? await repository.city.get(location.id)
      : await repository.outpost.getById(location.id)
    if (!place.isOwnedBy(player_id)) {
      throw new Error(TroopError.NOT_OWNER)
    }
    const [
      occupation,
      battle_cells,
    ] = await Promise.all([
      repository.occupation.findOpenOnCell(place.cell_id),
      repository.player_upkeep.listBattleCellIds(),
    ])
    if (battle_cells.includes(place.cell_id)) {
      throw refused('battle')
    }
    if (occupation) {
      throw refused('occupied')
    }
    const [
      troops,
      exchange_reservations,
      route_reservations,
    ] = await Promise.all([
      repository.troop.listInCell({
        cell_id: place.cell_id,
        player_id,
      }),
      location.kind === 'city'
        ? repository.exchange.listReservedInCell({
          cell_id: place.cell_id,
          player_id,
        })
        : Promise.resolve([]),
      Factory.getResourceRoutePort().reservedCarriers({
        cell_id: place.cell_id,
        player_id,
      }),
    ])
    const stack = troops.find(troop => troop.code === troop_code)
    const free = ExchangeService.availableTroops({
      troops,
      reservations: [
        ...exchange_reservations,
        ...route_reservations,
      ],
    }).find(troop => troop.code === troop_code)?.count ?? 0
    if (!stack || count > free) {
      throw new Error(TroopError.NOT_ENOUGH_TROOPS)
    }
    // The row stays at 0 in an own settlement, as after a battle.
    await repository.troop.updateOne(stack.removeCount(count))
    return { disbanded: count }
  })
}

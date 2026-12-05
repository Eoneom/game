import {
  resolveAttackTarget,
  ResolvedAttackTarget,
} from '#app/command/troop/movement/attack-target'
import { Factory } from '#adapter/factory'
import { CombatError } from '#core/combat/error'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { FactionCode } from '#core/faction/constant/code'
import { IntelError } from '#core/intel/error'
import { Coordinates } from '#core/world/value/coordinates'

/**
 * Spy targets are the attack targets (slice 030): an enemy-faction city, outpost or field stack.
 * Same-faction targets keep `combat:same-faction-attack`; a cell with nothing to spy on is `intel:no-valid-target`.
 */
export async function resolveSpyTarget({
  spy_player_id,
  spy_faction_code,
  destination,
}: {
  spy_player_id: string
  spy_faction_code: FactionCode
  destination: Coordinates
}): Promise<ResolvedAttackTarget> {
  // Slice 070: the occupier spies the place it holds to find the owner's hidden units: the owner is the target.
  const repository = Factory.getRepository()
  const cell = await repository.cell.getCell({ coordinates: destination })
  const occupation = await Factory.getOccupationPort().openOnCell(cell.id)
  if (occupation && occupation.occupier_player_id === spy_player_id) {
    const owner = await repository.player.get(occupation.owner_player_id)
    return {
      defender_player_id: owner.id,
      defender_faction_code: owner.faction_code,
      target_kind: occupation.location_kind === 'city' ? BattleTargetKind.CITY : BattleTargetKind.OUTPOST,
      target_id: occupation.location_id,
      destination_cell_id: cell.id,
      settlement: true,
      occupation: null,
    }
  }
  try {
    return await resolveAttackTarget({
      attacker_player_id: spy_player_id,
      attacker_faction_code: spy_faction_code,
      destination,
    })
  } catch (err) {
    if ((err as Error).message === CombatError.NO_VALID_TARGET) {
      throw new Error(IntelError.NO_VALID_TARGET, { cause: err })
    }
    throw err
  }
}

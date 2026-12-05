import { Factory } from '#adapter/factory'
import { CombatError } from '#core/combat/error'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { TroopEntity } from '#core/troop/entity'
import { Coordinates } from '#core/world/value/coordinates'

export type ResolvedAttackTarget = {
  defender_player_id: string
  defender_faction_code: FactionCode
  /** Never `movement`: an attack aims at a place (slice 068). */
  target_kind: BattleTargetKind.CITY | BattleTargetKind.OUTPOST | BattleTargetKind.FIELD
  target_id: string | null
  destination_cell_id: string
  /** A city or a permanent outpost: an attack on it carries an attack mode (slice 070). */
  settlement: boolean
  /**
   * Slice 070: the target is an occupied place, defended by its occupation garrison (`defender_player_id` is the
   * occupier). `liberation`: the attacker is the owner, an ally or a faction mate of the owner, and the battle is a
   * revolt; `third_party`: a third faction (or a horde) attacks the garrison alone.
   */
  occupation: { id: string, role: 'liberation' | 'third_party', owner_player_id: string } | null
}

export async function resolveAttackTarget({
  attacker_player_id,
  attacker_faction_code,
  destination,
  horde = false,
}: {
  attacker_player_id: string
  attacker_faction_code: FactionCode
  destination: Coordinates
  /** A horde of a world event (slice 053): never liberates, always fights a garrison as a third party. */
  horde?: boolean
}): Promise<ResolvedAttackTarget> {
  const repository = Factory.getRepository()
  const destination_cell = await repository.cell.getCell({ coordinates: destination })

  // Slice 070: an occupied place is defended by its garrison.
  const occupation = await Factory.getOccupationPort().openOnCell(destination_cell.id)
  if (occupation) {
    if (occupation.occupier_player_id === attacker_player_id) {
      throw new Error(CombatError.NO_VALID_TARGET)
    }
    const [
      occupier,
      owner,
    ] = await Promise.all([
      repository.player.get(occupation.occupier_player_id),
      repository.player.get(occupation.owner_player_id),
    ])
    if (occupier.faction_code === attacker_faction_code) {
      throw new Error(CombatError.SAME_FACTION_ATTACK)
    }
    const liberation = !horde && (owner.id === attacker_player_id || owner.faction_code === attacker_faction_code)
    return {
      defender_player_id: occupier.id,
      defender_faction_code: occupier.faction_code,
      target_kind: occupation.location_kind === 'city' ? BattleTargetKind.CITY : BattleTargetKind.OUTPOST,
      target_id: occupation.location_id,
      destination_cell_id: destination_cell.id,
      settlement: true,
      occupation: {
        id: occupation.id,
        role: liberation ? 'liberation' : 'third_party',
        owner_player_id: owner.id,
      },
    }
  }

  const city = await repository.city.searchByCell({ cell_id: destination_cell.id })
  if (city && !city.isOwnedBy(attacker_player_id)) {
    const defender = await repository.player.get(city.player_id)
    if (defender.faction_code === attacker_faction_code) {
      throw new Error(CombatError.SAME_FACTION_ATTACK)
    }
    return {
      defender_player_id: city.player_id,
      defender_faction_code: defender.faction_code,
      target_kind: BattleTargetKind.CITY,
      target_id: city.id,
      destination_cell_id: destination_cell.id,
      settlement: true,
      occupation: null,
    }
  }

  const outpost = await repository.outpost.searchByCell({ cell_id: destination_cell.id })
  if (outpost && !outpost.isOwnedBy(attacker_player_id)) {
    const defender = await repository.player.get(outpost.player_id)
    if (defender.faction_code === attacker_faction_code) {
      throw new Error(CombatError.SAME_FACTION_ATTACK)
    }
    return {
      defender_player_id: outpost.player_id,
      defender_faction_code: defender.faction_code,
      target_kind: BattleTargetKind.OUTPOST,
      target_id: outpost.id,
      destination_cell_id: destination_cell.id,
      settlement: outpost.type !== OutpostType.TEMPORARY,
      occupation: null,
    }
  }

  const stacks = await repository.troop.listAllInCell({ cell_id: destination_cell.id })
  const enemy_stacks = stacks.filter(
    troop => troop.player_id !== attacker_player_id && troop.count > 0 && troop.movement_id === null
  )

  if (enemy_stacks.length === 0) {
    throw new Error(CombatError.NO_VALID_TARGET)
  }
  // An Ombre-only stack stays out of reach of a sender below Détection 5 (slices 056 / 064): an empty cell to them.
  if (await Factory.getFogPort().hidesStack({
    viewer_id: attacker_player_id,
    troops: enemy_stacks,
  })) {
    throw new Error(CombatError.NO_VALID_TARGET)
  }

  const defender_player_id = enemy_stacks[0].player_id
  const defender = await repository.player.get(defender_player_id)
  if (defender.faction_code === attacker_faction_code) {
    throw new Error(CombatError.SAME_FACTION_ATTACK)
  }

  const foreign = enemy_stacks.some(t => t.player_id !== defender_player_id)
  if (foreign) {
    throw new Error(CombatError.NO_VALID_TARGET)
  }

  return {
    defender_player_id,
    defender_faction_code: defender.faction_code,
    target_kind: BattleTargetKind.FIELD,
    target_id: null,
    destination_cell_id: destination_cell.id,
    settlement: false,
    occupation: null,
  }
}

export function stacksToBattleStacks(troops: TroopEntity[]): { code: TroopEntity['code']; count: number }[] {
  const map = new Map<string, number>()
  for (const troop of troops) {
    if (troop.count <= 0) {
      continue
    }
    map.set(troop.code, (map.get(troop.code) ?? 0) + troop.count)
  }
  return Array.from(map.entries()).map(([ code, count ]) => ({
    code: code as TroopEntity['code'],
    count,
  }))
}

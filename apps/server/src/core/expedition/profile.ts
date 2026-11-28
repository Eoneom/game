import { attackContribution } from '#core/combat/troop-combat'
import type { TroopProfile } from '#core/expedition/type'
import type { TroopCode } from '#core/troop/constant/code'
import type { TroopRole } from '#core/troop/constant/role'
import { TroopService } from '#core/troop/service'

/** The expedition's troops at arrival (slice 049): counts per role, attack as in the spy estimate, carry capacity. */
export const buildTroopProfile = ({
  troops,
  carrier_capacity_multiplier,
}: {
  troops: { code: TroopCode, count: number }[]
  carrier_capacity_multiplier: number
}): TroopProfile => {
  const roles: Partial<Record<TroopRole, number>> = {}
  let combat_attack = 0
  for (const troop of troops) {
    if (troop.count <= 0) {
      continue
    }
    const role = TroopService.roleFor(troop.code)
    roles[role] = (roles[role] ?? 0) + troop.count
    combat_attack += attackContribution({
      code: troop.code,
      count: troop.count,
    })
  }
  return {
    troops: troops.filter(troop => troop.count > 0).map(troop => ({
      code: troop.code,
      count: troop.count,
    })),
    roles,
    combat_attack: Math.round(combat_attack),
    transport_capacity: TroopService.getTotalTransportCapacity({
      troops,
      carrier_capacity_multiplier,
    }),
  }
}

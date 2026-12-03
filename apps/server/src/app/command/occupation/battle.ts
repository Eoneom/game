import { Factory } from '#adapter/factory'
import {
  endOccupation,
  sendRowsHome,
} from '#app/command/occupation/end'
import { loadPlace } from '#app/command/occupation/shared'
import { startOccupation } from '#app/command/occupation/start'
import type { SettlementRef } from '#app/port/repository/occupation'
import type { ReportBattleOccupation } from '#core/combat/type/report-battle-metadata'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type {
  AttackMode,
  TributeStock,
} from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'

/**
 * The occupation side of an attack on a city or a permanent outpost (slice 070 §2.2, §3.1, §5.4), after the troops,
 * the stock and the wreckage are written, in the outcome transaction:
 * - allied non-combat survivors of a lost place go home;
 * - a won « Occuper » attack starts an occupation (the haul is its first tribute);
 * - a battle won against an occupation garrison passes the occupation on (« Occuper », resistance kept, no répit) or
 *   frees the place (« Piller », or a horde: `garrison_destroyed`).
 * Returns what the battle report says about it.
 */
export async function afterSettlementBattle({
  settlement,
  reinforcement_home,
  garrison_occupation,
  attacker_wins,
  horde,
  mode,
  attacker_player_id,
  combat_strategy,
  tribute,
  battle_id,
  at,
}: {
  settlement: SettlementRef
  reinforcement_home: string[]
  garrison_occupation: Occupation | null
  attacker_wins: boolean
  horde: boolean
  mode: AttackMode | null
  attacker_player_id: string
  combat_strategy: CombatStrategy
  tribute: TributeStock
  battle_id: string
  at: number
}): Promise<Partial<ReportBattleOccupation>> {
  const repository = Factory.getRepository()
  const place = await loadPlace(settlement)

  for (const player_id of reinforcement_home) {
    const rows = await repository.troop.listInCell({
      cell_id: place.cell_id,
      player_id,
    })
    await sendRowsHome({
      player_id,
      rows,
      from: place.coordinates,
      at,
    })
  }

  if (!attacker_wins) {
    return {}
  }
  if (garrison_occupation && (horde || mode === 'raid')) {
    await endOccupation({
      occupation: garrison_occupation,
      reason: 'garrison_destroyed',
      at,
      battle_id,
    })
    return {
      occupation_id: garrison_occupation.id,
      ended: 'garrison_destroyed',
    }
  }
  if (mode !== 'occupy' || horde) {
    return {}
  }
  if (garrison_occupation) {
    // A third-faction takeover: the old tribute returns to the place, the resistance carries over.
    await endOccupation({
      occupation: garrison_occupation,
      reason: 'replaced',
      at,
      battle_id,
    })
  }
  const { occupation } = await startOccupation({
    place,
    occupier_player_id: attacker_player_id,
    combat_strategy,
    tribute,
    ...(garrison_occupation ? { resistance: garrison_occupation.resistance } : {}),
    battle_id,
    at,
  })
  return {
    occupation_id: occupation.id,
    started: true,
    ...(garrison_occupation ? { ended: 'replaced' as const } : {}),
  }
}

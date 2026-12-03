import { Factory } from '#adapter/factory'
import { writeOccupationReports } from '#app/command/occupation/report'
import {
  emitOccupationStarted,
  occupationAudience,
  type OccupiablePlace,
} from '#app/command/occupation/shared'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import {
  DEFAULT_OCCUPATION_POLICY,
  RESISTANCE_START,
  type TributeStock,
} from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import { EMPTY_TRIBUTE } from '#core/occupation/service'
import { id } from '#shared/identification'

/**
 * §3.1, in the outcome transaction of a won « Occuper » attack (or a third-faction takeover, which keeps the
 * resistance): the `occupation` row, the outpost's improvement work paused, the place's disc mapped for the occupier,
 * the reports and events. The survivors already stand on the cell; the relic roll and the haul are the caller's.
 */
export async function startOccupation({
  place,
  occupier_player_id,
  combat_strategy,
  tribute = EMPTY_TRIBUTE,
  resistance = RESISTANCE_START,
  battle_id,
  at,
}: {
  place: OccupiablePlace
  occupier_player_id: string
  combat_strategy: CombatStrategy
  tribute?: TributeStock
  resistance?: number
  battle_id: string | null
  at: number
}): Promise<{ occupation: Occupation, report_ids: Record<string, string> }> {
  const repository = Factory.getRepository()
  const occupation: Occupation = {
    id: id(),
    location_kind: place.ref.kind,
    location_id: place.ref.id,
    cell_id: place.cell_id,
    coordinates: place.coordinates,
    owner_player_id: place.owner_player_id,
    occupier_player_id,
    started_at: at,
    resistance,
    resistance_at: at,
    policy: DEFAULT_OCCUPATION_POLICY,
    combat_strategy,
    tribute: { ...tribute },
    sabotage_carry: 0,
    sabotage_pending: {},
    sabotage_reported_at: at,
    sabotage_reported_resistance: resistance,
    revolt_cooldown_until: null,
    tribute_hauled: 0,
    start_battle_id: battle_id,
    ended_at: null,
    end_reason: null,
  }
  await repository.occupation.save(occupation)

  // §3.1 step 4: an outpost's improvement work waits (a city project is held by its finish job, extended at the end).
  if (place.ref.kind === 'outpost') {
    const work = await repository.terraform.findWorkByOutpost(place.ref.id)
    if (work && work.status === 'working') {
      await repository.terraform.saveWork({
        ...work,
        status: 'paused',
        remaining_ms: Math.max(0, (work.finish_at ?? at) - at),
        finish_at: null,
      })
    }
  }

  // §3.4: the occupier maps the place's disc (slice 064); its vision radius 1 comes from the open occupation.
  await Factory.getFogPort().onSettlementChanged({
    coordinates: place.coordinates,
    at,
    gained: {
      player_id: occupier_player_id,
      kind: place.ref.kind,
    },
  })

  const report_ids = await writeOccupationReports({
    occupation,
    name: place.name,
    player_ids: [
      place.owner_player_id,
      occupier_player_id,
    ],
    metadata: {
      event: 'started',
      battle_id,
      end_reason: null,
      duration_ms: null,
      tribute_hauled: 0,
      tribute_returned: null,
      policy: occupation.policy,
      previous_policy: null,
    },
    at,
  })
  emitOccupationStarted({
    occupation,
    name: place.name,
    audience: await occupationAudience(occupation),
    report_ids,
  })
  return {
    occupation,
    report_ids,
  }
}

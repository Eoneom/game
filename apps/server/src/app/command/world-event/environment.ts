import { Factory } from '#adapter/factory'
import { createWorldEventReport } from '#app/command/world-event/shared'
import { regionContains } from '#core/world-event/region'
import type { WorldEventRecord } from '#core/world-event/type'

/**
 * Start of a « Tempête radioactive » or a « Brume » (slice 053 §2): the effects come from the modifier cache (reloaded
 * after the commit); each human player with a city or an outpost inside the region gets a `world_event` report.
 */
export async function startEnvironment({
  event,
  at,
}: {
  event: WorldEventRecord
  at: number
}): Promise<WorldEventRecord> {
  const region = event.region
  if (!region) {
    return event
  }
  const settlements = (await Factory.getRepository().world_event.listHumanSettlements())
    .filter(settlement => regionContains(region, settlement.coordinates))
  const by_player = new Map<string, typeof settlements>()
  for (const settlement of settlements) {
    by_player.set(settlement.player_id, [
      ...(by_player.get(settlement.player_id) ?? []),
      settlement,
    ])
  }
  for (const [
    player_id,
    locations,
  ] of by_player) {
    await createWorldEventReport({
      player_id,
      world_event_id: event.id,
      at,
      coordinates: region.center,
      metadata: {
        kind: 'environment',
        code: event.code,
        region,
        ends_at: event.ends_at,
        locations: locations.map(location => ({
          name: location.name,
          coordinates: location.coordinates,
        })),
      },
    })
  }
  return event
}

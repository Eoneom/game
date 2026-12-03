import { Factory } from '#adapter/factory'
import type { MapSighting } from '#app/port/repository/map-knowledge'
import { AppEvent } from '#core/events'
import { MapKnowledge } from '#core/world/fog/knowledge'

/**
 * Leave, kick, dissolve (slice 064 §8): before the membership ends, each departing member keeps the alliance's map as
 * it is now (the union of the members' bitmaps and their latest sightings). Copied cells count in no counter and
 * record no contact; En vue from former allies ends with the membership.
 */
export async function copyAllianceKnowledge({
  departed_ids,
  member_ids,
  at,
}: {
  departed_ids: string[]
  member_ids: string[]
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  const everyone = [ ...new Set([
    ...member_ids,
    ...departed_ids,
  ]) ]
  if (everyone.length < 2 || departed_ids.length === 0) {
    return
  }
  const [
    maps,
    sightings,
  ] = await Promise.all([
    repository.map_knowledge.getMany(everyone),
    repository.map_knowledge.listSightings({ player_ids: everyone }),
  ])
  const union = maps.reduce((all, map) => all.union(map.knowledge), MapKnowledge.empty())
  const indices = [ ...union.indices() ]
  const latest = new Map<string, MapSighting>()
  for (const row of sightings) {
    const key = `${row.coordinates.x}:${row.coordinates.y}:${row.kind}`
    const known = latest.get(key)
    if (!known || known.seen_at < row.seen_at) {
      latest.set(key, row)
    }
  }
  for (const player_id of departed_ids) {
    await repository.map_knowledge.reveal({
      player_id,
      indices,
      at,
    })
    await repository.map_knowledge.upsertSightings([ ...latest.values() ]
      .filter(row => row.owner_player_id !== player_id)
      .map(row => ({
        ...row,
        player_id,
      })))
  }
  Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldKnowledgeChanged, { player_ids: everyone }))
}

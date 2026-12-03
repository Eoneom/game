import { Factory } from '#adapter/factory'
import { emitPostUpdated } from '#app/command/troop/post/shared'
import { listKnowledgeMembers } from '#app/query/world/knowledge'
import type { TroopEntity } from '#core/troop/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostService } from '#core/troop/post/service'
import { TroopService } from '#core/troop/service'
import type { Resource } from '#shared/resource'
import { id } from '#shared/identification'

/**
 * Slice 064 §5: an explore party (or an expedition's survivors) stays « En reconnaissance » when it is scout-only,
 * carries nothing, belongs to a human and stands on a cell with no settlement and no other player's stationary
 * troops. Its troops merge into the player's stationary troops on the cell, the movement row goes (its slot becomes
 * the post's) and the post is created, or its stay reset to 24 h when one is already there.
 */
export async function stayInReconnaissance({
  movement,
  troops,
  cargo,
  at,
}: {
  movement: MovementEntity
  troops: TroopEntity[]
  cargo: Resource
  at: number
}): Promise<FieldPost | null> {
  const repository = Factory.getRepository()
  const owner = await repository.player.get(movement.player_id)
  if (owner.system_controlled) {
    return null
  }
  const cell = await repository.cell.getCell({ coordinates: movement.destination })
  const [
    city,
    outpost,
    on_cell,
  ] = await Promise.all([
    repository.city.searchByCell({ cell_id: cell.id }),
    repository.outpost.searchByCell({ cell_id: cell.id }),
    repository.troop.listAllInCell({ cell_id: cell.id }),
  ])
  const stationary = on_cell.filter(troop => troop.movement_id === null && troop.count > 0)
  const may_stay = FieldPostService.canStay({
    troops,
    cargo,
    system_controlled: owner.system_controlled,
    cell_has_settlement: Boolean(city || outpost),
    cell_has_foreign_troops: stationary.some(troop => troop.player_id !== movement.player_id),
  })
  if (!may_stay) {
    return null
  }

  const own_on_cell = stationary.filter(troop => troop.player_id === movement.player_id)
  const merged = TroopService.mergeTroopsInCell({
    movement_troops: troops.filter(troop => troop.count > 0),
    destination_troops: own_on_cell,
    cell_id: cell.id,
  })
  const kept_ids = new Set(merged.map(troop => troop.id))
  await Promise.all([
    ...merged.map(troop => repository.troop.updateOne(troop, { upsert: true })),
    ...troops.filter(troop => !kept_ids.has(troop.id)).map(troop => repository.troop.delete(troop.id)),
  ])
  await repository.movement.delete(movement.id)

  const existing = await repository.field_post.findOnCell({
    player_id: movement.player_id,
    cell_id: cell.id,
  })
  const post: FieldPost = existing
    ? FieldPostService.merge(existing, {
      kind: 'reconnaissance',
      cargo,
      resume: null,
      at,
    })
    : FieldPostService.create({
      id: id(),
      player_id: movement.player_id,
      cell_id: cell.id,
      coordinates: cell.coordinates,
      at,
      kind: 'reconnaissance',
    })
  await repository.field_post.save(post)
  await Factory.getJobQueue().scheduleFieldPostExpire({
    post_id: post.id,
    execute_at: post.expires_at,
  })
  emitPostUpdated({
    post,
    event: existing ? 'merged' : 'arrived',
    vision_changed: !existing,
    member_ids: await listKnowledgeMembers(movement.player_id),
  })
  if (!existing) {
    await Factory.getTerritoryPort().onPostAppeared({
      post,
      at,
    })
  }
  return post
}

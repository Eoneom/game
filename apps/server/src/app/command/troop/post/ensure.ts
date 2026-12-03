import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { adoptFieldStack } from '#app/command/troop/post/merge'
import { FIELD_POSTS_BACKFILL_KEY } from '#app/port/repository/data-backfill'

/**
 * Boot data step (slice 068 §14), before the HTTP server listens: every human player's stationary troops on a cell
 * without a settlement and without a post become a `halt` post (24 h from now, no resume order, no cargo), silently.
 * There is no free permanent parking any more. Runs once (`data_backfill` key `field_posts`).
 */
export async function ensureFieldPosts({ at }: { at: number }): Promise<{ created: number, ran: boolean }> {
  return runCommand('troop:post:ensure', async () => {
    const repository = Factory.getRepository()
    const state = await repository.data_backfill.getForUpdate({ key: FIELD_POSTS_BACKFILL_KEY })
    if (state?.done_at) {
      return {
        created: 0,
        ran: false,
      }
    }
    // `listFieldStacks` already leaves out cells holding a city or an outpost.
    const stacks = await repository.troop.listFieldStacks()
    const owners = await repository.player.listByIds([ ...new Set(stacks.map(troop => troop.player_id)) ])
    const humans = new Set(owners.filter(owner => !owner.system_controlled).map(owner => owner.id))
    const cells = new Map<string, { player_id: string, cell_id: string, coordinates: { x: number, y: number } }>()
    for (const troop of stacks) {
      if (!humans.has(troop.player_id) || !troop.cell_id) {
        continue
      }
      cells.set(`${troop.player_id}@${troop.cell_id}`, {
        player_id: troop.player_id,
        cell_id: troop.cell_id,
        coordinates: troop.coordinates,
      })
    }
    let created = 0
    for (const stack of cells.values()) {
      if (await repository.field_post.findOnCell({
        player_id: stack.player_id,
        cell_id: stack.cell_id,
      })) {
        continue
      }
      await adoptFieldStack({
        ...stack,
        at,
      })
      created++
    }
    await repository.data_backfill.markDone({
      key: FIELD_POSTS_BACKFILL_KEY,
      at,
    })
    Factory.getLogger('app:command:troop:post').info('field posts ensured', { created })
    return {
      created,
      ran: true,
    }
  })
}

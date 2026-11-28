import { Factory } from '#adapter/factory'
import { buildGuildJobViews } from '#app/query/guild/view'
import { GuildService } from '#core/guild/service'
import type { GuildBoardDataResponse } from '@eoneom/api-client/src/endpoints/guild/shared'

const RECENT_JOBS = 30

/** `GET /guild/board/:guild_code` (§6): the open jobs of that guild in the viewer's faction, and the viewer's own. */
export async function getGuildBoard({
  player_id,
  guild_code,
}: {
  player_id: string
  guild_code: string
}): Promise<GuildBoardDataResponse> {
  GuildService.assertGuildCode(guild_code)
  const repository = Factory.getRepository()
  const membership = await repository.guild.getMembership(player_id)
  const [
    open,
    posted,
    taken,
  ] = await Promise.all([
    repository.guild.listJobs({
      faction_code: membership.faction_code,
      guild_code,
      statuses: [ 'open' ],
    }),
    repository.guild.listJobs({
      requester_id: player_id,
      limit: RECENT_JOBS,
    }),
    repository.guild.listJobs({
      taker_id: player_id,
      limit: RECENT_JOBS,
    }),
  ])
  const viewer = {
    player_id,
    guild_code: membership.guild_code,
  }
  return {
    guild_code,
    open: await buildGuildJobViews(open, viewer),
    posted: await buildGuildJobViews(posted, viewer),
    taken: await buildGuildJobViews(taken, viewer),
  }
}

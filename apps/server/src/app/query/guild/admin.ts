import { Factory } from '#adapter/factory'
import { buildGuildJobViews } from '#app/query/guild/view'
import { GuildService } from '#core/guild/service'
import { now } from '#shared/time'
import type { AdminGuildsResponse } from '@eoneom/api-client/src/endpoints/admin/guilds'

type AdminGuildsData = Extract<AdminGuildsResponse, { status: 'ok' }>['data']

/** `GET /admin/guilds` (§6): members per guild and faction, boosts, records, and the open and taken jobs. */
export async function getAdminGuilds(): Promise<AdminGuildsData> {
  const repository = Factory.getRepository()
  const at = now()
  const members = await repository.guild.listMembers({})
  const jobs = await repository.guild.listJobs({
    statuses: [
      'open',
      'taken',
    ] 
  })
  const players = await repository.player.listByIds(members.map(member => member.player_id))
  const name = (player_id: string) => players.find(player => player.id === player_id)?.name ?? '?'
  const views = await buildGuildJobViews(jobs, {
    player_id: '',
    guild_code: null,
  })
  const humans = (await repository.player.searchHumansByNamePrefix({
    prefix: '',
    limit: 500,
  })).filter(player => !members.some(member => member.player_id === player.id))
  const watched = (await Promise.all(humans.map(player => repository.guild.getMembership(player.id))))
    .filter(entry => entry.change_count > 0 || entry.strikes.at.length > 0)
  return {
    members: members.map(member => ({
      player_id: member.player_id,
      name: name(member.player_id),
      faction_code: member.faction_code,
      guild_code: member.guild_code as NonNullable<typeof member.guild_code>,
      joined_at: member.joined_at,
      boost_steps: member.boost_steps,
      change_count: member.change_count,
      strikes: GuildService.recentStrikeCount(member.strikes, at),
      ban_until: member.strikes.ban_until && member.strikes.ban_until > at ? member.strikes.ban_until : null,
      delivered: member.state.delivered,
      failed: member.state.failed,
    })),
    watched: watched.map(entry => ({
      player_id: entry.player_id,
      name: humans.find(player => player.id === entry.player_id)?.name ?? '?',
      faction_code: entry.faction_code,
      change_count: entry.change_count,
      cooldown_ends_at: (() => {
        const ends = GuildService.cooldownEndsAt(entry)
        return ends !== null && ends > at ? ends : null
      })(),
      strikes: GuildService.recentStrikeCount(entry.strikes, at),
    })),
    jobs: views.map((view, index) => ({
      ...view,
      faction_code: jobs[index].faction_code,
    })),
  }
}

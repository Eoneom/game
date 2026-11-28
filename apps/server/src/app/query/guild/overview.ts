import { Factory } from '#adapter/factory'
import {
  GUILD_CONTENT,
  exclusiveText,
  guildName,
} from '#content/guilds/index'
import { BuildingCode } from '#core/building/constant/code'
import {
  DIRECT_GUILD_SERVICES,
  GUILD_CODES,
  GUILD_SERVICE_CODES,
  GuildCode,
  serviceGuild,
} from '#core/guild/constant/code'
import { guildExclusives } from '#core/guild/constant/exclusive'
import {
  GUILD_BOOST_MAX_STEPS,
  GUILD_COOLDOWN_PER_CHANGE_MS,
  GUILD_SERVICE_MIN_REWARD,
  HOUSE_DAILY_UNITS_PER_LEVEL,
  MAPPER_COOLDOWN_MS,
  ROAD_COOLDOWN_MS,
  TRANSFER_COOLDOWN_MS,
} from '#core/guild/constant/rules'
import { GuildService } from '#core/guild/service'
import { objectivePeriod } from '#core/objective/period'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { now } from '#shared/time'
import type {
  GuildCatalogueEntry,
  GuildOverviewDataResponse,
} from '@eoneom/api-client/src/endpoints/guild/shared'

const nextAt = (used_at: number | undefined, cooldown_ms: number, at: number): number | null => {
  if (!used_at) {
    return null
  }
  const available = used_at + scaleGameDurationMs(cooldown_ms)
  return available > at ? available : null
}

/** `GET /guild` (§6): the eight guilds in the viewer's faction names, and the viewer's guild, boost, cooldown, strikes. */
export async function getGuildOverview({ player_id }: { player_id: string }): Promise<GuildOverviewDataResponse> {
  const repository = Factory.getRepository()
  const at = now()
  const membership = await repository.guild.getMembership(player_id)
  const faction_code = membership.faction_code
  const [
    members,
    taken_jobs,
    open_jobs_posted,
    max_levels,
  ] = await Promise.all([
    repository.guild.listMembers({ faction_code }),
    repository.guild.countJobs({
      taker_id: player_id,
      statuses: [ 'taken' ],
    }),
    repository.guild.countJobs({
      requester_id: player_id,
      statuses: [ 'open' ],
    }),
    repository.building.getMaxLevelsForPlayer({ player_id }),
  ])

  const guilds: GuildCatalogueEntry[] = GUILD_CODES.map((code: GuildCode) => {
    const rules = GUILD_CONTENT.rules.guilds[code]
    return {
      code,
      name: guildName(faction_code, code),
      neutral_name: rules.neutral_name,
      description: GUILD_CONTENT.factions[faction_code]?.guilds[code].description ?? '',
      domain: rules.domain,
      passive: rules.passive,
      boost: rules.boost,
      boost_step: GuildService.boostStep(code),
      exclusives: guildExclusives(code).map(({
        kind, code: exclusive_code 
      }) => {
        const text = exclusiveText(faction_code, exclusive_code)
        return {
          kind,
          code: exclusive_code,
          name: text?.name ?? exclusive_code,
          description: text?.description ?? '',
          effect: GUILD_CONTENT.rules.exclusives[exclusive_code]?.effect ?? '',
        }
      }),
      services: GUILD_SERVICE_CODES.filter(service => serviceGuild(service) === code).map(service => ({
        code: service,
        name: GUILD_CONTENT.rules.services[service].name,
        description: GUILD_CONTENT.rules.services[service].description,
        min_reward: GUILD_SERVICE_MIN_REWARD[service],
        deadline_ms: GuildService.deadlineMs(service),
        direct: DIRECT_GUILD_SERVICES.has(service),
      })),
      members: members.filter(member => member.guild_code === code).length,
    }
  })

  const steps = membership.boost_steps
  const day = objectivePeriod({
    at,
    kind: 'daily',
  })
  const house_level = membership.guild_code === GuildCode.MERCHANTS ? max_levels[BuildingCode.MERCHANTS_HOUSE] ?? 0 : 0
  const agreement = membership.state.research_agreement
  return {
    faction_code,
    guilds,
    membership: {
      guild_code: membership.guild_code,
      joined_at: membership.joined_at,
      boost_steps: steps,
      boost_multiplier: GuildService.boostMultiplier(membership.guild_code, steps),
      boost_max_steps: GUILD_BOOST_MAX_STEPS,
      boost_step_costs: Array.from({ length: GUILD_BOOST_MAX_STEPS - steps }, (_, index) => GuildService.boostCost(steps + index, 1)),
      next_fade_at: day.end,
      change_count: membership.change_count,
      cooldown_ends_at: (() => {
        const ends = GuildService.cooldownEndsAt(membership)
        return ends !== null && ends > at ? ends : null
      })(),
      leave_cooldown_ms: scaleGameDurationMs(GUILD_COOLDOWN_PER_CHANGE_MS * (membership.change_count + 1)),
      strikes: GuildService.recentStrikeCount(membership.strikes, at),
      ban_until: membership.strikes.ban_until && membership.strikes.ban_until > at ? membership.strikes.ban_until : null,
      delivered: membership.state.delivered,
      failed: membership.state.failed,
      requested_delivered: membership.state.requested_delivered,
      requested_failed: membership.state.requested_failed,
      research_agreement: agreement && agreement.until > at ? agreement : null,
      transfer_available_at: nextAt(membership.state.transfer_used_at, TRANSFER_COOLDOWN_MS, at),
      raise_available_at: membership.state.raise_busy_until && membership.state.raise_busy_until > at ? membership.state.raise_busy_until : null,
      road_available_at: nextAt(membership.state.road_used_at, ROAD_COOLDOWN_MS, at),
      mapper_available_at: nextAt(membership.state.mapper_used_at, MAPPER_COOLDOWN_MS, at),
      house_used: membership.state.house_day === day.key ? membership.state.house_used ?? 0 : 0,
      house_limit: HOUSE_DAILY_UNITS_PER_LEVEL * house_level,
      house_rate: house_level > 0 ? GuildService.houseRate(house_level) : 0,
    },
    taken_jobs,
    open_jobs_posted,
  }
}

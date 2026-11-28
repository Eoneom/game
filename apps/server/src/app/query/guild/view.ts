import { Factory } from '#adapter/factory'
import { GUILD_CONTENT } from '#content/guilds/index'
import {
  type GuildCode,
  GuildServiceCode,
} from '#core/guild/constant/code'
import { GuildService } from '#core/guild/service'
import type { GuildJob } from '#core/guild/type'
import type { Coordinates } from '#core/world/value/coordinates'
import type {
  GuildJobParamsView,
  GuildJobView,
  GuildPlaceView,
} from '@eoneom/api-client/src/endpoints/guild/shared'

interface Viewer {
  player_id: string
  guild_code: GuildCode | null
}

/** Player names, alliance tags and records needed to show a list of jobs. */
async function loadPeople(jobs: GuildJob[]): Promise<Map<string, { name: string, tag: string | null, delivered: number, failed: number }>> {
  const repository = Factory.getRepository()
  const ids = [
    ...new Set(jobs.flatMap(job => [
      job.requester_id,
      ...(job.taker_id ? [ job.taker_id ] : []) 
    ])) 
  ]
  if (ids.length === 0) {
    return new Map()
  }
  const [
    players,
    tags,
    memberships,
  ] = await Promise.all([
    repository.player.listByIds(ids),
    repository.alliance.listTagsByPlayerIds(ids),
    Promise.all(ids.map(player_id => repository.guild.getMembership(player_id))),
  ])
  return new Map(players.map(player => {
    const membership = memberships.find(entry => entry.player_id === player.id)
    return [
      player.id,
      {
        name: player.name,
        tag: tags.find(entry => entry.player_id === player.id)?.tag ?? null,
        delivered: membership?.state.requested_delivered ?? 0,
        failed: membership?.state.requested_failed ?? 0,
      },
    ]
  }))
}

async function place({
  city_id,
  coordinates,
  show_coordinates,
}: {
  city_id?: string
  coordinates?: Coordinates
  show_coordinates: boolean
}): Promise<GuildPlaceView> {
  const repository = Factory.getRepository()
  try {
    if (city_id) {
      const city = await repository.city.get(city_id)
      const cell = await repository.cell.getById(city.cell_id)
      const owner = await repository.player.get(city.player_id)
      return {
        name: city.name,
        owner_name: owner.name,
        coordinates: show_coordinates ? cell.coordinates : null,
      }
    }
  } catch {
    // The city is gone: shown without name.
  }
  return {
    name: null,
    owner_name: null,
    coordinates: show_coordinates && coordinates ? coordinates : null,
  }
}

async function paramsView(job: GuildJob, show_coordinates: boolean): Promise<GuildJobParamsView> {
  const params = job.params
  switch (params.service) {
  case GuildServiceCode.ASSISTED_BUILD:
    return {
      city: await place({
        city_id: params.city_id,
        show_coordinates 
      }),
      hours: params.hours,
      engineers: params.engineers,
    }
  case GuildServiceCode.RAISE:
    return {
      city: await place({
        city_id: params.city_id,
        show_coordinates 
      }),
      building_code: params.building_code,
    }
  case GuildServiceCode.KNOWLEDGE_TRANSFER:
    return {
      technology_code: params.technology_code,
      level: params.requester_level,
    }
  case GuildServiceCode.RESEARCH_AGREEMENT:
    return { days: params.days }
  case GuildServiceCode.ORDER:
    return {
      city: await place({
        city_id: params.city_id,
        show_coordinates 
      }),
      resources: params.resources,
    }
  case GuildServiceCode.CONVERSION:
    return {
      city: await place({
        city_id: params.city_id,
        show_coordinates 
      }),
      from: params.from,
      to: params.to,
      amount: params.amount,
      expected: job.waiting_for.expected ?? null,
    }
  case GuildServiceCode.TRANSPORT:
    return {
      city: await place({
        city_id: params.origin_city_id,
        show_coordinates 
      }),
      destination: await place({
        city_id: params.destination_city_id,
        show_coordinates 
      }),
      resources: params.resources,
    }
  case GuildServiceCode.REPATRIATION:
    return {
      source: await place({
        coordinates: params.source,
        show_coordinates 
      }),
      source_kind: params.source_kind,
      city: await place({
        city_id: params.city_id,
        show_coordinates 
      }),
    }
  case GuildServiceCode.PAID_REINFORCEMENT:
    return {
      city: await place({
        city_id: params.city_id,
        show_coordinates 
      }),
      min_power: params.min_power,
      hours: params.hours,
    }
  case GuildServiceCode.COMMISSIONED_RAID:
    return {
      target: await place({
        city_id: params.target_city_id,
        show_coordinates 
      }) 
    }
  case GuildServiceCode.REPAIR:
    return {
      city: await place({
        city_id: params.city_id,
        show_coordinates 
      }),
      lost: params.lost,
    }
  case GuildServiceCode.FORTIFICATION:
    return {
      city: await place({
        city_id: params.city_id,
        show_coordinates 
      }),
      defense_code: params.defense_code,
      count: params.count,
    }
  case GuildServiceCode.COMMISSIONED_EXPEDITION:
    return {
      target: await place({
        coordinates: params.coordinates,
        show_coordinates 
      }) 
    }
  case GuildServiceCode.SCOUTING:
    return {
      target: await place({
        coordinates: params.coordinates,
        show_coordinates 
      }),
      radius: params.radius,
    }
  case GuildServiceCode.COMMISSIONED_SPY:
    return {
      target: await place({
        coordinates: params.target,
        show_coordinates 
      }) 
    }
  case GuildServiceCode.SALVAGE:
    return {
      source: await place({
        coordinates: params.cell,
        show_coordinates 
      }),
      city: await place({
        city_id: params.city_id,
        show_coordinates 
      }),
    }
  }
}

/** Board entries as the viewer sees them (§5 « Board view »): coordinates for that guild's members and the parties only. */
export async function buildGuildJobViews(jobs: GuildJob[], viewer: Viewer): Promise<GuildJobView[]> {
  const people = await loadPeople(jobs)
  return Promise.all(jobs.map(async job => {
    const requester = people.get(job.requester_id)
    const taker = job.taker_id ? people.get(job.taker_id) : null
    const involved = job.requester_id === viewer.player_id || job.taker_id === viewer.player_id
    const show_coordinates = involved || viewer.guild_code === job.guild_code
    return {
      id: job.id,
      guild_code: job.guild_code,
      service_code: job.service_code,
      service_name: GUILD_CONTENT.rules.services[job.service_code].name,
      status: job.status,
      requester: {
        id: job.requester_id,
        name: requester?.name ?? '?',
        alliance_tag: requester?.tag ?? null,
        delivered: requester?.delivered ?? 0,
        failed: requester?.failed ?? 0,
      },
      taker: job.taker_id && taker
        ? {
          id: job.taker_id,
          name: taker.name,
          alliance_tag: taker.tag,
        }
        : null,
      params: await paramsView(job, show_coordinates),
      reward_water: job.reward_water,
      payout_water: GuildService.payout(job.reward_water).paid,
      held: {
        plastic: job.escrow.plastic,
        mushroom: job.escrow.mushroom,
        plasma: job.escrow.plasma,
      },
      posted_at: job.posted_at,
      taken_at: job.taken_at,
      deadline_at: job.deadline_at,
      deadline_ms: GuildService.deadlineMs(job.service_code),
      resolved_at: job.resolved_at,
      progress: involved
        ? {
          stage: job.waiting_for.stage ?? null,
          stay_since: job.waiting_for.stay_since ?? null,
          complete_at: job.waiting_for.complete_at ?? null,
        }
        : null,
      mine: job.requester_id === viewer.player_id,
      taken_by_me: job.taker_id === viewer.player_id,
    }
  }))
}

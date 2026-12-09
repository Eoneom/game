import type {
  WorldEventClearingView,
  HordeDetailView,
  WorldEventListView,
  WorldEventView,
} from '#core/world-event/view'
import { Factory } from '#app/factory'
import { sizeHordeFor } from '#app/query/world-event/horde-sizing'
import {
  byKindThenStart,
  toWorldEventView,
} from '#app/query/world-event/view'
import { WORLD_EVENT_RECENT_LIMIT } from '#core/world-event/constant/rules'
import { WorldEventError } from '#core/world-event/error'
import { waveCount } from '#core/world-event/horde'
import {
  destroyedRatio,
  hordeTier,
} from '#core/world-event/score'
import type { WorldEventRecord } from '#core/world-event/type'
import { gameTimeScale } from '#shared/game-time-scale'
import { FactionCode } from '#core/faction/constant/code'

/**
 * The Trouées not yet ended of the storms and mists among `events` (slice 076), with their launcher's name and
 * alliance tag, keyed by event. Public, like regions.
 */
export async function clearingViews(player_id: string, events: WorldEventRecord[], at: number): Promise<Record<string, WorldEventClearingView[]>> {
  const repository = Factory.getRepository()
  const ids = events.filter(event => event.code === 'radioactive_storm' || event.code === 'mist').map(event => event.id)
  if (ids.length === 0) {
    return {}
  }
  const clearings = (await repository.world_event.listClearings(ids)).filter(clearing => clearing.refunded_at === null && clearing.ends_at > at)
  if (clearings.length === 0) {
    return {}
  }
  const launchers = [ ...new Set(clearings.map(clearing => clearing.player_id)) ]
  const [
    players,
    tags,
  ] = await Promise.all([
    repository.player.listByIds(launchers),
    repository.alliance.listTagsByPlayerIds(launchers),
  ])
  const by_event: Record<string, WorldEventClearingView[]> = {}
  for (const clearing of clearings) {
    const list = by_event[clearing.world_event_id] ?? []
    by_event[clearing.world_event_id] = list
    list.push({
      id: clearing.id,
      center: clearing.center,
      radius: clearing.radius,
      starts_at: clearing.starts_at,
      ends_at: clearing.ends_at,
      player_name: players.find(player => player.id === clearing.player_id)?.name ?? '',
      alliance_tag: tags.find(tag => tag.player_id === clearing.player_id)?.tag ?? null,
      mine: clearing.player_id === player_id,
    })
  }
  return by_event
}

async function viewerOf(player_id: string, events: WorldEventRecord[], at: number) {
  const repository = Factory.getRepository()
  const player = await repository.player.get(player_id)
  const caravan_lots_sold: Record<string, number> = {}
  for (const event of events.filter(candidate => candidate.code === 'merchant_caravan')) {
    caravan_lots_sold[event.id] = (await repository.world_event.getParticipant({
      world_event_id: event.id,
      player_id,
    }))?.lots_sold ?? 0
  }
  return {
    faction_code: player.faction_code,
    caravan_lots_sold,
    clearings: await clearingViews(player_id, events, at),
  }
}

/** `GET /world-event` (slice 053): announced and active events, then the last 20 finished. */
export async function listWorldEvents({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<WorldEventListView> {
  const repository = Factory.getRepository()
  const [
    current,
    recent,
  ] = await Promise.all([
    repository.world_event.listByStatuses([
      'announced',
      'active',
    ]),
    repository.world_event.listRecentFinished(WORLD_EVENT_RECENT_LIMIT),
  ])
  const viewer = await viewerOf(player_id, current, at)
  return {
    current: await Promise.all([ ...current ].sort(byKindThenStart).map(event => toWorldEventView(event, viewer, at))),
    recent: await Promise.all(recent.map(event => toWorldEventView(event, viewer, at))),
  }
}

/** `GET /world-event/:id`: `scheduled` events do not exist for players. */
export async function getWorldEvent({
  player_id,
  world_event_id,
  at,
}: {
  player_id: string
  world_event_id: string
  at: number
}): Promise<WorldEventView> {
  const event = await Factory.getRepository().world_event.getById(world_event_id)
  if (!event || event.status === 'scheduled') {
    throw new Error(WorldEventError.NOT_FOUND)
  }
  return toWorldEventView(event, await viewerOf(player_id, [ event ], at), at)
}

/**
 * `GET /world-event/:id/horde`: the viewer's cities with their power and next wave size, wave results, alliance
 * cities to reinforce, scores and the server ratio.
 */
export async function getHordeDetail({
  player_id,
  world_event_id,
}: {
  player_id: string
  world_event_id: string
}): Promise<HordeDetailView> {
  const repository = Factory.getRepository()
  const event = await repository.world_event.getById(world_event_id)
  if (!event || event.status === 'scheduled') {
    throw new Error(WorldEventError.NOT_FOUND)
  }
  if (event.code !== 'ash_night') {
    throw new Error(WorldEventError.WRONG_KIND)
  }
  const wave_count = waveCount(event.ends_at - event.starts_at, gameTimeScale)
  const spawned = event.state.waves?.length ?? 0
  const next_wave = event.status === 'active' || event.status === 'announced' ? spawned : wave_count
  const difficulty = event.params.difficulty ?? 1
  const horde_player = (await repository.player.listSystemControlled()).find(player => player.faction_code === FactionCode.THE_ASH_LITURGY)

  const settlements = (await repository.world_event.listHumanSettlements()).filter(settlement => settlement.kind === 'city')
  const city_counts = new Map<string, number>()
  for (const city of settlements) {
    city_counts.set(city.player_id, (city_counts.get(city.player_id) ?? 0) + 1)
  }
  const size = async (city: typeof settlements[number]) => {
    const sizing = await sizeHordeFor({
      city,
      wave: Math.min(next_wave, wave_count - 1),
      difficulty,
      city_count: city_counts.get(city.player_id) ?? 1,
      horde_player_id: horde_player?.id ?? null,
    })
    return {
      city_power: sizing.city_power,
      next_wave_power: next_wave >= wave_count ? 0 : sizing.horde_power,
    }
  }

  const reports = await repository.world_event.listHordeBattleReports({
    world_event_id,
    player_id,
  })
  const my_cities = await Promise.all(settlements.filter(city => city.player_id === player_id).map(async city => ({
    city_id: city.id,
    name: city.name ?? '',
    coordinates: city.coordinates,
    ...await size(city),
    waves: Array.from({ length: wave_count }, (_, index) => {
      const wave = index + 1
      const report = reports.find(candidate => candidate.city_id === city.id && candidate.wave === wave)
      return {
        wave,
        result: report ? (report.held ? 'held' as const : 'lost' as const) : wave <= spawned ? 'pending' as const : null,
        report_id: report?.report_id ?? null,
      }
    }),
  })))

  const membership = await repository.alliance.findMembership(player_id)
  const members = membership ? await repository.alliance.listMembers(membership.alliance_id) : []
  const member_ids = new Set(members.map(member => member.player_id).filter(id => id !== player_id))
  const member_players = await repository.player.listByIds([ ...member_ids ])
  const name_of = new Map(member_players.map(player => [
    player.id,
    player.name,
  ]))
  const alliance_cities = await Promise.all(settlements.filter(city => member_ids.has(city.player_id)).map(async city => ({
    player_name: name_of.get(city.player_id) ?? '',
    city_id: city.id,
    name: city.name ?? '',
    coordinates: city.coordinates,
    ...await size(city),
  })))

  const participants = await repository.world_event.listParticipants(world_event_id)
  const top_players = await repository.player.listByIds(participants.slice(0, 10).map(participant => participant.player_id))
  const tags = await repository.alliance.listTagsByPlayerIds(participants.map(participant => participant.player_id))
  const tag_of = new Map(tags.map(tag => [
    tag.player_id,
    tag,
  ]))
  const alliance_scores = new Map<string, { tag: string, alliance_id: string, score: number }>()
  for (const participant of participants) {
    const tag = tag_of.get(participant.player_id)
    if (tag) {
      const entry = alliance_scores.get(tag.alliance_id) ?? {
        tag: tag.tag,
        alliance_id: tag.alliance_id,
        score: 0,
      }
      entry.score += participant.score
      alliance_scores.set(tag.alliance_id, entry)
    }
  }
  const ranked_alliances = [ ...alliance_scores.values() ].sort((a, b) => b.score - a.score).slice(0, 10)
  const alliance_names = await Promise.all(ranked_alliances.map(entry => repository.alliance.findById(entry.alliance_id).then(alliance => alliance?.name ?? entry.tag)))
  const index = participants.findIndex(participant => participant.player_id === player_id)
  const me = participants[index]
  const sent = event.state.horde_value_sent ?? 0
  const destroyed = event.state.horde_value_destroyed ?? 0
  const ratio = destroyedRatio(destroyed, sent)

  return {
    event_id: event.id,
    my_cities,
    alliance_cities,
    me: {
      score: me?.score ?? 0,
      rank: index >= 0 ? index + 1 : null,
      waves_held: me?.waves_held ?? 0,
      waves_lost: me?.waves_lost ?? 0,
    },
    top: participants.slice(0, 10).map((participant, position) => ({
      rank: position + 1,
      player_name: top_players.find(player => player.id === participant.player_id)?.name ?? '',
      alliance_tag: tag_of.get(participant.player_id)?.tag ?? null,
      score: participant.score,
    })),
    alliances: ranked_alliances.map((entry, position) => ({
      rank: position + 1,
      tag: entry.tag,
      name: alliance_names[position],
      score: entry.score,
    })),
    server: {
      destroyed_ratio: ratio,
      tier: hordeTier(ratio),
      horde_value_sent: sent,
      horde_value_destroyed: destroyed,
    },
  }
}

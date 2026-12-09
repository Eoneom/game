import type {
  AdminHordePreviewView,
  AdminWorldEvent,
  AdminWorldEventsView,
} from '#core/world-event/admin-view'
import { Factory } from '#app/factory'
import { sizeHordeFor } from '#app/query/world-event/horde-sizing'
import { FactionCode } from '#core/faction/constant/code'
import { SCHEDULED_WORLD_EVENT_CODES } from '#core/world-event/constant/code'
import { destroyedRatio } from '#core/world-event/score'
import type {
  WorldEventClearingRecord,
  WorldEventRecord,
} from '#core/world-event/type'

type AdminClearings = { clearings: WorldEventClearingRecord[], names: Map<string, string> }

/** Every Trouée of these events with its launcher's name (slice 076 admin). */
async function adminClearings(ids: string[]): Promise<AdminClearings> {
  const repository = Factory.getRepository()
  const clearings = await repository.world_event.listClearings(ids)
  const launchers = [ ...new Set(clearings.map(clearing => clearing.player_id)) ]
  const players = launchers.length > 0 ? await repository.player.listByIds(launchers) : []
  return {
    clearings,
    names: new Map(players.map(player => [
      player.id,
      player.name,
    ])),
  }
}

/** Operator view of an event (slice 053 admin): params, state, counts and Trouées (slice 076) included. */
function toAdminWorldEvent(event: WorldEventRecord, counts: { participants: number, movements: number }, { clearings, names }: AdminClearings): AdminWorldEvent {
  return {
    id: event.id,
    kind: event.kind,
    code: event.code,
    status: event.status,
    source: event.source,
    announce_at: event.announce_at,
    starts_at: event.starts_at,
    ends_at: event.ends_at,
    finished_at: event.finished_at,
    region: event.region,
    point: event.point,
    params: event.params as Record<string, unknown>,
    state: event.state as Record<string, unknown>,
    participant_count: counts.participants,
    pending_movement_count: counts.movements,
    destroyed_ratio: event.kind === 'horde' ? destroyedRatio(event.state.horde_value_destroyed ?? 0, event.state.horde_value_sent ?? 0) : null,
    clearings: clearings
      .filter(clearing => clearing.world_event_id === event.id)
      .map(clearing => ({
        id: clearing.id,
        player_id: clearing.player_id,
        player_name: names.get(clearing.player_id) ?? '',
        target_kind: clearing.target_kind,
        target_id: clearing.target_id,
        center: clearing.center,
        radius: clearing.radius,
        cost: clearing.cost,
        starts_at: clearing.starts_at,
        ends_at: clearing.ends_at,
        refunded_at: clearing.refunded_at,
      })),
  }
}

/** `GET /admin/world-event`: every pending event and the last finished ones, scheduler status and next dates. */
export async function listAdminWorldEvents(): Promise<AdminWorldEventsView> {
  const repository = Factory.getRepository()
  const [
    pending,
    recent,
    settings,
  ] = await Promise.all([
    repository.world_event.listByStatuses([
      'scheduled',
      'announced',
      'active',
    ]),
    repository.world_event.listRecentFinished(20),
    repository.world_event.getSettings(),
  ])
  const events = [
    ...pending,
    ...recent,
  ]
  const ids = events.map(event => event.id)
  const [
    participants,
    movements,
    clearings,
  ] = await Promise.all([
    repository.world_event.countParticipants(ids),
    repository.world_event.countMovements(ids),
    adminClearings(ids),
  ])
  const next: Record<string, number | null> = {}
  for (const code of SCHEDULED_WORLD_EVENT_CODES) {
    next[code] = pending.filter(event => event.code === code).map(event => event.starts_at).sort((a, b) => a - b)[0] ?? null
  }
  return {
    events: events.map(event => toAdminWorldEvent(event, {
      participants: participants[event.id] ?? 0,
      movements: movements[event.id] ?? 0,
    }, clearings)),
    scheduler: {
      enabled: settings.scheduler_enabled,
      anchor_at: settings.anchor_at,
      next,
    },
  }
}

/** Counts of one event for the admin actions. */
export async function adminWorldEventView(event: WorldEventRecord): Promise<AdminWorldEvent> {
  const repository = Factory.getRepository()
  const [
    participants,
    movements,
    clearings,
  ] = await Promise.all([
    repository.world_event.countParticipants([ event.id ]),
    repository.world_event.countMovements([ event.id ]),
    adminClearings([ event.id ]),
  ])
  return toAdminWorldEvent(event, {
    participants: participants[event.id] ?? 0,
    movements: movements[event.id] ?? 0,
  }, clearings)
}

/** `GET /admin/world-event/horde-preview?difficulty=`: targeted cities and wave 1 power if a horde started now. */
export async function previewHorde({ difficulty }: { difficulty: number }): Promise<AdminHordePreviewView> {
  const repository = Factory.getRepository()
  const cities = (await repository.world_event.listHumanSettlements()).filter(settlement => settlement.kind === 'city')
  const horde_player = (await repository.player.listSystemControlled()).find(player => player.faction_code === FactionCode.THE_ASH_LITURGY)
  const counts = new Map<string, number>()
  for (const city of cities) {
    counts.set(city.player_id, (counts.get(city.player_id) ?? 0) + 1)
  }
  const players = await repository.player.listByIds([ ...counts.keys() ])
  const rows = await Promise.all(cities.map(async city => {
    const sizing = await sizeHordeFor({
      city,
      wave: 0,
      difficulty,
      city_count: counts.get(city.player_id) ?? 1,
      horde_player_id: horde_player?.id ?? null,
    })
    return {
      city_id: city.id,
      name: city.name ?? '',
      player_name: players.find(player => player.id === city.player_id)?.name ?? '',
      coordinates: city.coordinates,
      city_power: sizing.city_power,
      horde_power: sizing.horde_power,
    }
  }))
  return {
    difficulty,
    total_power: rows.reduce((sum, row) => sum + row.horde_power, 0),
    cities: rows,
  }
}

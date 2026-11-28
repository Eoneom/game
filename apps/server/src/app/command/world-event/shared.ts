import { Factory } from '#adapter/factory'
import { postWorldEventAnnouncement } from '#app/command/communication/chat/post'
import { hourlyProduction } from '#app/command/objective/production'
import type { NewWorldEvent } from '#app/port/repository/world-event'
import { STORY_EVENT_TEXTS } from '#content/world-events/story-texts'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import type { Coordinates } from '#core/world/value/coordinates'
import type { WorldEventStatus } from '#core/world-event/constant/code'
import type {
  ReportWorldEventMetadata,
  WorldEventRecord,
} from '#core/world-event/type'
import type { StoryEventText } from '#core/world-event/type/story-event'
import { gameTimeScale } from '#shared/game-time-scale'
import { id } from '#shared/identification'

/** `GAME_TIME_SCALE`, read once per call so tests may stub it. */
export const worldEventScale = (): number => gameTimeScale

export const storyText = (code: string): StoryEventText | undefined => STORY_EVENT_TEXTS[code]

/** The next transitions of an event, scheduled after the commit (each job re-checks the status under lock). */
export function scheduleTransitionsAfterCommit(event: Pick<WorldEventRecord, 'id' | 'status' | 'announce_at' | 'starts_at' | 'ends_at'>): void {
  const plan: { to: WorldEventStatus, execute_at: number }[] = []
  if (event.status === 'scheduled' && event.announce_at < event.starts_at) {
    plan.push({
      to: 'announced',
      execute_at: event.announce_at,
    })
  }
  if (event.status === 'scheduled' || event.status === 'announced') {
    plan.push({
      to: 'active',
      execute_at: event.starts_at,
    })
  }
  if (event.status !== 'finished' && event.status !== 'cancelled') {
    plan.push({
      to: 'finished',
      execute_at: event.ends_at,
    })
  }
  Factory.afterCommit(() => {
    const job_queue = Factory.getJobQueue()
    for (const step of plan) {
      void job_queue.scheduleWorldEventTransition({
        world_event_id: event.id,
        ...step,
      }).catch(err => Factory.getLogger('app:command:world-event').error('failed to schedule transition', {
        err,
        world_event_id: event.id,
        to: step.to,
      }))
    }
  })
}

/** Inserts a row and schedules its transitions. */
export async function insertWorldEvent(record: NewWorldEvent): Promise<WorldEventRecord> {
  const repository = Factory.getRepository()
  const event_id = await repository.world_event.create({
    ...record,
    id: record.id ?? id(),
  })
  const created = await repository.world_event.getById(event_id)
  if (!created) {
    throw new Error('world event not created')
  }
  scheduleTransitionsAfterCommit(created)
  return created
}

/** `world-event:updated` to every connected player and a cache reload, after the commit. */
export function emitWorldEventUpdated(event: Pick<WorldEventRecord, 'id' | 'kind' | 'code'>, status: WorldEventStatus): void {
  Factory.afterCommit(() => {
    void Factory.getWorldEventService().reloadModifiers().catch(err => Factory.getLogger('app:command:world-event').error('modifier reload failed', { err }))
    if (status === 'scheduled') {
      return
    }
    Factory.getEventBus().emit(AppEvent.WorldEventUpdated, {
      world_event_id: event.id,
      kind: event.kind,
      code: event.code,
      status,
    })
  })
}

/** Global chat announcement (slice 032 system message). */
export async function announce(body: string | null, at: number): Promise<void> {
  if (!body) {
    return
  }
  await postWorldEventAnnouncement({
    body,
    at,
  })
}

/** A `world_event` report to one player. */
export async function createWorldEventReport({
  player_id,
  world_event_id,
  metadata,
  at,
  coordinates,
}: {
  player_id: string
  world_event_id: string
  metadata: ReportWorldEventMetadata
  at: number
  coordinates: Coordinates
}): Promise<string> {
  const report = ReportEntity.create({
    id: id(),
    type: ReportType.WORLD_EVENT,
    was_read: false,
    player_id,
    troops: [],
    recorded_at: at,
    origin: coordinates,
    destination: coordinates,
  })
  await Factory.getRepository().report.createWorldEventReport({
    report,
    world_event_id,
    metadata,
  })
  return report.id
}

/** The Liturgie des cendres system player (Harrow), `null` when it does not exist. */
export async function findHordePlayerId(): Promise<string | null> {
  const players = await Factory.getRepository().player.listSystemControlled()
  return players.find(player => player.faction_code === FactionCode.THE_ASH_LITURGY)?.id ?? null
}

/**
 * Production of one game hour (slice 053 rewards and convoy stash): the base hourly production of the player's
 * cities and outposts (slice 052, world events ignored) divided by `GAME_TIME_SCALE`, since event durations are scaled
 * too; identical at scale 1.
 */
export async function gameHourlyProduction(player_id: string): Promise<{ plastic: number, mushroom: number, plasma: number, water: number }> {
  const hourly = await hourlyProduction({ player_id })
  const scale = worldEventScale()
  return {
    plastic: hourly.plastic / scale,
    mushroom: hourly.mushroom / scale,
    plasma: hourly.plasma / scale,
    water: hourly.water / scale,
  }
}

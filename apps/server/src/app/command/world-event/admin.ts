import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { transitionWorldEvent } from '#app/command/world-event/lifecycle'
import {
  type AdminDriftInput,
  buildWorldEvent,
  overlapProblem,
  PENDING_WORLD_EVENT_STATUSES,
} from '#app/command/world-event/plan'
import { insertWorldEvent } from '#app/command/world-event/shared'
import {
  findStoryEvent,
  fireStoryEvent,
} from '#app/command/world-event/story'
import { isExchangeResource } from '#core/exchange/value/resource'
import {
  isScheduledWorldEventCode,
  isStoryWorldEventCode,
} from '#core/world-event/constant/code'
import {
  DRIFT_ADMIN_MAX_SPEED,
  HORDE_MAX_DIFFICULTY,
  HORDE_MIN_DIFFICULTY,
} from '#core/world-event/constant/rules'
import { WorldEventError } from '#core/world-event/error'
import type {
  WorldEventParams,
  WorldEventRecord,
  WorldEventRegion,
} from '#core/world-event/type'
import { WORLD_SIZE } from '#core/world/constant/size'
import type { Coordinates } from '#core/world/value/coordinates'

export type AdminCreateWorldEventInput = {
  code: string
  starts_at?: number
  duration_minutes?: number
  announce_lead_minutes?: number
  region?: WorldEventRegion
  point?: Coordinates
  params?: { difficulty?: number, resource?: string, story_code?: string }
  /** Storm or mist track (slice 071 §2.2): heading in degrees, speed in cells per game hour (0 = static). */
  drift?: { heading?: number, speed?: number }
  force?: boolean
}

const isCell = (cell: Coordinates | undefined): boolean => !cell
  || (Number.isInteger(cell.x) && Number.isInteger(cell.y) && cell.x >= 1 && cell.y >= 1 && cell.x <= WORLD_SIZE && cell.y <= WORLD_SIZE)

/** Admin drift (slice 071 §2.2): a finite heading, normalised later; a speed from 0 to 20. */
const parseDrift = (drift: AdminCreateWorldEventInput['drift']): AdminDriftInput | undefined => {
  if (drift === undefined || drift === null) {
    return undefined
  }
  if (typeof drift !== 'object') {
    throw new Error(WorldEventError.INVALID_DRIFT)
  }
  const parsed: AdminDriftInput = {}
  if (drift.heading !== undefined) {
    if (typeof drift.heading !== 'number' || !Number.isFinite(drift.heading)) {
      throw new Error(WorldEventError.INVALID_DRIFT)
    }
    parsed.heading = drift.heading
  }
  if (drift.speed !== undefined) {
    if (typeof drift.speed !== 'number' || !(drift.speed >= 0 && drift.speed <= DRIFT_ADMIN_MAX_SPEED)) {
      throw new Error(WorldEventError.INVALID_DRIFT)
    }
    parsed.speed = drift.speed
  }
  return parsed
}

/**
 * `POST /admin/world-event` (slice 053): any code, time, region and parameters, defaults from the calendar; validated
 * against the overlap rules (`world-event:overlap`) unless `force`. A story code fires its story event (once per world).
 */
export async function adminCreateWorldEvent({
  input,
  admin_player_id,
  at,
}: {
  input: AdminCreateWorldEventInput
  admin_player_id: string
  at: number
}): Promise<WorldEventRecord> {
  return runCommand('world-event:admin-create', async () => {
    const code = input.params?.story_code ?? input.code
    if (isStoryWorldEventCode(code)) {
      const definition = findStoryEvent(code)
      if (!definition) {
        throw new Error(WorldEventError.INVALID_SCHEDULE)
      }
      const event = await fireStoryEvent({
        definition,
        at: Math.max(at, input.starts_at ?? at),
        source: 'admin',
        created_by_player_id: admin_player_id,
      })
      if (!event) {
        throw new Error(WorldEventError.OVERLAP)
      }
      return event
    }
    if (!isScheduledWorldEventCode(code) || !isCell(input.point) || !isCell(input.region?.center)) {
      throw new Error(WorldEventError.INVALID_SCHEDULE)
    }
    const params: WorldEventParams = {}
    if (input.params?.difficulty !== undefined) {
      const difficulty = Number(input.params.difficulty)
      if (!(difficulty >= HORDE_MIN_DIFFICULTY && difficulty <= HORDE_MAX_DIFFICULTY)) {
        throw new Error(WorldEventError.INVALID_SCHEDULE)
      }
      params.difficulty = difficulty
    }
    if (input.params?.resource !== undefined) {
      if (!isExchangeResource(input.params.resource)) {
        throw new Error(WorldEventError.INVALID_SCHEDULE)
      }
      params.resource = input.params.resource
    }
    const drift = parseDrift(input.drift)
    const pending = await Factory.getRepository().world_event.listByStatuses([ ...PENDING_WORLD_EVENT_STATUSES ])
    const record = await buildWorldEvent({
      drift,
      code,
      at,
      source: 'admin',
      starts_at: input.starts_at,
      duration_ms: input.duration_minutes !== undefined ? input.duration_minutes * 60_000 : undefined,
      announce_lead_ms: input.announce_lead_minutes !== undefined ? input.announce_lead_minutes * 60_000 : undefined,
      region: input.region ?? null,
      point: input.point ?? null,
      params,
      pending,
      created_by_player_id: admin_player_id,
    })
    if (!input.force && overlapProblem({
      ...record,
      code,
    }, pending)) {
      throw new Error(WorldEventError.OVERLAP)
    }
    return insertWorldEvent(record)
  })
}

const reload = async (world_event_id: string): Promise<WorldEventRecord> => {
  const event = await Factory.getRepository().world_event.getById(world_event_id)
  if (!event) {
    throw new Error(WorldEventError.NOT_FOUND)
  }
  return event
}

/** `POST /admin/world-event/:id/start-now`: `scheduled` / `announced` → `active` now. */
export async function adminStartWorldEventNow({
  world_event_id,
  at,
}: { world_event_id: string, at: number }): Promise<WorldEventRecord> {
  const event = await reload(world_event_id)
  if (event.status !== 'scheduled' && event.status !== 'announced') {
    throw new Error(WorldEventError.NOT_ACTIVE)
  }
  await transitionWorldEvent({
    world_event_id,
    to: 'active',
    at,
    force: true,
  })
  return reload(world_event_id)
}

/** `POST /admin/world-event/:id/end-now`: `active` → `finished` now (rewards on current scores). */
export async function adminEndWorldEventNow({
  world_event_id,
  at,
}: { world_event_id: string, at: number }): Promise<WorldEventRecord> {
  const event = await reload(world_event_id)
  if (event.status !== 'active') {
    throw new Error(WorldEventError.NOT_ACTIVE)
  }
  await transitionWorldEvent({
    world_event_id,
    to: 'finished',
    at,
    force: true,
  })
  return reload(world_event_id)
}

/** `POST /admin/world-event/:id/cancel`: any non-finished → `cancelled`. */
export async function adminCancelWorldEvent({
  world_event_id,
  at,
}: { world_event_id: string, at: number }): Promise<WorldEventRecord> {
  const event = await reload(world_event_id)
  if (event.status === 'finished' || event.status === 'cancelled') {
    throw new Error(WorldEventError.NOT_ACTIVE)
  }
  await transitionWorldEvent({
    world_event_id,
    to: 'cancelled',
    at,
  })
  return reload(world_event_id)
}

/** `PUT /admin/world-event/scheduler { enabled }`. */
export async function adminSetWorldEventScheduler({ enabled }: { enabled: boolean }): Promise<void> {
  await Factory.getRepository().world_event.setSchedulerEnabled(enabled)
}

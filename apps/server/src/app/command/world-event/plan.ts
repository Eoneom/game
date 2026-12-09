import { Factory } from '#app/factory'
import { runCommand } from '#command/run'
import { WorldCellCache } from '#app/query/world/world-cells'
import { WORLD_SIZE } from '#core/world/constant/size'
import {
  isWaterTerrain,
  terrainAt,
} from '#core/world/value/terrain'
import type { NewWorldEvent } from '#app/port/repository/world-event'
import {
  findHordePlayerId,
  insertWorldEvent,
  worldEventScale,
} from '#app/command/world-event/shared'
import {
  applyQuietHours,
  normalizeHordeDuration,
  planNextStart,
  scaleWorldEventMs,
  seededUnit,
  timesFromStart,
  windowsOverlap,
} from '#core/world-event/calendar'
import {
  type EnvironmentWorldEventCode,
  isEnvironmentWorldEventCode,
  SCHEDULED_WORLD_EVENT_CODES,
  WORLD_EVENT_KIND_BY_CODE,
  type ScheduledWorldEventCode,
} from '#core/world-event/constant/code'
import {
  ACTIVE_PLAYER_WINDOW_MS,
  FAVOURABLE_RECENT_WEIGHT,
  FAVOURABLE_RECENT_WINDOW_MS,
  MAX_ACTIVE_CARAVAN,
  MAX_ACTIVE_CONVOY,
  MAX_ACTIVE_ENVIRONMENT,
  MAX_ACTIVE_FAVOURABLE,
  MAX_ACTIVE_HARMFUL,
  MAX_ACTIVE_NON_STORY,
  MAX_ACTIVE_RELIC_SURFACING,
  DRIFT_OVERLAP_STEP_MS,
  DRIFT_SPEED_CELLS_PER_GAME_HOUR,
  REGION_ADMIN_MAX_RADIUS,
  REGION_ADMIN_MIN_RADIUS,
  RELIC_SURFACING_CHECK_MS,
  RELIC_SURFACING_DAILY_CHANCE,
  WORLD_EVENT_CALENDAR,
  polarityOf,
} from '#core/world-event/constant/rules'
import { WorldEventError } from '#core/world-event/error'
import {
  normalizeHeading,
  type StoredDrift,
  sweptCells,
} from '#core/world-event/drift'
import {
  type AimedSettlement,
  driftingRegionOf,
  pickRegionCenter,
  planTrack,
  seededRadius,
  type TrackedRegion,
  tracksOverlap,
} from '#core/world-event/region'
import type {
  WorldEventParams,
  WorldEventRecord,
  WorldEventRegion,
} from '#core/world-event/type'
import type { Coordinates } from '#core/world/value/coordinates'
import { id } from '#shared/identification'

const HOUR_MS = 60 * 60 * 1000

const PENDING = [
  'scheduled',
  'announced',
  'active',
] as const

type Window = { starts_at: number, ends_at: number }

/** Concurrency limit of a code (slice 053 « Overlap rules »). */
const limitOf = (code: ScheduledWorldEventCode): number => {
  switch (WORLD_EVENT_KIND_BY_CODE[code]) {
  case 'environment':
    return MAX_ACTIVE_ENVIRONMENT
  case 'horde':
    return 1
  default:
    return code === 'merchant_caravan' ? MAX_ACTIVE_CARAVAN : code === 'crashed_convoy' ? MAX_ACTIVE_CONVOY : MAX_ACTIVE_RELIC_SURFACING
  }
}

const sameFamily = (a: ScheduledWorldEventCode, b: string): boolean => WORLD_EVENT_KIND_BY_CODE[a] === 'environment'
  ? WORLD_EVENT_KIND_BY_CODE[b as ScheduledWorldEventCode] === 'environment'
  : a === b

/** The real length of one game hour: the unit of the drift speeds (slice 071). */
const gameHourMs = (scale: number): number => scaleWorldEventMs(HOUR_MS, scale)

/** The region of a pending event over the time it is shown (slice 071 §2.3), `null` without a region. */
const trackedRegionOf = (
  event: Window & { announce_at?: number, region: WorldEventRegion | null, params?: WorldEventParams },
  scale: number
): TrackedRegion | null => {
  const region = driftingRegionOf({
    region: event.region,
    params: event.params ?? {},
  }, scale)
  return region
    ? {
      region,
      announce_at: event.announce_at ?? event.starts_at,
      starts_at: event.starts_at,
      ends_at: event.ends_at,
    }
    : null
}

/**
 * The overlap problem of a candidate against the pending events, `null` when it fits: one horde at a time; no
 * environmental or opportunity start while a horde is announced or active; at most 3 environmental (2 harmful and 2
 * favourable at most, slice 076), 1 caravan, 2 convoys, 1 surfacing, 5 non-story events at once; regions never
 * overlap while both are shown (tracks, slice 071), across every environmental code.
 */
export function overlapProblem(
  candidate: Window & { code: ScheduledWorldEventCode, region: WorldEventRegion | null, announce_at?: number, params?: WorldEventParams },
  pending: WorldEventRecord[]
): string | null {
  const others = pending.filter(event => event.kind !== 'story')
  if (candidate.code === 'ash_night') {
    return others.some(event => event.code === 'ash_night') ? 'one horde at a time' : null
  }
  const hordes = others.filter(event => event.code === 'ash_night')
  if (hordes.some(horde => candidate.starts_at >= horde.announce_at && candidate.starts_at < horde.ends_at)) {
    return 'a horde is announced or active'
  }
  const overlapping = others.filter(event => windowsOverlap(candidate, event))
  if (overlapping.filter(event => sameFamily(candidate.code, event.code)).length >= limitOf(candidate.code)) {
    return 'concurrency limit'
  }
  const polarity = polarityOf(candidate.code)
  if (polarity && overlapping.filter(event => polarityOf(event.code) === polarity).length >= (polarity === 'harmful' ? MAX_ACTIVE_HARMFUL : MAX_ACTIVE_FAVOURABLE)) {
    return 'concurrency limit'
  }
  if (overlapping.length >= MAX_ACTIVE_NON_STORY) {
    return 'too many events at once'
  }
  const scale = worldEventScale()
  const tracked = trackedRegionOf(candidate, scale)
  if (tracked) {
    const step = scaleWorldEventMs(DRIFT_OVERLAP_STEP_MS, scale)
    const crossing = others.some(event => {
      if (event.id === (candidate as { id?: string }).id) {
        return false
      }
      const other = trackedRegionOf(event, scale)
      return other !== null && tracksOverlap(tracked, other, step)
    })
    if (crossing) {
      return 'regions overlap'
    }
  }
  return null
}

/** The heart of an environmental event over `window` (slice 071 §2.1: the old region centre), away from the other regions. */
async function chooseHeart({
  seed,
  window,
  pending,
  at,
  settlements,
}: {
  seed: string
  window: TrackWindow
  pending: WorldEventRecord[]
  at: number
  settlements: AimedSettlement[]
}): Promise<WorldEventRegion | null> {
  const repository = Factory.getRepository()
  const radius = seededRadius(seed)
  const scale = worldEventScale()
  const [
    recent,
    world,
  ] = await Promise.all([
    repository.world_event.listRecentRegions({ since: at - 30 * 24 * 60 * 60 * 1000 }),
    WorldCellCache.get(repository),
  ])
  const taken = takenTracks(pending, scale)
  const step = scaleWorldEventMs(DRIFT_OVERLAP_STEP_MS, scale)
  const center = pickRegionCenter({
    radius,
    settlements,
    taken: [],
    recent,
    seed,
    // Regions skip water (slice 055 §9); the heart only, a cloud crosses water freely (slice 071).
    isLand: ({
      x,
      y,
    }) => !isWaterTerrain(terrainAt(world.terrain[(y - 1) * WORLD_SIZE + (x - 1)])),
    // A heart some other cloud passes over while this one would sit there is skipped.
    overlaps: region => taken.some(other => tracksOverlap({
      region,
      ...window,
    }, other, step)),
  })
  return center ? {
    center,
    radius,
  } : null
}

type TrackWindow = { announce_at: number, starts_at: number, ends_at: number }

/**
 * The settlements an environmental event aims at (slice 076 §2.2). Storm and mist: every human settlement. An
 * Embellie: the settlements of active human players only (last action within 7 days), each counting for half when an
 * Embellie swept it within the last 7 game days (computed from the stored tracks, never stored).
 */
export async function aimedSettlements({
  code,
  at,
}: {
  code: EnvironmentWorldEventCode
  at: number
}): Promise<AimedSettlement[]> {
  const repository = Factory.getRepository()
  const settlements = await repository.world_event.listHumanSettlements()
  if (polarityOf(code) !== 'favourable') {
    return settlements.map(settlement => settlement.coordinates)
  }
  const scale = worldEventScale()
  const [
    active,
    recent,
  ] = await Promise.all([
    repository.world_event.listActiveHumanIds(at - ACTIVE_PLAYER_WINDOW_MS),
    repository.world_event.listFinishedSince({
      codes: [
        'fertile_rain',
        'clear_sky',
        'tailwind',
      ],
      since: at - scaleWorldEventMs(FAVOURABLE_RECENT_WINDOW_MS, scale),
    }),
  ])
  const active_ids = new Set(active)
  const cells = settlements
    .filter(settlement => active_ids.has(settlement.player_id))
    .map(settlement => ({ ...settlement.coordinates }))
  const swept = new Set<AimedSettlement>()
  for (const event of recent) {
    const region = driftingRegionOf(event, scale)
    if (!region) {
      continue
    }
    for (const cell of sweptCells(region, event.starts_at, Math.min(event.ends_at, event.finished_at ?? event.ends_at), cells)) {
      swept.add(cell)
    }
  }
  return cells.map(cell => swept.has(cell)
    ? {
      ...cell,
      weight: FAVOURABLE_RECENT_WEIGHT,
    }
    : cell)
}

/** Regions of the pending events, with their tracks. */
const takenTracks = (pending: WorldEventRecord[], scale: number, except?: string): TrackedRegion[] => pending
  .filter(event => event.region && event.id !== except)
  .map(event => trackedRegionOf(event, scale))
  .filter((tracked): tracked is TrackedRegion => tracked !== null)

/**
 * The start centre and drift of a storm or mist centred on `heart` (slice 071 §2.1): `planTrack` against the other
 * pending regions. `null` when no track fits; with `fallback` (admin, legacy rows) the best heading ignoring the world
 * bounds and the other regions instead.
 */
async function trackFor({
  code,
  heart,
  window,
  pending,
  seed,
  drift,
  fallback,
  except,
  settlements,
}: {
  code: EnvironmentWorldEventCode
  heart: WorldEventRegion
  window: TrackWindow
  pending: WorldEventRecord[]
  seed: string
  drift?: AdminDriftInput
  fallback: boolean
  except?: string
  /** The aim (`aimedSettlements`); every human settlement when absent. */
  settlements?: AimedSettlement[]
}): Promise<{ center: Coordinates, drift: StoredDrift } | null> {
  if (drift?.speed === 0) {
    return {
      center: heart.center,
      drift: {
        heading: normalizeHeading(drift.heading ?? 0),
        speed: 0,
      },
    }
  }
  const scale = worldEventScale()
  const aim = settlements ?? (await Factory.getRepository().world_event.listHumanSettlements()).map(settlement => settlement.coordinates)
  const params = {
    heart: heart.center,
    radius: heart.radius,
    base_speed: DRIFT_SPEED_CELLS_PER_GAME_HOUR[code],
    speed: drift?.speed,
    heading: drift?.heading,
    window,
    hour_ms: gameHourMs(scale),
    scale,
    settlements: aim,
    taken: takenTracks(pending, scale, except),
    seed,
    step_ms: scaleWorldEventMs(DRIFT_OVERLAP_STEP_MS, scale),
  }
  return planTrack(params) ?? (fallback ? planTrack({
    ...params,
    fit: false,
  }) : null)
}

/** Admin drift (slice 071 §2.2): heading in degrees, speed in cells per game hour (0 = static). */
export type AdminDriftInput = { heading?: number, speed?: number }

/**
 * Scheduled storms and mists planned before slice 071 (§2.4): the next tick gives each a track, its stored centre used
 * as the heart (players never saw it). A row whose track does not fit becomes static (speed 0). Announced and active
 * rows without a drift stay static until they end.
 */
export async function assignLegacyTracks(): Promise<number> {
  const repository = Factory.getRepository()
  const pending = await repository.world_event.listByStatuses([ ...PENDING ])
  let assigned = 0
  for (const event of pending) {
    if (event.status !== 'scheduled' || event.kind !== 'environment' || !event.region || event.params.drift
      || (event.code !== 'radioactive_storm' && event.code !== 'mist')) {
      continue
    }
    const code = event.code
    const region = event.region
    await runCommand('world-event:assign-track', async () => {
      // One row per transaction: a failing row never blocks the others.
      const locked = await repository.world_event.getForUpdate(event.id)
      if (!locked || locked.status !== 'scheduled' || locked.params.drift) {
        return
      }
      const known = await repository.world_event.listByStatuses([ ...PENDING ])
      const track = await trackFor({
        code,
        heart: region,
        window: locked,
        pending: known,
        seed: locked.id,
        fallback: false,
        except: locked.id,
      }) ?? {
        center: region.center,
        drift: {
          heading: 0,
          speed: 0,
        },
      }
      await repository.world_event.update({
        ...locked,
        region: {
          center: track.center,
          radius: region.radius,
        },
        params: {
          ...locked.params,
          drift: track.drift,
        },
      })
      assigned += 1
    }).catch(err => Factory.getLogger('app:command:world-event:plan').error('legacy track failed', {
      world_event_id: event.id,
      err,
    }))
  }
  return assigned
}

/**
 * A new row of a scheduled code with the calendar defaults (slice 053): `starts_at` omitted = now + lead; durations
 * and leads in real time, scaled; a region for environmental events (chosen when not given); hordes need Harrow.
 */
export async function buildWorldEvent({
  code,
  at,
  source,
  starts_at,
  duration_ms,
  announce_lead_ms,
  region,
  point = null,
  params = {},
  pending,
  created_by_player_id = null,
  state = {},
  drift,
}: {
  code: ScheduledWorldEventCode
  at: number
  source: NewWorldEvent['source']
  starts_at?: number
  duration_ms?: number
  announce_lead_ms?: number
  region?: WorldEventRegion | null
  point?: Coordinates | null
  params?: WorldEventParams
  pending: WorldEventRecord[]
  created_by_player_id?: string | null
  state?: NewWorldEvent['state']
  /** Admin drift of an environmental event (slices 071 §2.2, 076). */
  drift?: AdminDriftInput
}): Promise<NewWorldEvent> {
  const scale = worldEventScale()
  const rule = WORLD_EVENT_CALENDAR[code]
  if (code === 'ash_night' && !await findHordePlayerId()) {
    throw new Error(WorldEventError.INVALID_SCHEDULE)
  }
  const lead = announce_lead_ms ?? rule.announce_lead_ms
  const duration = code === 'ash_night'
    ? normalizeHordeDuration(duration_ms ?? rule.duration_ms)
    : Math.min(rule.max_duration_ms, Math.max(rule.min_duration_ms, duration_ms ?? rule.duration_ms))
  const start = starts_at ?? at + scaleWorldEventMs(lead, scale)
  if (lead < 0 || start < at - 60_000) {
    throw new Error(WorldEventError.INVALID_SCHEDULE)
  }
  const times = timesFromStart({
    code,
    starts_at: start,
    scale,
    duration_ms: duration,
    announce_lead_ms: lead,
  })
  const event_id = id()
  const window = {
    announce_at: Math.max(at, times.announce_at),
    starts_at: times.starts_at,
    ends_at: times.ends_at,
  }
  let chosen_region: WorldEventRegion | null = null
  let built_params: WorldEventParams = params
  if (isEnvironmentWorldEventCode(code)) {
    // The given centre (admin) or the scheduler's pick is the heart of the track (slice 071 §2); an Embellie aims at
    // active players' settlements, the recently swept ones for half (slice 076 §2.2).
    const settlements = await aimedSettlements({
      code,
      at,
    })
    let heart: WorldEventRegion | null
    if (region) {
      if (region.radius < REGION_ADMIN_MIN_RADIUS || region.radius > REGION_ADMIN_MAX_RADIUS) {
        throw new Error(WorldEventError.INVALID_SCHEDULE)
      }
      heart = region
    } else {
      heart = await chooseHeart({
        seed: event_id,
        window,
        pending,
        at,
        settlements,
      })
    }
    const track = heart
      ? await trackFor({
        code,
        heart,
        window,
        pending,
        seed: event_id,
        drift,
        fallback: source === 'admin',
        settlements,
      })
      : null
    if (!heart || !track) {
      throw new Error(WorldEventError.INVALID_SCHEDULE)
    }
    chosen_region = {
      center: track.center,
      radius: heart.radius,
    }
    built_params = {
      ...params,
      drift: track.drift,
    }
  }
  return {
    id: event_id,
    kind: WORLD_EVENT_KIND_BY_CODE[code],
    code,
    status: 'scheduled',
    source,
    ...window,
    finished_at: null,
    region: chosen_region,
    point,
    params: code === 'ash_night'
      ? {
        difficulty: 1,
        ...built_params,
      }
      : built_params,
    state,
    created_by_player_id,
  }
}

/** Story `start_world_event` (slice 051 §8): built with the calendar defaults; skipped (logged) when it does not fit. */
export async function createPlannedWorldEvent({
  code,
  starts_at,
  at,
  source,
  params,
}: {
  code: ScheduledWorldEventCode
  starts_at: number
  at: number
  source: NewWorldEvent['source']
  params?: Record<string, unknown>
}): Promise<WorldEventRecord | null> {
  const logger = Factory.getLogger('app:command:world-event:plan')
  const pending = await Factory.getRepository().world_event.listByStatuses([ ...PENDING ])
  try {
    const record = await buildWorldEvent({
      code,
      at,
      source,
      starts_at,
      params: params as WorldEventParams | undefined,
      pending,
    })
    const problem = overlapProblem({
      ...record,
      code,
    }, pending)
    if (problem) {
      logger.info('story world event skipped', {
        code,
        problem,
      })
      return null
    }
    return insertWorldEvent(record)
  } catch (err) {
    logger.warn('story world event not created', {
      code,
      err: (err as Error).message,
    })
    return null
  }
}

/**
 * The scheduler's planning pass (slice 053 « Calendar rules »): one upcoming row per code at a time, intervals from the
 * previous start of the code or from the anchor, deterministic jitter, quiet hours at scale 1, pushed after a horde
 * and after concurrency conflicts; « Résurgence » rolls once a day when slice 050 offers a candidate.
 */
export async function planWorldEvents({ at }: { at: number }): Promise<WorldEventRecord[]> {
  const repository = Factory.getRepository()
  const logger = Factory.getLogger('app:command:world-event:plan')
  const settings = await repository.world_event.getSettings()
  if (!settings.scheduler_enabled) {
    return []
  }
  const scale = worldEventScale()
  const pending = await repository.world_event.listByStatuses([ ...PENDING ])
  const last = await repository.world_event.lastStartsAt()
  const created: WorldEventRecord[] = []

  for (const code of SCHEDULED_WORLD_EVENT_CODES) {
    if (pending.some(event => event.code === code)) {
      continue
    }
    const previous = last[code] ?? null
    let times = planNextStart({
      code,
      previous_starts_at: previous,
      // Slice 076: a code added later has its own anchor (its deploy), so it is not due at once.
      anchor_at: settings.code_anchors[code] ?? settings.anchor_at,
      now: at,
      scale,
    })
    let relic_code: string | null = null
    if (code === 'relic_surfacing') {
      if (times.starts_at - scaleWorldEventMs(WORLD_EVENT_CALENDAR.relic_surfacing.announce_lead_ms, scale) > at) {
        continue
      }
      const day = Math.floor((at - settings.anchor_at) / scaleWorldEventMs(RELIC_SURFACING_CHECK_MS, scale))
      if (seededUnit(`relic_surfacing:${day}`) >= RELIC_SURFACING_DAILY_CHANCE) {
        continue
      }
      relic_code = await Factory.getRelicWorldPort().pickSurfacingCandidate()
      if (!relic_code) {
        continue
      }
    }
    // Pushed after hordes, concurrency conflicts and taken regions, a few times at most.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const known = [
        ...pending,
        ...created,
      ]
      const problem = overlapProblem({
        ...times,
        code,
        region: null,
      }, known)
      let record: NewWorldEvent | null = null
      if (!problem) {
        try {
          record = await buildWorldEvent({
            code,
            at,
            source: 'scheduler',
            starts_at: times.starts_at,
            pending: known,
            state: relic_code ? { relic_code } : {},
          })
        } catch (err) {
          logger.info('world event not planned yet', {
            code,
            err: (err as Error).message,
          })
          // No free region over this window: try after the other environmental events.
          if (WORLD_EVENT_KIND_BY_CODE[code] !== 'environment') {
            break
          }
        }
      }
      if (record) {
        created.push(await insertWorldEvent(record))
        break
      }
      const blocking = known.filter(event => event.kind !== 'story' && (event.code === 'ash_night' || windowsOverlap(times, event)))
      const after = Math.max(...blocking.map(event => event.ends_at), times.starts_at + 1)
      times = timesFromStart({
        code,
        starts_at: applyQuietHours({
          at: after,
          code,
          scale,
        }),
        scale,
      })
    }
  }
  return created
}

export { PENDING as PENDING_WORLD_EVENT_STATUSES }

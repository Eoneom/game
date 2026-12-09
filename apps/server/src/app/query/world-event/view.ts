import type {
  WorldEventClearingView,
  WorldEventView,
} from '#core/world-event/view'
import { Factory } from '#app/factory'
import { STORY_EVENT_TEXTS } from '#content/world-events/story-texts'
import type { FactionCode } from '#core/faction/constant/code'
import type { WorldEventStatus } from '#core/world-event/constant/code'
import {
  CLEAR_SKY_SOLAR_MULTIPLIER,
  FAVOURABLE_RESOURCE_MULTIPLIERS,
  MIST_ESPIONAGE_PENALTY,
  MIST_MOVEMENT_MULTIPLIER,
  STORM_MOVEMENT_MULTIPLIER,
  STORM_PRODUCTION_MULTIPLIER,
  TAILWIND_MOVEMENT_MULTIPLIER,
} from '#core/world-event/constant/rules'
import {
  waveAt,
  waveCount,
} from '#core/world-event/horde'
import {
  destroyedRatio,
  hordeTier,
} from '#core/world-event/score'
import type { WorldEventRecord } from '#core/world-event/type'
import { WORLD_SIZE } from '#core/world/constant/size'
import { driftCenter } from '#core/world-event/drift'
import { driftingRegionOf } from '#core/world-event/region'
import { gameTimeScale } from '#shared/game-time-scale'

const KIND_ORDER: Record<WorldEventRecord['kind'], number> = {
  horde: 0,
  story: 1,
  environment: 2,
  opportunity: 3,
}

/** `current` order: horde, story, environment, opportunity, then start. */
export const byKindThenStart = (a: WorldEventRecord, b: WorldEventRecord): number => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.starts_at - b.starts_at

/**
 * What the viewer may see of a caravan: its price for the viewer's faction and their remaining cap; the Trouées of
 * each storm or mist, already resolved (slice 076).
 */
type WorldEventViewer = {
  faction_code: FactionCode
  caravan_lots_sold?: Record<string, number>
  clearings?: Record<string, WorldEventClearingView[]>
}

/** The effects of an event (slices 053, 076): storm, mist and the Embellies, with their polarity. */
const effectsOf = (code: WorldEventRecord['code']): WorldEventView['effects'] => {
  switch (code) {
  case 'radioactive_storm':
    return {
      polarity: 'harmful',
      production_multiplier: STORM_PRODUCTION_MULTIPLIER,
      movement_duration_multiplier: STORM_MOVEMENT_MULTIPLIER,
    }
  case 'mist':
    return {
      polarity: 'harmful',
      movement_duration_multiplier: MIST_MOVEMENT_MULTIPLIER,
      hides_incoming: true,
      espionage_penalty: MIST_ESPIONAGE_PENALTY,
    }
  case 'fertile_rain':
    return {
      polarity: 'favourable',
      resource_multipliers: { ...FAVOURABLE_RESOURCE_MULTIPLIERS.fertile_rain },
    }
  case 'clear_sky':
    return {
      polarity: 'favourable',
      resource_multipliers: { ...FAVOURABLE_RESOURCE_MULTIPLIERS.clear_sky },
      solar_multiplier: CLEAR_SKY_SOLAR_MULTIPLIER,
    }
  case 'tailwind':
    return {
      polarity: 'favourable',
      resource_multipliers: { ...FAVOURABLE_RESOURCE_MULTIPLIERS.tailwind },
      movement_duration_multiplier: TAILWIND_MOVEMENT_MULTIPLIER,
    }
  default:
    return null
  }
}

/**
 * The public view of an event (slice 053 API): the point of a convoy or « Résurgence » is hidden until it starts,
 * the convoy stash is read live from slice 048's storage, story texts come from slice 051's server content.
 */
export async function toWorldEventView(event: WorldEventRecord, viewer: WorldEventViewer, at: number): Promise<WorldEventView> {
  const status = event.status === 'scheduled' ? 'announced' : event.status as Exclude<WorldEventStatus, 'scheduled'>
  const reveals_point_at_start = event.code === 'crashed_convoy' || event.code === 'relic_surfacing'
  const point = reveals_point_at_start && status === 'announced' ? null : event.point
  const effects = effectsOf(event.code)

  let horde: WorldEventView['horde'] = null
  if (event.kind === 'horde') {
    const wave_count = waveCount(event.ends_at - event.starts_at, gameTimeScale)
    const spawned = event.state.waves?.length ?? 0
    const ratio = destroyedRatio(event.state.horde_value_destroyed ?? 0, event.state.horde_value_sent ?? 0)
    const next = Array.from({ length: wave_count }, (_, wave) => waveAt(event.starts_at, wave, gameTimeScale)).find(time => time > at) ?? null
    horde = {
      wave: spawned,
      wave_count,
      next_wave_at: status === 'finished' || status === 'cancelled' ? null : next,
      destroyed_ratio: ratio,
      tier: hordeTier(ratio),
    }
  }

  let caravan: WorldEventView['caravan'] = null
  if (event.code === 'merchant_caravan' && event.params.resource) {
    const total_lots = event.params.total_lots ?? 0
    const sold = viewer.caravan_lots_sold?.[event.id] ?? 0
    caravan = {
      resource: event.params.resource,
      price: event.params.prices?.[viewer.faction_code] ?? 0,
      remaining_lots: Math.max(0, total_lots - (event.state.sold_lots ?? 0)),
      total_lots,
      player_remaining_lots: Math.max(0, (event.params.player_cap ?? 0) - sold),
    }
  }

  let convoy: WorldEventView['convoy'] = null
  if (event.code === 'crashed_convoy' && point && status === 'active') {
    const cell = await Factory.getRepository().cell.getCell({ coordinates: point }).catch(() => null)
    const rows = cell ? await Factory.getRepository().cell_wreckage.listByCellIds({ cell_ids: [ cell.id ] }) : []
    const row = rows.find(candidate => candidate.world_event_id === event.id)
    convoy = {
      remaining: row
        ? {
          plastic: row.plastic,
          mushroom: row.mushroom,
          plasma: row.plasma,
        }
        : {},
    }
  }

  const text = event.kind === 'story' ? STORY_EVENT_TEXTS[event.code] : undefined
  // Slice 071: the drift in real time and the cell under the centre now (at the end once finished).
  const drifting = driftingRegionOf(event, gameTimeScale)
  const current = drifting ? driftCenter(drifting, event.starts_at, Math.min(at, event.finished_at ?? event.ends_at)) : null
  const clamp = (value: number) => Math.min(WORLD_SIZE, Math.max(1, Math.round(value)))
  const region: WorldEventView['region'] = drifting && current
    ? {
      center: drifting.center,
      radius: drifting.radius,
      drift: drifting.drift ?? null,
      current_center: {
        x: clamp(current.x),
        y: clamp(current.y),
      },
    }
    : null
  return {
    id: event.id,
    kind: event.kind,
    code: event.code,
    status,
    announce_at: event.announce_at,
    starts_at: event.starts_at,
    ends_at: event.ends_at,
    finished_at: event.finished_at,
    region,
    point,
    effects,
    clearings: viewer.clearings?.[event.id] ?? [],
    horde,
    caravan,
    convoy,
    story: text ? {
      title: text.title,
      body: text.body,
    } : null,
  }
}

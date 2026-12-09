import type { RelicCode } from '#core/journal/constant/arc'
import type { WorldEventPort } from '#app/port/world-event'
import type { Coordinates } from '#core/world/value/coordinates'
import type { WorldEventCode } from '#core/world-event/constant/code'
import {
  CLEAR_SKY_SOLAR_MULTIPLIER,
  FAVOURABLE_RESOURCE_MULTIPLIERS,
  MIST_ESPIONAGE_PENALTY,
  MIST_MOVEMENT_MULTIPLIER,
  STORM_MOVEMENT_MULTIPLIER,
  TAILWIND_MOVEMENT_MULTIPLIER,
} from '#core/world-event/constant/rules'
import {
  multiply,
  NEUTRAL_RESOURCE_MULTIPLIER,
  type WorldEventProductionModifiers,
} from '#core/production/multipliers'
import type { Resource } from '#shared/resource'
import { regionAt, type DriftingRegion } from '#core/world-event/drift'
import {
  driftingRegionOf,
  manhattan,
  regionContains,
} from '#core/world-event/region'
import type {
  WorldEventClearingRecord,
  WorldEventRecord,
} from '#core/world-event/type'
import { gameTimeScale } from '#shared/game-time-scale'

type CachedRegion = {
  id: string
  code: WorldEventCode
  /** The stored region with its real-time drift (slice 071). */
  region: DriftingRegion
  starts_at: number
  ends_at: number
}

/** A Trouée of a cached event (slice 076): its Manhattan disc and its times. */
type CachedClearing = Pick<WorldEventClearingRecord, 'world_event_id' | 'center' | 'radius' | 'starts_at' | 'ends_at'>

/** The Trouée lifts its event on the cell at `at` (Manhattan distance to its centre ≤ radius, `starts_at ≤ at < ends_at`). */
export const clearingContains = (clearing: CachedClearing, cell: Coordinates, at: number): boolean => clearing.starts_at <= at
  && at < clearing.ends_at
  && manhattan(clearing.center, cell) <= clearing.radius

/**
 * Active environmental events with their regions (slice 053), kept in memory so the 5 s gather pulse, movement
 * creation and the incoming list stay cheap. Reloaded on each transition and at boot. A drifting region (slice 071) is
 * tested at its position at the instant read, so every reader follows the cloud.
 */
class WorldEventModifierCache {
  private regions: CachedRegion[] = []
  private clearings: CachedClearing[] = []

  load(events: WorldEventRecord[], scale = gameTimeScale, clearings: CachedClearing[] = []): void {
    this.clearings = clearings
    this.regions = events
      .filter(event => event.kind === 'environment' && event.status === 'active' && event.region)
      .map(event => ({
        id: event.id,
        code: event.code,
        region: driftingRegionOf(event, scale) as DriftingRegion,
        starts_at: event.starts_at,
        ends_at: event.ends_at,
      }))
  }

  /**
   * Regions of `code` active at `at` whose cloud covers the cell at that instant (slice 071: drifting regions move),
   * unless a Trouée of that event contains the cell at that instant (slice 076): every reader inherits the Trouée here.
   */
  covering(code: WorldEventCode, cell: Coordinates, at: number): CachedRegion[] {
    return this.regions.filter(entry => entry.code === code
      && entry.starts_at <= at
      && at < entry.ends_at
      && regionContains(regionAt(entry.region, entry.starts_at, at), cell)
      && !this.clearings.some(clearing => clearing.world_event_id === entry.id && clearingContains(clearing, cell, at)))
  }
}

type WorldEventServiceDeps = {
  triggerStory: WorldEventPort['triggerStory']
  finish: WorldEventPort['finish']
  onWreckageEmptied: WorldEventPort['onWreckageEmptied']
  reload: () => Promise<WorldEventRecord[]>
  /** The Trouées of these events not yet ended (slice 076). */
  reloadClearings?: (world_event_ids: string[]) => Promise<WorldEventClearingRecord[]>
}

/**
 * Slice 053 entry points for other slices: implements the `WorldEventPort` that slice 048 (`onWreckageEmptied`) and
 * slice 050 (`triggerStory`, `finish`) call, and serves the environment hooks (production, movement duration,
 * incoming attacks, espionage, markers) from the modifier cache.
 */
export class WorldEventService implements WorldEventPort {
  private readonly cache = new WorldEventModifierCache()

  constructor(private readonly deps: WorldEventServiceDeps) {}

  onWreckageEmptied(params: { world_event_id: string, at: number }): Promise<void> {
    return this.deps.onWreckageEmptied(params)
  }

  triggerStory(params: { code: string, relic_code: RelicCode, power_id: string, at: number }): Promise<{ fired: boolean }> {
    return this.deps.triggerStory(params)
  }

  finish(params: { world_event_id: string, at: number }): Promise<void> {
    return this.deps.finish(params)
  }

  /** Reloads the active environmental regions (each transition, boot). */
  async reloadModifiers(): Promise<void> {
    const events = await this.deps.reload()
    const ids = events.filter(event => event.code === 'radioactive_storm' || event.code === 'mist').map(event => event.id)
    const clearings = ids.length > 0 && this.deps.reloadClearings
      ? (await this.deps.reloadClearings(ids)).filter(clearing => clearing.refunded_at === null)
      : []
    this.cache.load(events, undefined, clearings)
  }

  /** Test helper and transition hook: replaces the cached events and their Trouées. */
  loadModifiers(events: WorldEventRecord[], scale?: number, clearings: CachedClearing[] = []): void {
    this.cache.load(events, scale, clearings)
  }

  /**
   * The production modifiers of a place (slices 053, 076): a storm over it (the Coupole is applied by the core), the
   * product of the covering Embellies' resource multipliers, the clear sky's solar factor and the covering codes (one
   * storm line at most) for the breakdown lines.
   */
  getProductionModifiers(coordinates: Coordinates, at: number): WorldEventProductionModifiers {
    const codes: WorldEventCode[] = []
    const storm = this.cache.covering('radioactive_storm', coordinates, at).length > 0
    if (storm) {
      codes.push('radioactive_storm')
    }
    let resource: Resource = NEUTRAL_RESOURCE_MULTIPLIER
    let solar = 1
    for (const code of [
      'fertile_rain',
      'clear_sky',
      'tailwind',
    ] as const) {
      const count = this.cache.covering(code, coordinates, at).length
      for (let index = 0; index < count; index += 1) {
        codes.push(code)
        resource = multiply(resource, {
          ...NEUTRAL_RESOURCE_MULTIPLIER,
          ...FAVOURABLE_RESOURCE_MULTIPLIERS[code],
        })
        if (code === 'clear_sky') {
          solar *= CLEAR_SKY_SOLAR_MULTIPLIER
        }
      }
    }
    return {
      storm,
      resource,
      solar,
      codes,
    }
  }

  /**
   * The lines behind the movement duration factor (slice 076 §3.1): the strongest harmful cloud over the origin or the
   * destination (storm × 1.25, else mist × 1.1), and a wind over either (× 0.8, once).
   */
  getMovementWorldEvent(origin: Coordinates, destination: Coordinates, at: number): { code: WorldEventCode, multiplier: number }[] {
    const inside = (code: WorldEventCode) => this.cache.covering(code, origin, at).length > 0
      || this.cache.covering(code, destination, at).length > 0
    const lines: { code: WorldEventCode, multiplier: number }[] = []
    if (inside('radioactive_storm')) {
      lines.push({
        code: 'radioactive_storm',
        multiplier: STORM_MOVEMENT_MULTIPLIER,
      })
    } else if (inside('mist')) {
      lines.push({
        code: 'mist',
        multiplier: MIST_MOVEMENT_MULTIPLIER,
      })
    }
    if (inside('tailwind')) {
      lines.push({
        code: 'tailwind',
        multiplier: TAILWIND_MOVEMENT_MULTIPLIER,
      })
    }
    return lines
  }

  /** `harmful × favourable` (slice 076): storm 1.25, else mist 1.1, else 1; × 0.8 under a wind at either end. */
  getMovementDurationMultiplier(origin: Coordinates, destination: Coordinates, at: number): number {
    return this.getMovementWorldEvent(origin, destination, at).reduce((product, line) => product * line.multiplier, 1)
  }

  /** « Brume »: attacks and spies into the region are hidden from their target until they arrive. */
  isMisted(coordinates: Coordinates, at: number): boolean {
    return this.cache.covering('mist', coordinates, at).length > 0
  }

  /** Spy tier penalty of a mission into the mist. */
  getEspionagePenalty(coordinates: Coordinates, at: number): number {
    return this.isMisted(coordinates, at) ? MIST_ESPIONAGE_PENALTY : 0
  }
}

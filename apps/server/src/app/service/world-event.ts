import type { RelicCode } from '#core/journal/constant/arc'
import type { WorldEventPort } from '#app/port/world-event'
import type { Coordinates } from '#core/world/value/coordinates'
import type { WorldEventCode } from '#core/world-event/constant/code'
import {
  MIST_ESPIONAGE_PENALTY,
  MIST_MOVEMENT_MULTIPLIER,
  STORM_MOVEMENT_MULTIPLIER,
  STORM_PRODUCTION_MULTIPLIER,
} from '#core/world-event/constant/rules'
import { regionAt, type DriftingRegion } from '#core/world-event/drift'
import {
  driftingRegionOf,
  regionContains,
} from '#core/world-event/region'
import type { WorldEventRecord } from '#core/world-event/type'
import { gameTimeScale } from '#shared/game-time-scale'

type CachedRegion = {
  id: string
  code: WorldEventCode
  /** The stored region with its real-time drift (slice 071). */
  region: DriftingRegion
  starts_at: number
  ends_at: number
}

/**
 * Active environmental events with their regions (slice 053), kept in memory so the 5 s gather pulse, movement
 * creation and the incoming list stay cheap. Reloaded on each transition and at boot. A drifting region (slice 071) is
 * tested at its position at the instant read, so every reader follows the cloud.
 */
class WorldEventModifierCache {
  private regions: CachedRegion[] = []

  load(events: WorldEventRecord[], scale = gameTimeScale): void {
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

  /** Regions of `code` active at `at` whose cloud covers the cell at that instant (slice 071: drifting regions move). */
  covering(code: WorldEventCode, cell: Coordinates, at: number): CachedRegion[] {
    return this.regions.filter(entry => entry.code === code
      && entry.starts_at <= at
      && at < entry.ends_at
      && regionContains(regionAt(entry.region, entry.starts_at, at), cell))
  }
}

type WorldEventServiceDeps = {
  triggerStory: WorldEventPort['triggerStory']
  finish: WorldEventPort['finish']
  onWreckageEmptied: WorldEventPort['onWreckageEmptied']
  reload: () => Promise<WorldEventRecord[]>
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
    this.cache.load(await this.deps.reload())
  }

  /** Test helper and transition hook: replaces the cached events. */
  loadModifiers(events: WorldEventRecord[], scale?: number): void {
    this.cache.load(events, scale)
  }

  /** « Tempête radioactive »: production × 0.7 inside the region (1 elsewhere). */
  getProductionMultiplier(coordinates: Coordinates, at: number): number {
    return this.cache.covering('radioactive_storm', coordinates, at).length > 0 ? STORM_PRODUCTION_MULTIPLIER : 1
  }

  /** The production breakdown line (`world_event`) of a location, `null` outside any storm. */
  getProductionEvent(coordinates: Coordinates, at: number): { code: WorldEventCode, multiplier: number } | null {
    const multiplier = this.getProductionMultiplier(coordinates, at)
    return multiplier === 1
      ? null
      : {
        code: 'radioactive_storm',
        multiplier,
      }
  }

  /** Storm × 1.25 and mist × 1.1 when the origin or the destination is inside (the strongest region applies). */
  getMovementDurationMultiplier(origin: Coordinates, destination: Coordinates, at: number): number {
    const inside = (code: WorldEventCode) => this.cache.covering(code, origin, at).length > 0
      || this.cache.covering(code, destination, at).length > 0
    if (inside('radioactive_storm')) {
      return STORM_MOVEMENT_MULTIPLIER
    }
    if (inside('mist')) {
      return MIST_MOVEMENT_MULTIPLIER
    }
    return 1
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

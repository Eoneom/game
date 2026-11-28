import {
  endSurfacing,
  pickSurfacingCandidate,
  surfaceSite,
} from '#app/command/relic/world-port'
import type { RelicWorldPort } from '#app/port/relic-world'
import type { RelicCode } from '#core/journal/constant/arc'
import type { Site } from '#core/site/type'
import type { Coordinates } from '#core/world/value/coordinates'

/** `RelicWorldPort` of slice 050, for slice 053's « Résurgence ». */
export class EngineRelicWorldPort implements RelicWorldPort {
  async pickSurfacingCandidate(): Promise<RelicCode | null> {
    return pickSurfacingCandidate()
  }

  async surfaceSite(args: { relic_code: RelicCode, cell: Coordinates, world_event_id: string, expires_at: number, at: number }): Promise<Site | null> {
    return surfaceSite(args)
  }

  async endSurfacing(args: { world_event_id: string, at: number }): Promise<void> {
    await endSurfacing(args)
  }
}

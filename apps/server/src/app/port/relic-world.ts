import type { RelicCode } from '#core/journal/constant/arc'
import type { Site } from '#core/site/type'
import type { Coordinates } from '#core/world/value/coordinates'

/** « Résurgence » world events (slice 053) ask the relic engine for surfacing sites (slice 050 §12). */
export interface RelicWorldPort {
  /** An `excavate` relic with an unclaimed copy and no active surfacing site (most unclaimed first, then content order). */
  pickSurfacingCandidate(): Promise<RelicCode | null>
  /** A surfacing site on that cell (or the nearest free one), ending with the world event. */
  surfaceSite(args: { relic_code: RelicCode, cell: Coordinates, world_event_id: string, expires_at: number, at: number }): Promise<Site | null>
  /** The event ended without a winner: the surfacing site goes, the copy stays unclaimed. */
  endSurfacing(args: { world_event_id: string, at: number }): Promise<void>
}

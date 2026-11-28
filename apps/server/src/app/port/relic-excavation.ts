import type { RelicDigResult } from '#core/expedition/type'
import type { RelicCode } from '#core/journal/constant/arc'
import type { Site } from '#core/site/type'
import type { Coordinates } from '#core/world/value/coordinates'

/** Relic dig of a dig or surfacing site event (slice 049 → slice 050 « Excavation »), in the resolution transaction. */
export interface RelicExcavationPort {
  dig(args: {
    player_id: string
    relic_code: RelicCode
    /** The dig or surfacing site (deleted on success); `null` when it vanished. */
    site: Site | null
    /** The expedition's origin: the copy lands in that city when it is still the player's. */
    origin: Coordinates
    at: number
  }): Promise<{ result: RelicDigResult, copy_id: string | null }>
}

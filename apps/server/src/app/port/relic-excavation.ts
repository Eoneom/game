import type { RelicDigResult } from '#core/expedition/type'
import type { RelicCode } from '#core/journal/constant/arc'

/** Relic dig of a dig site event (slice 049 → slice 050 « Excavation »), in the resolution transaction. */
export interface RelicExcavationPort {
  dig(args: { player_id: string, relic_code: RelicCode, at: number }): Promise<RelicDigResult>
}

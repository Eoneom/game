import { excavateRelic } from '#app/command/relic/excavate'
import { RelicExcavationPort } from '#app/port/relic-excavation'
import type { RelicDigResult } from '#core/expedition/type'
import type { RelicCode } from '#core/journal/constant/arc'
import type { Site } from '#core/site/type'
import type { Coordinates } from '#core/world/value/coordinates'

/** Relic digs of dig and surfacing sites (slice 049 → 050), answered by the relic engine. */
export class RelicEngineExcavationPort implements RelicExcavationPort {
  async dig(args: {
    player_id: string
    relic_code: RelicCode
    site: Site | null
    origin: Coordinates
    at: number
  }): Promise<{ result: RelicDigResult, copy_id: string | null }> {
    return excavateRelic(args)
  }
}

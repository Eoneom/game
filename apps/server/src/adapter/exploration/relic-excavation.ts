import { RelicExcavationPort } from '#app/port/relic-excavation'
import type { RelicDigResult } from '#core/expedition/type'

/** Until slice 050 ships no relic copy exists: every dig finds the site empty. */
export class NoRelicExcavationPort implements RelicExcavationPort {
  async dig(): Promise<RelicDigResult> {
    return 'none_left'
  }
}

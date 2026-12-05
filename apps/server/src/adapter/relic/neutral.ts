import type {
  RelicCaptureResult,
  RelicPort,
} from '#app/port/relic'
import type { RelicCode } from '#core/journal/constant/arc'
import type { ActiveRelicEffect } from '#core/relic/type'

/** No relic anywhere: neutral hooks, empty spy lists, no theft. Bound by the test setup (slice 050). */
export class NeutralRelicPort implements RelicPort {
  async activeEffects(): Promise<ActiveRelicEffect[]> {
    return []
  }

  async activeEffectsOf({ player_ids }: { player_ids: string[] }): Promise<Map<string, ActiveRelicEffect[]>> {
    return new Map(player_ids.map(player_id => [
      player_id,
      [],
    ]))
  }

  async revealToSpy(): Promise<{ code: RelicCode, name: string }[]> {
    return []
  }

  async captureCity({ city_id }: { city_id: string }): Promise<RelicCaptureResult> {
    return {
      city_id,
      entries: [],
    }
  }

  async writeCaptureReports(): Promise<void> {
    // Nothing to report.
  }
}

import { Factory } from '#adapter/factory'
import {
  captureCityRelics,
  writeCaptureRelicReports,
} from '#app/command/relic/capture'
import { relicName } from '#app/command/relic/shared'
import type {
  RelicCaptureResult,
  RelicPort,
} from '#app/port/relic'
import {
  loadActiveRelicEffects,
  loadActiveRelicEffectsOf,
} from '#app/query/relic/effects'
import type { RelicCode } from '#core/journal/constant/arc'
import type { ActiveRelicEffect } from '#core/relic/type'
import type { Coordinates } from '#core/world/value/coordinates'

/** The relic engine behind the modifier hooks, spy reports and captures (slice 050). */
export class EngineRelicPort implements RelicPort {
  async activeEffects(args: { player_id: string, at: number }): Promise<ActiveRelicEffect[]> {
    return loadActiveRelicEffects(args)
  }

  async activeEffectsOf(args: { player_ids: string[], at: number }): Promise<Map<string, ActiveRelicEffect[]>> {
    return loadActiveRelicEffectsOf(args)
  }

  async revealToSpy({
    city_id,
    spy_player_id,
    at,
  }: { city_id: string, spy_player_id: string, at: number }): Promise<{ code: RelicCode, name: string }[]> {
    const repository = Factory.getRepository()
    const held = (await repository.relic.listByCity({ city_id })).filter(copy => copy.state === 'held')
    for (const copy of held) {
      await repository.relic.addSeen({
        player_id: spy_player_id,
        relic_code: copy.relic_code,
        seen_at: at,
      })
    }
    return held.map(copy => ({
      code: copy.relic_code,
      name: relicName(copy.relic_code),
    }))
  }

  async captureCity(args: {
    city_id: string
    city_coordinates: Coordinates
    attacker_player_id: string
    defender_player_id: string
    attacker_has_carrier: boolean
    at: number
  }): Promise<RelicCaptureResult> {
    return captureCityRelics(args)
  }

  async writeCaptureReports(args: {
    capture: RelicCaptureResult
    attacker_report_id: string
    defender_report_id: string
    at: number
  }): Promise<void> {
    await writeCaptureRelicReports(args)
  }
}

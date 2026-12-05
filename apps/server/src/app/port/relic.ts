import type { RelicCode } from '#core/journal/constant/arc'
import type {
  ActiveRelicEffect,
  ReportBattleRelic,
} from '#core/relic/type'
import type { Coordinates } from '#core/world/value/coordinates'

/** One copy's fate when its city is captured (slice 050 « Theft on capture »). */
export interface RelicCaptureEntry extends ReportBattleRelic {
  copy_id: string
  copy_index: number
  /** Not stolen: the defender's city it was evacuated to. */
  evacuated_to_city_id: string | null
  no_refuge: boolean
  /** Who loses the copy (the defender, or the rebuilding player for a reserved copy). */
  previous_player_id: string
  /** The thief when `stolen`. */
  new_player_id: string | null
}

export interface RelicCaptureResult {
  city_id: string
  entries: RelicCaptureEntry[]
}

/**
 * What the rest of the game asks the relic engine (slice 050): the effects that feed the existing modifier hooks, the
 * relics a tier ≥ 3 spy report lists, and the theft step of a capture. Tests bind a neutral adapter.
 */
export interface RelicPort {
  /** Every effect applying to the player now: passives (and drawbacks) of awake held copies, and live active effects. */
  activeEffects(args: { player_id: string, at: number }): Promise<ActiveRelicEffect[]>
  /** `activeEffects` of several players at once, with a fixed number of queries (gathering pulse, slice 072). */
  activeEffectsOf(args: { player_ids: string[], at: number }): Promise<Map<string, ActiveRelicEffect[]>>
  /** Relics held in a city when a spy arrives (tier ≥ 3); records them as seen by the spy's owner. */
  revealToSpy(args: { city_id: string, spy_player_id: string, at: number }): Promise<{ code: RelicCode, name: string }[]>
  /** Theft roll of every copy held (or rebuilt) in a captured city, after the ownership transfer. */
  captureCity(args: {
    city_id: string
    city_coordinates: Coordinates
    attacker_player_id: string
    defender_player_id: string
    attacker_has_carrier: boolean
    at: number
  }): Promise<RelicCaptureResult>
  /** The `relic` reports of a capture, once the battle reports exist. */
  writeCaptureReports(args: {
    capture: RelicCaptureResult
    attacker_report_id: string
    defender_report_id: string
    at: number
  }): Promise<void>
}

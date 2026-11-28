import type {
  RelicDefinition,
  RelicPowerDefinition,
} from '#content/relics/schema'
import {
  RELIC_HOLD_LIMIT,
  RELIC_STUDY_BASE_SECONDS,
  RELIC_STUDY_SPEEDUP_PER_LEVEL,
  RELIC_THEFT_PER_RELIQUARY_LEVEL,
  RELIC_TRANSFER_MS_PER_CELL,
  RELIC_TRANSFER_SPEED,
  RELIQUARY_STUDY_LEVEL,
} from '#core/relic/constant/rules'
import type { RelicCode } from '#core/journal/constant/arc'
import type { RelicCopyRecord } from '#core/relic/type'
import type { Coordinates } from '#core/world/value/coordinates'
import {
  scaleGameDurationMs,
  scaleGameDurationSeconds,
} from '#shared/game-time-scale'

type HoldCheck = 'ok' | 'already_held' | 'limit_reached'

export class RelicService {
  /** Holding limits (slice 050 « Holding limits »): one copy per relic, `RELIC_HOLD_LIMIT` copies in total. */
  static canHold(copies: Pick<RelicCopyRecord, 'relic_code' | 'state'>[], relic_code: RelicCode): HoldCheck {
    const owned = copies.filter(copy => copy.state !== 'unclaimed')
    if (owned.some(copy => copy.relic_code === relic_code)) {
      return 'already_held'
    }
    if (owned.length >= RELIC_HOLD_LIMIT) {
      return 'limit_reached'
    }
    return 'ok'
  }

  /** Powers work only while the copy is `held` and awake. */
  static isActive(copy: Pick<RelicCopyRecord, 'state' | 'dormant'>): boolean {
    return copy.state === 'held' && !copy.dormant
  }

  /** Revealed to a player: not hidden, or in their knowledge. */
  static isRevealed(power: RelicPowerDefinition, known: ReadonlySet<string>): boolean {
    return !power.hidden || known.has(power.id)
  }

  /** The first hidden power the player has not revealed, in data order (« Étudier »). */
  static nextToStudy(relic: RelicDefinition, known: ReadonlySet<string>): RelicPowerDefinition | null {
    return relic.powers.find(power => power.hidden && !known.has(power.id)) ?? null
  }

  /** 8 h × (1 − 0.1 × (level − 2)), in game seconds before scaling. */
  static studySeconds(reliquary_level: number): number {
    const speedup = Math.max(0, reliquary_level - RELIQUARY_STUDY_LEVEL) * RELIC_STUDY_SPEEDUP_PER_LEVEL
    return Math.round(RELIC_STUDY_BASE_SECONDS * (1 - speedup))
  }

  /** Scaled study duration in ms. */
  static studyDurationMs(reliquary_level: number): number {
    return scaleGameDurationSeconds(this.studySeconds(reliquary_level)) * 1000
  }

  /** Content seconds scaled by `GAME_TIME_SCALE`, in ms. */
  static scaledMs(seconds: number): number {
    return scaleGameDurationSeconds(seconds) * 1000
  }

  /** Manhattan distance × 10 000 ms / speed, scaled like movements. */
  static transferDurationMs(from: Coordinates, to: Coordinates): number {
    const distance = Math.abs(from.x - to.x) + Math.abs(from.y - to.y)
    return scaleGameDurationMs(Math.max(1, distance) * RELIC_TRANSFER_MS_PER_CELL / RELIC_TRANSFER_SPEED)
  }

  /** Theft protection of a Reliquaire level, shown in the panel (« −24 % »). */
  static theftProtection(reliquary_level: number): number {
    return Math.round(reliquary_level * RELIC_THEFT_PER_RELIQUARY_LEVEL * 100) / 100
  }
}

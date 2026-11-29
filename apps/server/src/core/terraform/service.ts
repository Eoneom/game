import {
  OUTPOST_TERRAFORM_TYPES,
  OUTPOST_TERRAFORM_TYPE_RESOURCE,
  TERRAFORM_CANCEL_REFUND,
  TERRAFORM_COEFFICIENT_CAP,
  TERRAFORM_DURATION_MS,
  TERRAFORM_ENGINEER_TIME_MULTIPLIER,
  TERRAFORM_RESOURCES,
  TERRAFORM_STATION_SPEEDUP_FROM_LEVEL,
  TERRAFORM_STATION_SPEEDUP_PER_LEVEL,
  TERRAFORM_TIERS,
  TERRAFORM_TIER_RULES,
  TERRAFORM_TRACKS,
  TERRAFORM_TRACK_RESOURCE,
} from '#core/terraform/constant'
import { TerraformError } from '#core/terraform/error'
import type {
  CellImprovement,
  OutpostTerraformType,
  TerraformCost,
  TerraformResource,
  TerraformTier,
  TerraformTrack,
} from '#core/terraform/type'
import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import { TroopService } from '#core/troop/service'
import type { TroopCount } from '#core/troop/type'
import type { Resource } from '#shared/resource'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { effectiveCoefficient } from '#core/terraform/coefficient'

/** Coefficients and bonuses are kept in hundredths (numeric(3,2)). */
const round2 = (value: number): number => Math.round(value * 100) / 100

/** The cell's base coefficients as terraforming reads them. */
interface BaseCoefficients {
  resource_coefficient: Resource
  solar_coefficient: number
}

/** Pure rules of slice 060: tracks, tiers, costs, durations and the 3.5 cap. */
export class TerraformService {
  static isTrack(value: unknown): value is TerraformTrack {
    return typeof value === 'string' && (TERRAFORM_TRACKS as readonly string[]).includes(value)
  }

  static isTier(value: unknown): value is TerraformTier {
    return typeof value === 'string' && (TERRAFORM_TIERS as readonly string[]).includes(value)
  }

  static isOutpostType(value: unknown): value is OutpostTerraformType {
    return typeof value === 'string' && (OUTPOST_TERRAFORM_TYPES as readonly string[]).includes(value)
  }

  static assertTrack(value: unknown): TerraformTrack {
    if (!this.isTrack(value)) {
      throw new Error(TerraformError.INVALID_TRACK)
    }
    return value
  }

  static assertTier(value: unknown): TerraformTier {
    if (!this.isTier(value)) {
      throw new Error(TerraformError.INVALID_TIER)
    }
    return value
  }

  /** Water and solar are city-only tracks; plasma is never terraformed (§3). */
  static assertOutpostType(value: unknown): OutpostTerraformType {
    if (!this.isOutpostType(value)) {
      throw new Error(TerraformError.INVALID_TYPE)
    }
    return value
  }

  static trackResource(track: TerraformTrack): TerraformResource {
    return TERRAFORM_TRACK_RESOURCE[track]
  }

  static typeResource(type: OutpostTerraformType): TerraformResource {
    return OUTPOST_TERRAFORM_TYPE_RESOURCE[type]
  }

  static gain(tier: TerraformTier): number {
    return TERRAFORM_TIER_RULES[tier].gain
  }

  static stationLevel(tier: TerraformTier): number {
    return TERRAFORM_TIER_RULES[tier].station_level
  }

  /** Tiers open at station levels 1 / 4 / 8 (§2); an outpost order uses its source city's station. */
  static isTierUnlocked({
    tier,
    station_level,
  }: {
    tier: TerraformTier
    station_level: number
  }): boolean {
    return station_level >= this.stationLevel(tier)
  }

  static assertTierUnlocked(args: { tier: TerraformTier, station_level: number }): void {
    if (!this.isTierUnlocked(args)) {
      throw new Error(TerraformError.STATION_LEVEL)
    }
  }

  /** Cost of one run: the same for every repeat; the `aquifer` track adds water, half the plasma amount. */
  static cost({
    tier,
    resource,
  }: {
    tier: TerraformTier
    resource: TerraformResource
  }): TerraformCost {
    const rules = TERRAFORM_TIER_RULES[tier]
    return {
      plastic: rules.plastic,
      mushroom: rules.mushroom,
      plasma: rules.plasma,
      water: resource === 'water' ? rules.plasma / 2 : 0,
    }
  }

  /** 80 % of a cancelled city project's cost, rounded down. */
  static refund(cost: TerraformCost): Resource {
    return {
      plastic: Math.floor(cost.plastic * TERRAFORM_CANCEL_REFUND),
      mushroom: Math.floor(cost.mushroom * TERRAFORM_CANCEL_REFUND),
      plasma: Math.floor(cost.plasma * TERRAFORM_CANCEL_REFUND),
      water: Math.floor(cost.water * TERRAFORM_CANCEL_REFUND),
    }
  }

  /** Station levels 9 and 10 take 5 % off each (§2): 1, 0.95, 0.9. */
  static stationDurationMultiplier(station_level: number): number {
    const extra = Math.max(0, station_level - TERRAFORM_STATION_SPEEDUP_FROM_LEVEL)
    return round2(1 - extra * TERRAFORM_STATION_SPEEDUP_PER_LEVEL)
  }

  /** 24 h for every tier, × the station multiplier, ÷ 2 with an engineer on site; scaled by `GAME_TIME_SCALE`. */
  static durationMs({
    station_level,
    engineer = false,
  }: {
    station_level: number
    engineer?: boolean
  }): number {
    const engineer_multiplier = engineer ? TERRAFORM_ENGINEER_TIME_MULTIPLIER : 1
    return scaleGameDurationMs(Math.round(TERRAFORM_DURATION_MS * this.stationDurationMultiplier(station_level) * engineer_multiplier))
  }

  static baseCoefficient(cell: BaseCoefficients, resource: TerraformResource): number {
    return resource === 'solar' ? cell.solar_coefficient : cell.resource_coefficient[resource]
  }

  static effectiveCoefficient(base: number, bonus: number): number {
    return effectiveCoefficient(base, bonus)
  }

  /**
   * What is left before the cap, rounded up to the hundredth (bonuses are stored in hundredths): the last run
   * lands the effective value exactly on 3.5 even when the base has more decimals.
   */
  static room(base: number, bonus: number): number {
    const left = Math.round((TERRAFORM_COEFFICIENT_CAP - base - bonus) * 1e6) / 1e6
    return Math.max(0, Math.ceil(left * 100 - 1e-6) / 100)
  }

  static isCapReached(base: number, bonus: number): boolean {
    return this.room(base, bonus) <= 0
  }

  static assertBelowCap(base: number, bonus: number): void {
    if (this.isCapReached(base, bonus)) {
      throw new Error(TerraformError.CAP_REACHED)
    }
  }

  /** A run near the cap adds only what is left (§1); its cost is unchanged. */
  static appliedGain({
    base,
    bonus,
    tier,
  }: {
    base: number
    bonus: number
    tier: TerraformTier
  }): number {
    return Math.min(this.gain(tier), this.room(base, bonus))
  }

  /** The new bonus after a run: no limit of its own, only the cap on the effective value. */
  static nextBonus(args: { base: number, bonus: number, tier: TerraformTier }): number {
    return round2(args.bonus + this.appliedGain(args))
  }

  /** Bonuses above zero, for the hover card, the spy report and the exploration data. */
  static hasImprovement(improvement: CellImprovement): boolean {
    return TERRAFORM_RESOURCES.some(resource => improvement[resource] > 0)
  }

  /**
   * Carriers for one convoy (§3): the biggest carriers of the source city first, as few as needed to carry `load`.
   * The « Caravane blindée » (slice 056) only transports and moves home, so it is never picked.
   */
  static pickCarriers({
    load,
    available,
    carrier_capacity_multiplier = 1,
  }: {
    load: number
    available: TroopCount[]
    carrier_capacity_multiplier?: number
  }): TroopCount[] {
    const stacks = available
      .filter(troop => troop.count > 0
        && troop.code !== TroopCode.MERCHANTS_CARAVAN
        && TroopService.roleFor(troop.code) === TroopRole.CARRIER
        && TroopService.getTransportCapacity(troop.code, carrier_capacity_multiplier) > 0)
      .map(troop => ({
        ...troop,
        capacity: TroopService.getTransportCapacity(troop.code, carrier_capacity_multiplier),
      }))
      .sort((a, b) => b.capacity - a.capacity || a.code.localeCompare(b.code))
    const picked: TroopCount[] = []
    let remaining = load
    for (const stack of stacks) {
      if (remaining <= 0) {
        break
      }
      const count = Math.min(stack.count, Math.ceil(remaining / stack.capacity))
      picked.push({
        code: stack.code,
        count,
      })
      remaining -= count * stack.capacity
    }
    if (remaining > 0) {
      throw new Error(TerraformError.NOT_ENOUGH_CARRIERS)
    }
    return picked
  }
}

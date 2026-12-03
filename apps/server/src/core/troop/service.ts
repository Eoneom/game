import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { CombatRole } from '#core/troop/constant/combat-role'
import { troop_characteristics } from '#core/troop/constant/characteristic'
import { FactionCode } from '#core/faction/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { troop_faction } from '#core/troop/constant/faction'
import { non_playable_faction_codes } from '#core/faction/constant/playable'
import { GUILD_TROOP_CODES } from '#core/guild/constant/exclusive'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MOVEMENT_BASE_LIMIT } from '#core/troop/constant/movement-limit'
import { troop_order } from '#core/troop/constant/order'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyService } from '#core/technology/service'
import { CombatError } from '#core/combat/error'
import { AllianceError } from '#core/alliance/error'
import { WreckageError } from '#core/wreckage/error'
import { WorldEventError } from '#core/world-event/error'
import {
  EarningTroopCode,
  troop_earnings
} from '#core/troop/constant/earnings'
import {
  TroopRole,
  troop_role
} from '#core/troop/constant/role'
import { resource_transport_weight } from '#core/troop/constant/transport-weight'
import { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import { WRECKAGE_LOCAL_COLLECT_SECONDS } from '#core/wreckage/constant/share'
import { Coordinates } from '#core/world/value/coordinates'
import {
  gameTimeScale, scaleGameDurationMs 
} from '#shared/game-time-scale'
import { id } from '#shared/identification'
import { Resource } from '#shared/resource'
import {
  OngoingRecruitment,
  TroopCount
} from '#core/troop/type'

export class TroopService {
  static launchRecruitment({
    duration,
    count,
    recruitment_time,
  }: {
    duration: number
    count: number
    recruitment_time: number
  }): OngoingRecruitment {
    return {
      finish_at: recruitment_time + duration * 1000,
      remaining_count: count,
      last_progress: recruitment_time,
      started_at: recruitment_time
    }
  }

  static progressRecruitment({
    count,
    recruitment,
    progress_time,
  }: {
    count: number
    recruitment: OngoingRecruitment
    progress_time: number
  }): {
    count: number
    recruitment: OngoingRecruitment | null
  } {
    if (progress_time >= recruitment.finish_at) {
      return {
        count: count + recruitment.remaining_count,
        recruitment: null
      }
    }

    const remaining_time = recruitment.finish_at - recruitment.last_progress
    const count_per_ms = recruitment.remaining_count / remaining_time
    const time_elapsed = progress_time - recruitment.last_progress
    const count_since_last = Math.floor(count_per_ms * time_elapsed)

    return {
      count: count + count_since_last,
      recruitment: {
        finish_at: recruitment.finish_at,
        remaining_count: recruitment.remaining_count - count_since_last,
        last_progress: count_since_last ? progress_time : recruitment.last_progress,
        started_at: recruitment.started_at
      }
    }
  }

  static codesForFaction(faction_code: FactionCode): TroopCode[] {
    return Object.values(TroopCode).filter(code => troop_faction[code] === faction_code)
  }

  static roleFor(code: TroopCode): TroopRole {
    return troop_role[code]
  }

  static findByRole<T extends { code: TroopCode }>({
    troops,
    role
  }: {
    troops: T[]
    role: TroopRole
  }): T | undefined {
    return troops.find(troop => this.roleFor(troop.code) === role)
  }

  /** The faction's own unit types plus the guild exclusives for a playable faction (slice 056). */
  static rosterFor(faction_code: FactionCode): TroopCode[] {
    return non_playable_faction_codes.has(faction_code)
      ? this.codesForFaction(faction_code)
      : [
        ...this.codesForFaction(faction_code),
        ...GUILD_TROOP_CODES,
      ]
  }

  static assertInRoster({
    faction_code,
    troop_code
  }: {
    faction_code: FactionCode
    troop_code: TroopCode
  }): void {
    if (!this.rosterFor(faction_code).includes(troop_code)) {
      throw new Error(TroopError.NOT_IN_FACTION_ROSTER)
    }
  }

  static init({
    player_id,
    cell_id,
    faction_code
  }: {
    player_id: string
    cell_id: string
    faction_code: FactionCode
  }): TroopEntity[] {
    return this.rosterFor(faction_code).map(code => TroopEntity.init({
      cell_id,
      player_id,
      code
    }))
  }

  static haveEnoughTroops({
    origin_troops,
    move_troops
  }: {
    origin_troops: TroopCount[]
    move_troops: TroopCount[]
  }): boolean {
    const is_missing_troop = move_troops.some(move_troop => {
      const origin_troop = origin_troops.find(troop => troop.code === move_troop.code)
      return (origin_troop?.count ?? 0) < move_troop.count
    })

    return !is_missing_troop
  }

  static splitTroops({
    origin_troops,
    troops_to_split
  }: {
    origin_troops: TroopEntity[]
    troops_to_split: TroopCount[]
  }): {
    updated_origin_troops: TroopEntity[]
    split_troops: TroopEntity[]
  } {
    const updated_origin_troops: TroopEntity[] = []
    const split_troops: TroopEntity[] = []

    origin_troops.forEach(origin_troop => {
      const troop_to_split = troops_to_split.find(t => t.code === origin_troop.code)
      if (!troop_to_split) {
        updated_origin_troops.push(origin_troop)
        return
      }

      updated_origin_troops.push(TroopEntity.create({
        ...origin_troop,
        count: origin_troop.count - troop_to_split.count
      }))

      split_troops.push(TroopEntity.create({
        id: id(),
        code: origin_troop.code,
        player_id: origin_troop.player_id,
        cell_id: origin_troop.cell_id,
        count: troop_to_split.count,
        movement_id: null
      }))
    })

    return {
      updated_origin_troops,
      split_troops
    }
  }

  static mergeTroops({
    movement_troops,
    destination_troops,
  }: {
    movement_troops: TroopEntity[]
    destination_troops: TroopEntity[]
  }): TroopEntity[] {
    const merged_troops = [ ...destination_troops ]

    movement_troops.forEach(movement_troop => {
      const destination_troop_index = merged_troops.findIndex(merged_troop => merged_troop.code === movement_troop.code)
      if (destination_troop_index === -1) {
        merged_troops.push(movement_troop)
      } else {
        const merged_troop_in_destination = TroopEntity.create({
          ...merged_troops[destination_troop_index],
          count: merged_troops[destination_troop_index].count + movement_troop.count,
        })

        merged_troops[destination_troop_index] = merged_troop_in_destination
      }
    })

    return merged_troops
  }

  static mergeTroopsInCell({
    movement_troops,
    destination_troops,
    cell_id
  }: {
    movement_troops: TroopEntity[]
    destination_troops: TroopEntity[]
    cell_id: string
  }) {
    const merged_troops = this.mergeTroops({
      movement_troops,
      destination_troops
    })

    return this.assignToCell({
      troops: merged_troops,
      cell_id
    })
  }

  static createMovement({
    troops,
    start_at,
    distance,
    origin,
    destination,
    player_id,
    action,
    resources = {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    },
    combat_strategy = null,
    propulsion_level = 0,
    non_combat_speed_multiplier = 1,
    relic_speed_multiplier = 1,
    exchange_trade_id = null,
    is_return = false,
    duration_ms,
    duration_multiplier = 1,
    arrive_at: fixed_arrive_at,
    path = null,
    route_id = null,
  }: {
    troops: TroopCount[]
    start_at: number
    distance: number
    origin: Coordinates
    destination: Coordinates
    player_id: string
    action: MovementAction
    resources?: Resource
    combat_strategy?: CombatStrategy | null
    /** Owner's `tactical_propulsion` level at creation time (slice 027). */
    propulsion_level?: number
    /** Owner's faction logistics speed bonus at creation time, for movements without combat units (slice 039). */
    non_combat_speed_multiplier?: number
    /** Relic movement speed multiplier at creation time (slice 050). */
    relic_speed_multiplier?: number
    /** Exchange convoy or its return trip (slice 035). */
    exchange_trade_id?: string | null
    /** Return trip, automatic reinforcement return or owner recall (slice 045). */
    is_return?: boolean
    /** Fixed duration instead of the distance formula (local wreckage pickup, slice 048). */
    duration_ms?: number
    /** World event region multiplier (storm, mist; slice 053), fixed at creation. */
    duration_multiplier?: number
    /** Fixed arrival (horde movements, slice 053): overrides every duration rule. */
    arrive_at?: number
    /** Compressed cells of the route whose cost is `distance` (slice 055 §4). */
    path?: string | null
    /** Resource route trip or its return trip (slice 061). */
    route_id?: string | null
  }): { movement: MovementEntity; arrive_at: number } {
    const duration = duration_ms ?? this.getMovementDuration({
      distance,
      troop_codes: troops.map(troop => troop.code),
      propulsion_level,
      non_combat_speed_multiplier,
      relic_speed_multiplier,
      duration_multiplier,
    })

    const arrive_at = fixed_arrive_at ?? start_at + duration
    const movement = MovementEntity.create({
      id: id(),
      player_id,
      action,
      origin,
      destination,
      resources,
      combat_strategy,
      exchange_trade_id,
      is_return,
      started_at: start_at,
      arrive_at,
      path,
      route_id,
    })

    return {
      movement,
      arrive_at 
    }
  }

  static combatRoleFor(code: TroopCode): CombatRole {
    return troop_characteristics[code].combat_role
  }

  /** Movement cap (slice 028): base limit plus the `command_center` levels of every city the player owns. */
  static getMovementLimit({ command_center_levels }: { command_center_levels: number }): number {
    return MOVEMENT_BASE_LIMIT + command_center_levels
  }

  static assertMovementCapacity({
    used,
    limit,
  }: {
    used: number
    limit: number
  }): void {
    if (used >= limit) {
      throw new Error(TroopError.MOVEMENT_LIMIT_REACHED)
    }
  }

  static assertAttackArmy({ move_troops }: { move_troops: TroopCount[] }): void {
    const has_combat = move_troops.some(troop => troop.count > 0 && this.combatRoleFor(troop.code) === CombatRole.COMBAT)
    if (!has_combat) {
      throw new Error(CombatError.COMBAT_TROOP_REQUIRED)
    }

    const has_scout = move_troops.some(troop => troop.count > 0 && this.combatRoleFor(troop.code) === CombatRole.SCOUT)
    if (has_scout) {
      throw new Error(CombatError.SCOUT_NOT_ALLOWED_ON_ATTACK)
    }
  }

  /** `reinforce` (slice 033): `combat`-role troops only, at least one. */
  static assertReinforcementArmy({ move_troops }: { move_troops: TroopCount[] }): void {
    const moving = move_troops.filter(troop => troop.count > 0)
    const only_combat = moving.every(troop => this.combatRoleFor(troop.code) === CombatRole.COMBAT)
    if (moving.length === 0 || !only_combat) {
      throw new Error(AllianceError.COMBAT_TROOPS_ONLY)
    }
  }

  /** `collect` (slice 048): `carrier`- and `salvager`-role troops only, at least one unit. */
  static assertCollectArmy({ move_troops }: { move_troops: TroopCount[] }): void {
    const moving = move_troops.filter(troop => troop.count > 0)
    const only_collectors = moving.every(troop => {
      const role = this.roleFor(troop.code)
      return role === TroopRole.CARRIER || role === TroopRole.SALVAGER
    })
    if (moving.length === 0 || !only_collectors) {
      throw new Error(WreckageError.COLLECTOR_ONLY)
    }
  }

  /** A caravan sale (slice 053) is made by carriers only. */
  static assertCaravanArmy({ move_troops }: { move_troops: TroopCount[] }): void {
    const moving = move_troops.filter(troop => troop.count > 0)
    if (moving.length === 0 || !moving.every(troop => this.roleFor(troop.code) === TroopRole.CARRIER)) {
      throw new Error(WorldEventError.CARAVAN_CARRIERS_ONLY)
    }
  }

  static getTotalTransportCapacity({
    troops,
    carrier_capacity_multiplier = 1,
  }: {
    troops: TroopCount[]
    /** Owner's faction logistics bonus on `carrier`-role units (slice 039). */
    carrier_capacity_multiplier?: number
  }): number {
    return troops.reduce((total, troop) => {
      return total + this.getTransportCapacity(troop.code, carrier_capacity_multiplier) * troop.count
    }, 0)
  }

  static getTransportLoad({ resources }: { resources: Resource }): number {
    return (
      resources.plastic * resource_transport_weight.plastic
      + resources.mushroom * resource_transport_weight.mushroom
      + resources.plasma * resource_transport_weight.plasma
      + resources.water * resource_transport_weight.water
    )
  }

  static assertTransportResources({
    action,
    resources,
    move_troops,
    carrier_capacity_multiplier = 1,
  }: {
    action: MovementAction
    resources: Resource
    move_troops: TroopCount[]
    /** Owner's faction logistics bonus on `carrier`-role units (slice 039). */
    carrier_capacity_multiplier?: number
  }): void {
    const total = resources.plastic + resources.mushroom + resources.plasma + resources.water
    const load = this.getTransportLoad({ resources })
    const has_resources = total > 0
    const has_negative = resources.plastic < 0
      || resources.mushroom < 0
      || resources.plasma < 0
      || resources.water < 0

    if (has_negative) {
      throw new Error(TroopError.TRANSPORT_RESOURCES_REQUIRED)
    }

    // A caravan sale (slice 053) and a terraform convoy (slice 060) carry their cargo like a transport.
    if (action === MovementAction.TRANSPORT || action === MovementAction.CARAVAN || action === MovementAction.TERRAFORM) {
      if (!has_resources) {
        throw new Error(TroopError.TRANSPORT_RESOURCES_REQUIRED)
      }
      const capacity = this.getTotalTransportCapacity({
        troops: move_troops,
        carrier_capacity_multiplier,
      })
      if (load > capacity) {
        throw new Error(TroopError.TRANSPORT_CAPACITY_EXCEEDED)
      }
      return
    }

    if (has_resources) {
      throw new Error(TroopError.TRANSPORT_RESOURCES_NOT_ALLOWED)
    }
  }

  static sortTroops({ troops } : { troops: TroopEntity[] }): TroopEntity[] {
    return troops.sort((a, b) => this.getOrder(a.code) - this.getOrder(b.code))
  }

  /** Local wreckage pickup (origin = destination, slice 048): a fixed duration, scaled like any game duration. */
  static getLocalCollectDuration(): number {
    return scaleGameDurationMs(WRECKAGE_LOCAL_COLLECT_SECONDS * 1000)
  }

  static getMovementDuration({
    distance,
    troop_codes,
    propulsion_level = 0,
    non_combat_speed_multiplier = 1,
    relic_speed_multiplier = 1,
    duration_multiplier = 1,
  }: {
    distance: number
    troop_codes: TroopCode[]
    propulsion_level?: number
    /** Faction logistics bonus (slice 039), applied only when no troop code is `combat`-role. */
    non_combat_speed_multiplier?: number
    /** Relic speed multiplier (slice 050), already resolved for this movement. */
    relic_speed_multiplier?: number
    /** World event region multiplier on the duration (slice 053). */
    duration_multiplier?: number
  }): number {
    const slowest_speed = this.getSlowestSpeed({
      troop_codes,
      propulsion_level,
      non_combat_speed_multiplier,
      relic_speed_multiplier,
    })
    return scaleGameDurationMs(distance / slowest_speed * duration_multiplier)
  }

  /**
   * Speed of the slowest unit. A movement without any `combat`-role unit gets the faction logistics bonus
   * (slice 039); Propulsion tactique only boosts `combat`-role units (slice 027), so the two never stack.
   */
  /** A movement with at least one `combat`-role unit is a combat movement (speed bonuses, slices 039 / 050). */
  static hasCombatUnit(troop_codes: TroopCode[]): boolean {
    return troop_codes.some(code => this.combatRoleFor(code) === CombatRole.COMBAT)
  }

  static getSlowestSpeed({
    troop_codes,
    propulsion_level = 0,
    non_combat_speed_multiplier = 1,
    relic_speed_multiplier = 1,
  }: {
    troop_codes: TroopCode[]
    propulsion_level?: number
    non_combat_speed_multiplier?: number
    /** Relic speed multiplier (slice 050), stacked multiplicatively. */
    relic_speed_multiplier?: number
  }): number {
    const has_combat = this.hasCombatUnit(troop_codes)
    const multiplier = (has_combat ? 1 : non_combat_speed_multiplier) * relic_speed_multiplier
    return multiplier * troop_codes.reduce((acc, code) => {
      const speed = this.getEffectiveSpeed({
        code,
        propulsion_level
      })
      if (speed < acc) {
        return speed
      }

      return acc
    }, Infinity)
  }

  static assignToCell({
    troops,
    cell_id
  }: {
    troops: TroopEntity[]
    cell_id: string
  }): TroopEntity[] {
    return troops.map(troop => troop.assignToCell({ cell_id }))
  }

  static assignToMovement({
    troops,
    movement_id
  }: {
    troops: TroopEntity[]
    movement_id: string
  }): TroopEntity[] {
    return troops.map(troop => troop.assignToMovement({ movement_id }))
  }

  static areTroopsEmpty({ troops }: {
    troops: TroopEntity[]
  }): boolean {
    return !troops.some(troop => troop.count)
  }

  /**
   * Transport capacity per unit. `carrier_capacity_multiplier` (faction logistics bonus, slice 039) applies to
   * `carrier`-role units only, rounded to a whole capacity.
   */
  static getTransportCapacity(code: TroopCode, carrier_capacity_multiplier = 1): number {
    const capacity = troop_characteristics[code].transport_capacity
    if (carrier_capacity_multiplier === 1 || this.roleFor(code) !== TroopRole.CARRIER) {
      return capacity
    }
    return Math.round(capacity * carrier_capacity_multiplier)
  }

  static getSpeed(code: TroopCode): number {
    return troop_characteristics[code].speed
  }

  /** `tactical_propulsion` boosts `combat`-role units only (slice 027). */
  static getEffectiveSpeed({
    code,
    propulsion_level = 0
  }: {
    code: TroopCode
    propulsion_level?: number
  }): number {
    const speed = this.getSpeed(code)
    if (this.combatRoleFor(code) !== CombatRole.COMBAT) {
      return speed
    }
    return speed * TechnologyService.getBonusMultiplier({
      code: TechnologyCode.TACTICAL_PROPULSION,
      level: propulsion_level
    })
  }

  static getOrder(code: TroopCode): number {
    return troop_order[code]
  }

  static getEarningsBySecond({
    code,
    count,
    coefficients,
    technology_multiplier = 1,
    faction_multiplier = 1,
  }: {
    code: TroopCode
    count: number
    coefficients: Resource
    /** Économie technology bonus (slice 027), applied after cell coefficient and game time scale. */
    technology_multiplier?: number
    /** Faction production modifier (slice 036): `rate × faction × (1 + tech)`. */
    faction_multiplier?: number
  }): number {
    if (count <= 0) {
      return 0
    }

    const role = this.roleFor(code)
    if (role !== TroopRole.CULTIVATOR && role !== TroopRole.SALVAGER) {
      return 0
    }

    const base = troop_earnings[code as EarningTroopCode]
    const coefficient = role === TroopRole.CULTIVATOR
      ? coefficients.mushroom
      : coefficients.plastic
    const per_game_second = Math.round(base * count * coefficient * 100) / 100
    return Math.round(per_game_second * gameTimeScale * faction_multiplier * technology_multiplier * 100) / 100
  }
}

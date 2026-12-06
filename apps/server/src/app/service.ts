import { Factory } from '#app/factory'
import { BuildingCode } from '#core/building/constant/code'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { CityService } from '#core/city/service'
import { CombatModifiers } from '#core/combat/type/battle-stack'
import { FactionLogisticsModifier } from '#core/faction/constant/logistics-modifier'
import { FactionService } from '#core/faction/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyService } from '#core/technology/service'
import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import { TroopService } from '#core/troop/service'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { CellEntity } from '#core/world/cell/entity'
import { WorldError } from '#core/world/error'
import { WorldService } from '#core/world/service'
import { Coordinates } from '#core/world/value/coordinates'
import { now } from '#shared/time'
import { RelicModifiers } from '#core/relic/modifiers'
import type { ActiveRelicEffect } from '#core/relic/type'
import type { GuildBonuses } from '#core/guild/type'
import { RELAY_SPEED_PER_LEVEL } from '#core/guild/constant/rules'
import { TerritoryService } from '#core/territory/service'

/** Spawn draws that look for a whole free diamond before any free cell does (slice 065 §2). */
const SPAWN_FREE_DIAMOND_DRAWS = 200

export class AppService {
  /** The city's building level cap, from its Agrandissement level (slice 074); a missing row counts as level 0. */
  static async getCityMaximumBuildingLevels({ city_id }: { city_id: string }): Promise<number> {
    const repository = Factory.getRepository()
    await repository.city.get(city_id)
    const [ extension ] = await repository.building.list({
      city_id,
      codes: [ BuildingCode.CITY_EXTENSION ]
    })
    return CityService.getMaximumBuildingLevels(extension?.level ?? 0)
  }

  /** Levels for `codes`; a missing technology row counts as level 0. */
  static async getTechnologyLevels<C extends TechnologyCode>({
    player_id,
    codes
  }: {
    player_id: string
    codes: C[]
  }): Promise<Record<C, number>> {
    const repository = Factory.getRepository()
    const technologies = await repository.technology.list({
      player_id,
      codes
    })

    return codes.reduce((acc, code) => ({
      ...acc,
      [code]: technologies.find(technology => technology.code === code)?.level ?? 0
    }), {} as Record<C, number>)
  }

  /**
   * Relic speed multiplier of a movement the player sends from `origin` (slice 050): `player` effects, and `city`
   * effects when the origin is the holding city; snapshotted at creation like Propulsion.
   */
  static async getRelicSpeedMultiplier({
    player_id,
    origin,
    troop_codes
  }: {
    player_id: string
    origin: Coordinates
    troop_codes: TroopCode[]
  }): Promise<number> {
    const effects = await this.getRelicEffects({ player_id })
    if (effects.length === 0) {
      return 1
    }
    return RelicModifiers.movementSpeed(effects, {
      origin_city_id: await this.getOwnCityIdAt({
        player_id,
        coordinates: origin
      }),
      has_combat: TroopService.hasCombatUnit(troop_codes)
    })
  }

  /** The player's city on that cell, `null` otherwise (relic `city` scope effects, slice 050). */
  static async getOwnCityIdAt({
    player_id,
    coordinates
  }: {
    player_id: string
    coordinates: Coordinates
  }): Promise<string | null> {
    try {
      const repository = Factory.getRepository()
      const cell = await repository.cell.getCell({ coordinates })
      const city = await repository.city.searchByCell({ cell_id: cell.id })
      return city?.isOwnedBy(player_id) ? city.id : null
    } catch {
      return null
    }
  }

  /** The multipliers of the player's guild (slice 056); neutral without guild. */
  static async getGuildBonuses({ player_id }: { player_id: string }): Promise<GuildBonuses> {
    return Factory.getGuildPort().bonuses({ player_id })
  }

  /**
   * Guild speed of a movement (slice 056), snapshotted at creation like the relic speed: the Convoyeurs boost on
   * movements without combat units, their passive on returning carriers, and the Relais routier at either end.
   */
  static async getGuildSpeedMultiplier({
    player_id,
    origin,
    destination,
    troop_codes,
    is_return = false,
  }: {
    player_id: string
    origin: Coordinates
    destination: Coordinates
    troop_codes: TroopCode[]
    is_return?: boolean
  }): Promise<number> {
    const bonuses = await this.getGuildBonuses({ player_id })
    if (bonuses.guild_code === null) {
      return 1
    }
    let multiplier = 1
    if (!TroopService.hasCombatUnit(troop_codes)) {
      multiplier *= bonuses.non_combat_speed
    }
    if (is_return && troop_codes.some(code => TroopService.roleFor(code) === TroopRole.CARRIER)) {
      multiplier *= bonuses.return_carrier_speed
    }
    const relay = await Factory.getGuildPort().relayLevel({
      player_id,
      origin,
      destination,
    })
    return multiplier * (1 + RELAY_SPEED_PER_LEVEL * relay)
  }

  /** Relic effects applying to the player now (slice 050): passives of awake held copies and live active effects. */
  static async getRelicEffects({ player_id }: { player_id: string }): Promise<ActiveRelicEffect[]> {
    return Factory.getRelicPort().activeEffects({
      player_id,
      at: now()
    })
  }

  /**
   * The player's faction logistics modifier (slice 039): carrier capacity and non-combat movement speed. Relic carrier
   * capacity multipliers stack on the capacity (slice 050).
   */
  static async getLogisticsModifier({ player_id }: { player_id: string }): Promise<FactionLogisticsModifier> {
    const [
      player,
      relic_effects,
      guild_bonuses
    ] = await Promise.all([
      Factory.getRepository().player.get(player_id),
      this.getRelicEffects({ player_id }),
      this.getGuildBonuses({ player_id })
    ])
    const faction = FactionService.getLogisticsModifier(player.faction_code)
    // The Convoyeurs' +20 % stacks with relics (slice 056).
    const relic_capacity = RelicModifiers.carrierCapacity(relic_effects) * guild_bonuses.carrier_capacity
    return relic_capacity === 1
      ? faction
      : {
        ...faction,
        transport_capacity: faction.transport_capacity * relic_capacity
      }
  }

  /** Arsenal attack / life multipliers for `combat`-role stacks (slice 027). */
  static async getCombatModifiers({ player_id }: { player_id: string }): Promise<CombatModifiers> {
    const [
      levels,
      guild_bonuses
    ] = await Promise.all([
      this.getTechnologyLevels({
        player_id,
        codes: [
          TechnologyCode.BALLISTIC_ALLOYS,
          TechnologyCode.ORGANIC_PLATING
        ]
      }),
      this.getGuildBonuses({ player_id })
    ])

    const arsenal = TechnologyService.getCombatModifiers({
      ballistic_alloys_level: levels[TechnologyCode.BALLISTIC_ALLOYS],
      organic_plating_level: levels[TechnologyCode.ORGANIC_PLATING]
    })
    // The Armée boost multiplies troop attack (slice 056).
    return guild_bonuses.troop_attack === 1
      ? arsenal
      : {
        ...arsenal,
        attack: arsenal.attack * guild_bonuses.troop_attack
      }
  }

  /** `fortification` multiplier for the player's defenses (slice 029), snapshotted at battle start. */
  static async getFortificationMultiplier({ player_id }: { player_id: string }): Promise<number> {
    const [
      levels,
      guild_bonuses
    ] = await Promise.all([
      this.getTechnologyLevels({
        player_id,
        codes: [ TechnologyCode.FORTIFICATION ]
      }),
      this.getGuildBonuses({ player_id })
    ])
    // The Gardiens boost multiplies defense structure and damage, like Fortification (slice 056).
    return TechnologyService.getFortificationMultiplier({ fortification_level: levels[TechnologyCode.FORTIFICATION] }) * guild_bonuses.defense_power
  }

  /** `tactical_propulsion` level read when a movement is created (slice 027). */
  static async getTacticalPropulsionLevel({ player_id }: { player_id: string }): Promise<number> {
    const levels = await this.getTechnologyLevels({
      player_id,
      codes: [ TechnologyCode.TACTICAL_PROPULSION ]
    })
    return levels[TechnologyCode.TACTICAL_PROPULSION]
  }

  /** Movements the player owns (`used`) against the command-center cap (`limit`), slice 028. */
  /** Movements in flight plus field posts (slice 064: a reconnaissance holds one slot, as a waiting expedition). */
  static async getMovementCapacity({ player_id }: { player_id: string }): Promise<{ used: number, limit: number, posts: number }> {
    const repository = Factory.getRepository()
    const [
      movements,
      posts,
      command_center_levels
    ] = await Promise.all([
      repository.movement.countByPlayer({ player_id }),
      Factory.getFogPort().countPosts(player_id),
      repository.building.getTotalLevelForPlayer({
        player_id,
        code: BuildingCode.COMMAND_CENTER
      })
    ])

    // The Armée get one more movement (slice 056).
    const { movement_cap_extra } = await this.getGuildBonuses({ player_id })
    return {
      used: movements + posts,
      limit: TroopService.getMovementLimit({ command_center_levels }) + movement_cap_extra,
      posts,
    }
  }

  /**
   * Rejects a new movement once the player is at the cap.
   * `replaced_movement_count` excludes movements deleted by the same command (a rebase replaces its inbound movement).
   */
  static async assertMovementCapacity({
    player_id,
    replaced_movement_count = 0
  }: {
    player_id: string
    replaced_movement_count?: number
  }): Promise<void> {
    const {
      used,
      limit
    } = await this.getMovementCapacity({ player_id })
    TroopService.assertMovementCapacity({
      used: used - replaced_movement_count,
      limit
    })
  }

  static async getOutpostExpansionLevel({ player_id }: { player_id: string }): Promise<number> {
    const repository = Factory.getRepository()
    return repository.technology.getLevel({
      player_id,
      code: TechnologyCode.OUTPOST_EXPANSION
    })
  }

  static manhattanDistance(left: Coordinates, right: Coordinates): number {
    return Math.abs(left.x - right.x) + Math.abs(left.y - right.y)
  }

  static async selectCityFirstCell({
    min_manhattan_distance_from = [],
  }: {
    min_manhattan_distance_from?: {
      coordinates: Coordinates
      distance: number
    }[]
  } = {}): Promise<CellEntity> {
    const repository = Factory.getRepository()
    const territory = Factory.getTerritoryPort()
    // Slice 065: a cell whose whole diamond is free first (up to 200 draws), then any free cell.
    let draws = 0
    for (;;) {
      const random_coordinates = WorldService.getRandomCoordinates()
      const satisfies_distance = min_manhattan_distance_from.every(({ coordinates, distance }) =>
        AppService.manhattanDistance(random_coordinates, coordinates) >= distance
      )
      if (!satisfies_distance) {
        continue
      }
      const cell = await repository.cell.getCell({ coordinates: random_coordinates })
      // Spawns stand on a livable cell (slice 055 §5): no sea, lake, peak, mountain nor drowned city.
      if (!cell.isLivable()) {
        continue
      }
      const city_on_cell = await repository.city.searchByCell({ cell_id: cell.id })
      if (city_on_cell) {
        continue
      }
      draws += 1
      const wanted = draws <= SPAWN_FREE_DIAMOND_DRAWS
        ? TerritoryService.claimCells(cell.coordinates, 'city')
        : [ cell.coordinates ]
      const claims = await territory.claimsAt(wanted)
      if (claims.size === 0) {
        return cell
      }
    }
  }

  static assertResourceStockMatchesCityCell({
    city,
    city_cell,
    stock
  }: {
    city: CityEntity
    city_cell: CellEntity
    stock: ResourceStockEntity
  }): void {
    if (city.cell_id !== city_cell.id || stock.cell_id !== city_cell.id) {
      throw new Error(WorldError.CELL_CITY_MISMATCH)
    }
  }

  static assertCityResourceStockContext({
    city,
    city_cell,
    stock,
    player_id
  }: {
    city: CityEntity
    city_cell: CellEntity
    stock: ResourceStockEntity
    player_id: string
  }): void {
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }
    AppService.assertResourceStockMatchesCityCell({
      city,
      city_cell,
      stock 
    })
  }
}

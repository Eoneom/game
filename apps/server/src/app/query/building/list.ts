import { Factory } from '#adapter/factory'
import { GenericQuery } from '#query/generic'
import { BuildingCode } from '#core/building/constant/code'
import { CityError } from '#core/city/error'
import { BuildingService } from '#core/building/service'
import { PricingService } from '#core/pricing/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { LevelCostValue } from '#core/pricing/value/level'
import { RequirementService } from '#core/requirement/service'
import { RequirementValue } from '#core/requirement/value/requirement'

export interface ListBuildingRequest {
  city_id: string
  player_id: string
}

interface BuildingListEntryBase {
  id: string
  code: BuildingCode
  level: number
  /** Cost of level + 1, same inputs as `BuildingGetQuery` (slice 043). */
  upgrade_cost: LevelCostValue
  requirement: RequirementValue
}

export type BuildingListEntry =
  | (BuildingListEntryBase & {
      upgrade_at: number
      upgrade_started_at: number
    })
  | BuildingListEntryBase

export interface BuildingUpgradeQueueEntry {
  id: string
  building_code: BuildingCode
  duration_seconds: number
  start_at: number
  finish_at: number
}

export interface ListBuildingQueryResponse {
  buildings: BuildingListEntry[]
  upgrade_queue: BuildingUpgradeQueueEntry[]
}

export class BuildingListQuery extends GenericQuery<ListBuildingRequest, ListBuildingQueryResponse> {
  constructor() {
    super({ name: 'building:list' })
  }

  protected async get({
    city_id,
    player_id
  }: ListBuildingRequest): Promise<ListBuildingQueryResponse> {
    const city = await this.repository.city.get(city_id)
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }

    const [
      buildings,
      architecture,
      pending_upgrade,
      upgrade_queue
    ] = await Promise.all([
      this.repository.building.list({ city_id }),
      this.repository.technology.get({
        player_id,
        code: TechnologyCode.ARCHITECTURE
      }),
      Factory.getJobQueue().getPendingBuildingUpgrade({ city_id }),
      this.repository.building_upgrade_queue.listByCity({ city_id }),
    ])

    // Slice 056: the costs shown are the ones charged (Préfabrication, Bâtisseurs boost, engineers in the city).
    const guild = Factory.getGuildPort()
    const [
      guild_bonuses,
      engineer_speed,
    ] = await Promise.all([
      guild.bonuses({ player_id }),
      guild.engineerSpeed({ city_id }),
    ])
    const sorted = BuildingService.sortBuildings({ buildings })
    const response_buildings: BuildingListEntry[] = sorted.map(building => {
      const base_cost = PricingService.getBuildingLevelCost({
        level: building.level + 1,
        code: building.code,
        architecture_level: architecture.level
      })
      const upgrade_cost = {
        ...base_cost,
        resource: PricingService.scaleResource(base_cost.resource, guild_bonuses.building_cost),
        duration: Math.max(1, Math.ceil(base_cost.duration * guild_bonuses.building_duration / engineer_speed)),
      }
      const base: BuildingListEntryBase = {
        id: building.id,
        code: building.code,
        level: building.level,
        upgrade_cost,
        requirement: RequirementService.getBuildingRequirement({ building_code: building.code }),
      }
      if (!pending_upgrade || pending_upgrade.building_id !== building.id) {
        return base
      }
      const upgrade_at = pending_upgrade.execute_at
      return {
        ...base,
        upgrade_at,
        // The stored start: the current duration may differ from the one charged at start.
        upgrade_started_at: pending_upgrade.started_at ?? upgrade_at - upgrade_cost.duration * 1000
      }
    })

    const projected_levels = new Map<BuildingCode, number>()
    for (const building of sorted) {
      const level_after_active = pending_upgrade?.building_id === building.id
        ? building.level + 1
        : building.level
      projected_levels.set(building.code, level_after_active)
    }

    let schedule_cursor = pending_upgrade?.execute_at ?? Date.now()
    const upgrade_queue_response: BuildingUpgradeQueueEntry[] = upgrade_queue.map(item => {
      const target_level = (projected_levels.get(item.building_code) ?? 0) + 1
      projected_levels.set(item.building_code, target_level)
      const { duration } = PricingService.getBuildingLevelCost({
        level: target_level,
        code: item.building_code,
        architecture_level: architecture.level,
      })
      const start_at = schedule_cursor
      const finish_at = schedule_cursor + duration * 1000
      schedule_cursor = finish_at
      return {
        id: item.id,
        building_code: item.building_code,
        duration_seconds: duration,
        start_at,
        finish_at,
      }
    })

    return {
      buildings: response_buildings,
      upgrade_queue: upgrade_queue_response,
    }
  }
}

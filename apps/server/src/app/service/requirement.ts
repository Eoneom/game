import { Factory } from '#adapter/factory'
import type { BuildingCode } from '#core/building/constant/code'
import type { DefenseCode } from '#core/defense/constant/code'
import {
  type Levels,
  RequirementService,
} from '#core/requirement/service'
import type { RequirementValue } from '#core/requirement/value/requirement'
import type { TechnologyCode } from '#core/technology/constant/code'
import type { TroopCode } from '#core/troop/constant/code'

/**
 * The city's building levels and the player's technology levels a requirement names (moved out of `AppService` by
 * slice 072 §4.2): what `RequirementService.assertRequirementsMet` checks before an upgrade, a research, a recruitment
 * or a defense build.
 */
export class RequirementLevelsService {
  static async getBuildingRequirementLevels({
    city_id,
    player_id,
    building_code,
  }: {
    city_id: string
    player_id: string
    building_code: BuildingCode
  }): Promise<Levels> {
    return this.getRequirementLevels({
      city_id,
      player_id,
      requirement: RequirementService.getBuildingRequirement({ building_code }),
    })
  }

  static async getTechnologyRequirementLevels({
    city_id,
    player_id,
    technology_code,
    technology_level,
  }: {
    city_id: string
    player_id: string
    technology_code: TechnologyCode
    technology_level: number
  }): Promise<Levels> {
    return this.getRequirementLevels({
      city_id,
      player_id,
      requirement: RequirementService.getTechnologyRequirement({
        technology_code,
        technology_level,
      }),
    })
  }

  static async getTroopRequirementLevels({
    city_id,
    player_id,
    troop_code,
  }: {
    city_id: string
    player_id: string
    troop_code: TroopCode
  }): Promise<Levels> {
    return this.getRequirementLevels({
      city_id,
      player_id,
      requirement: RequirementService.getTroopRequirement({ troop_code }),
    })
  }

  static async getDefenseRequirementLevels({
    city_id,
    player_id,
    defense_code,
  }: {
    city_id: string
    player_id: string
    defense_code: DefenseCode
  }): Promise<Levels> {
    return this.getRequirementLevels({
      city_id,
      player_id,
      requirement: RequirementService.getDefenseRequirement({ defense_code }),
    })
  }

  private static async getRequirementLevels({
    city_id,
    player_id,
    requirement,
  }: {
    city_id: string
    player_id: string
    requirement: RequirementValue
  }): Promise<Levels> {
    const repository = Factory.getRepository()
    const [
      buildings,
      technologies,
    ] = await Promise.all([
      repository.building.list({
        city_id,
        codes: requirement.buildings.map(req => req.code),
      }),
      repository.technology.list({
        player_id,
        codes: requirement.technologies.map(req => req.code),
      }),
    ])

    const building_levels: Record<BuildingCode, number> = buildings.reduce((acc, building) => {
      return {
        ...acc,
        [building.code]: building.level,
      }
    }, {} as Record<BuildingCode, number>)

    const technology_levels: Record<TechnologyCode, number> = technologies.reduce((acc, technology) => {
      return {
        ...acc,
        [technology.code]: technology.level,
      }
    }, {} as Record<TechnologyCode, number>)

    return {
      building: building_levels,
      technology: technology_levels,
    }
  }
}

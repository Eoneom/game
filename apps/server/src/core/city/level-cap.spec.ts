import { BuildingCode } from '#core/building/constant/code'
import { isOutsideLevelCap, outsideLevelCapCodes } from '#core/building/constant/level-cap'
import { BUILDING_MAX_LEVEL, isBelowMaxLevel } from '#core/building/constant/max-level'
import { building_order } from '#core/building/constant/order'
import { getBuildingInitialLevel } from '#core/building/constant/initial-level'
import { isConsumingBuildingCode } from '#core/building/helper'
import { CITY_EXTENSION_MAX_LEVEL, MAIN_CITY_CELL_BUILDING_COUNT } from '#core/city/constant'
import { cityMaximumBuildingLevels } from '#core/city/level-cap'
import { CityService } from '#core/city/service'
import { PricingService } from '#core/pricing/service'
import { RankingService } from '#core/ranking/service'
import { RequirementService } from '#core/requirement/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { scaleGameDurationSeconds } from '#shared/game-time-scale'

/** Slice 074: the Agrandissement and the building level cap. */
describe('Agrandissement (slice 074)', () => {
  it('sets the cap at 150 plus 50 per Agrandissement level, 450 at level 6', () => {
    expect(MAIN_CITY_CELL_BUILDING_COUNT).toBe(150)
    expect([ 0, 1, 2, 3, 4, 5, 6 ].map(level => CityService.getMaximumBuildingLevels(level)))
      .toEqual([ 150, 200, 250, 300, 350, 400, 450 ])
    expect(cityMaximumBuildingLevels(-1)).toBe(150)
  })

  it('prices levels 1 to 6 per the spec table: ×3 per level, 12 h ×2, no plasma nor water', () => {
    const table = [ 5_000_000, 15_000_000, 45_000_000, 135_000_000, 405_000_000, 1_215_000_000 ]
    table.forEach((amount, index) => {
      const level = index + 1
      const cost = PricingService.getBuildingLevelCost({
        code: BuildingCode.CITY_EXTENSION,
        level,
        architecture_level: 0,
      })
      expect(cost.resource).toEqual({
        plastic: amount,
        mushroom: amount,
        plasma: 0,
        water: 0,
      })
      expect(cost.duration).toBe(scaleGameDurationSeconds(43_200 * 2 ** index))
    })
    // Every level fits the stock column (Postgres `integer`).
    expect(table[5]).toBeLessThan(2_147_483_647)
  })

  it('stops at level 6', () => {
    expect(CITY_EXTENSION_MAX_LEVEL).toBe(6)
    expect(BUILDING_MAX_LEVEL[BuildingCode.CITY_EXTENSION]).toBe(6)
    expect(isBelowMaxLevel(BuildingCode.CITY_EXTENSION, 5)).toBe(true)
    expect(isBelowMaxLevel(BuildingCode.CITY_EXTENSION, 6)).toBe(false)
  })

  it('requires Architecture level 8', () => {
    expect(RequirementService.getBuildingRequirement({ building_code: BuildingCode.CITY_EXTENSION })).toEqual({
      buildings: [],
      technologies: [
        {
          code: TechnologyCode.ARCHITECTURE,
          level: 8,
        },
      ],
    })
  })

  it('is worth 10,000,000 at level 1 in the building value', () => {
    expect(RankingService.buildingValue({
      code: BuildingCode.CITY_EXTENSION,
      level: 1,
    })).toBe(10_000_000)
  })

  it('sits outside the level cap with the Enceinte, starts at level 0, consumes no energy and comes first', () => {
    expect(isOutsideLevelCap(BuildingCode.CITY_EXTENSION)).toBe(true)
    expect(isOutsideLevelCap(BuildingCode.CITY_WALL)).toBe(true)
    expect(isOutsideLevelCap(BuildingCode.RECYCLING_PLANT)).toBe(false)
    expect(outsideLevelCapCodes()).toEqual([ BuildingCode.CITY_WALL, BuildingCode.CITY_EXTENSION ])
    expect(getBuildingInitialLevel(BuildingCode.CITY_EXTENSION)).toBe(0)
    expect(isConsumingBuildingCode(BuildingCode.CITY_EXTENSION)).toBe(false)
    const others = Object.values(BuildingCode).filter(code => code !== BuildingCode.CITY_EXTENSION)
    expect(others.every(code => building_order[code] > building_order[BuildingCode.CITY_EXTENSION])).toBe(true)
  })
})

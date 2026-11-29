import assert from 'assert'
import { BuildingCode } from '#core/building/constant/code'
import { BOOTSTRAP_LEVEL_ONE_BUILDING_CODES } from '#core/building/constant/initial-level'
import { BuildingService } from '#core/building/service'
import { WorldGenerator } from '#core/world/generation/generator'
import {
  isConsumingBuildingCode,
  isProductionBuildingCode
} from '#core/building/helper'
import { gameTimeScale } from '#shared/game-time-scale'

describe('BuildingService.getEnergy', () => {
  it('returns 0 at level 0', () => {
    assert.strictEqual(BuildingService.getEnergy({ level: 0 }), 0)
  })

  it('returns base value at level 1', () => {
    assert.strictEqual(BuildingService.getEnergy({ level: 1 }), 80)
  })

  it('returns exponential value at level 2', () => {
    assert.strictEqual(BuildingService.getEnergy({ level: 2 }), 120)
  })

  it('returns coefficient-scaled energy at level 1', () => {
    assert.strictEqual(BuildingService.getEnergy({
      level: 1,
      coefficient: 1.5
    }), 120)
  })

  it('returns 0 at level 0 regardless of coefficient', () => {
    assert.strictEqual(BuildingService.getEnergy({
      level: 0,
      coefficient: 1.5
    }), 0)
  })

  it('applies efficiency level bonus at level 1', () => {
    assert.strictEqual(BuildingService.getEnergy({
      level: 1,
      coefficient: 1,
      efficiency_level: 1
    }), 92)
  })

  it('applies efficiency level bonus at level 2', () => {
    assert.strictEqual(BuildingService.getEnergy({
      level: 2,
      coefficient: 1,
      efficiency_level: 2
    }), 159)
  })
})

describe('BuildingService.init', () => {
  it('starts core production and solar at level 1', () => {
    const buildings = BuildingService.init({ city_id: 'city-1' })
    for (const code of BOOTSTRAP_LEVEL_ONE_BUILDING_CODES) {
      const building = buildings.find(candidate => candidate.code === code)
      assert.ok(building)
      assert.strictEqual(building.level, 1)
    }
  })

  it('starts other buildings at level 0', () => {
    const buildings = BuildingService.init({ city_id: 'city-1' })
    const other = buildings.filter(
      building => !BOOTSTRAP_LEVEL_ONE_BUILDING_CODES.has(building.code)
    )
    assert.ok(other.length > 0)
    other.forEach(building => assert.strictEqual(building.level, 0))
  })
})

describe('starter city energy balance', () => {
  const MIN_SOLAR_COEFFICIENT = 0.5

  it('covers both production buildings at level 1 on the dimmest cells', () => {
    const supply = BuildingService.getEnergy({
      level: 1,
      coefficient: MIN_SOLAR_COEFFICIENT
    })
    const recycling = BuildingService.getEnergyConsumption({
      code: BuildingCode.RECYCLING_PLANT,
      level: 1
    })
    const mushroom = BuildingService.getEnergyConsumption({
      code: BuildingCode.MUSHROOM_FARM,
      level: 1
    })
    const production_consumption = recycling + mushroom

    assert.ok(supply >= production_consumption)
    assert.strictEqual(BuildingService.getProductionEnergyRatio({
      supply,
      non_production_consumption: 0,
      production_consumption
    }), 1)
  })

  it('matches world solar coefficient floor', () => {
    const world = WorldGenerator.generate({
      seed: 3,
      size: 64,
    })
    const min_solar = Math.min(...world.solar)
    assert.ok(min_solar >= MIN_SOLAR_COEFFICIENT)
  })
})

describe('BuildingService.getEnergyConsumption', () => {
  it('returns 0 at level 0', () => {
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.RECYCLING_PLANT,
      level: 0
    }), 0)
  })

  it('returns base value at level 1 for recycling plant', () => {
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.RECYCLING_PLANT,
      level: 1
    }), 20)
  })

  it('returns exponential value at level 2 for mushroom farm', () => {
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.MUSHROOM_FARM,
      level: 2
    }), 24)
  })

  it('returns higher consumption for research lab', () => {
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.RESEARCH_LAB,
      level: 1
    }), 60)
  })

  it('returns highest consumption for cloning factory', () => {
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.CLONING_FACTORY,
      level: 1
    }), 100)
  })

  it('returns high consumption for central inductor', () => {
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: 1
    }), 180)
  })
})

describe('BuildingService.getEarningsBySecond', () => {
  it('returns low plasma earnings for central inductor at level 1', () => {
    assert.strictEqual(BuildingService.getEarningsBySecond({
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: 1,
      coefficients: { plastic: 1, mushroom: 1, plasma: 1 }
    }), 0.1)
  })

  it('ignores cell coefficients for central inductor', () => {
    assert.strictEqual(BuildingService.getEarningsBySecond({
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: 1,
      coefficients: { plastic: 9, mushroom: 9, plasma: 9 }
    }), 0.1)
  })

  it('applies plasma_containment multiplier to central inductor before rounding', () => {
    assert.strictEqual(BuildingService.getEarningsBySecond({
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: 1,
      coefficients: {
        plastic: 1,
        mushroom: 1,
        plasma: 1
      },
      technology_multiplier: 1.5
    }), 0.15)
  })

  it('applies the technology multiplier after the cell coefficient', () => {
    const coefficients = {
      plastic: 1.2,
      mushroom: 1,
      plasma: 1
    }
    const neutral = BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: 4,
      coefficients
    })
    assert.strictEqual(BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: 4,
      coefficients,
      technology_multiplier: 1.1
    }), Math.round(neutral * 1.1 * 100) / 100)
  })
})

describe('BuildingService water purifier (slice 035)', () => {
  const coefficients = {
    plastic: 1,
    mushroom: 1,
    plasma: 1,
    water: 1
  }

  it('produces nothing at level 0', () => {
    assert.strictEqual(BuildingService.getEarningsBySecond({
      code: BuildingCode.WATER_PURIFIER,
      level: 0,
      coefficients
    }), 0)
  })

  it('produces 0.05 water/s at level 1 and ×1.15 per level, game time scaled', () => {
    assert.strictEqual(BuildingService.getEarningsBySecond({
      code: BuildingCode.WATER_PURIFIER,
      level: 1,
      coefficients
    }), Math.round(0.05 * gameTimeScale * 100) / 100)
    const per_game_second = Math.round(0.05 * Math.pow(1.15, 4) * 100) / 100
    assert.strictEqual(BuildingService.getEarningsBySecond({
      code: BuildingCode.WATER_PURIFIER,
      level: 5,
      coefficients
    }), Math.round(per_game_second * gameTimeScale * 100) / 100)
  })

  it('reads the cell water coefficient only (slice 055, terraformed since slice 060)', () => {
    const per_game_second = Math.round(0.05 * Math.pow(1.15, 2) * 2 * 100) / 100
    assert.strictEqual(BuildingService.getEarningsBySecond({
      code: BuildingCode.WATER_PURIFIER,
      level: 3,
      coefficients: {
        plastic: 9,
        mushroom: 9,
        plasma: 9,
        water: 2
      }
    }), Math.round(per_game_second * gameTimeScale * 100) / 100)
  })

  it('consumes 40 energy at level 1, ×1.25 per level', () => {
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.WATER_PURIFIER,
      level: 1
    }), 40)
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.WATER_PURIFIER,
      level: 3
    }), Math.round(40 * Math.pow(1.25, 2)))
  })

  it('is a production building and the trading post consumes no energy', () => {
    assert.strictEqual(isProductionBuildingCode(BuildingCode.WATER_PURIFIER), true)
    assert.strictEqual(isConsumingBuildingCode(BuildingCode.WATER_PURIFIER), true)
    assert.strictEqual(isProductionBuildingCode(BuildingCode.TRADING_POST), false)
    assert.strictEqual(isConsumingBuildingCode(BuildingCode.TRADING_POST), false)
  })

  it('creates both buildings at level 0 in a new city', () => {
    const buildings = BuildingService.init({ city_id: 'city-id' })
    for (const code of [
      BuildingCode.WATER_PURIFIER,
      BuildingCode.TRADING_POST
    ]) {
      assert.strictEqual(buildings.find(building => building.code === code)?.level, 0)
    }
  })
})

describe('BuildingService.getProductionEnergyRatio', () => {
  it('returns 1 when production consumption is 0', () => {
    assert.strictEqual(BuildingService.getProductionEnergyRatio({
      supply: 10,
      non_production_consumption: 6,
      production_consumption: 0
    }), 1)
  })

  it('returns 1 when supply covers all consumption', () => {
    assert.strictEqual(BuildingService.getProductionEnergyRatio({
      supply: 10,
      non_production_consumption: 6,
      production_consumption: 4
    }), 1)
  })

  it('returns proportional ratio when partially starved', () => {
    assert.strictEqual(BuildingService.getProductionEnergyRatio({
      supply: 10,
      non_production_consumption: 6,
      production_consumption: 8
    }), 0.5)
  })

  it('returns 0 when non-production consumption exceeds supply', () => {
    assert.strictEqual(BuildingService.getProductionEnergyRatio({
      supply: 10,
      non_production_consumption: 16,
      production_consumption: 4
    }), 0)
  })
})

describe('BuildingService.wouldUpgradeExceedEnergySupply', () => {
  it('returns false when projected total stays within supply', () => {
    assert.strictEqual(BuildingService.wouldUpgradeExceedEnergySupply({
      supply: 10,
      total_consumption: 8,
      current_building_consumption: 2,
      next_building_consumption: 3
    }), false)
  })

  it('returns true when projected total exceeds supply', () => {
    assert.strictEqual(BuildingService.wouldUpgradeExceedEnergySupply({
      supply: 10,
      total_consumption: 9,
      current_building_consumption: 2,
      next_building_consumption: 4
    }), true)
  })
})

describe('BuildingService.getShelteredResources', () => {
  it('shelters nothing at level 0', () => {
    assert.deepStrictEqual(BuildingService.getShelteredResources({ level: 0 }), {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0
    })
  })

  it('shelters the base amounts at level 1', () => {
    assert.deepStrictEqual(BuildingService.getShelteredResources({ level: 1 }), {
      plastic: 2000,
      mushroom: 1500,
      plasma: 200,
      water: 100
    })
  })

  it('grows by 1.6 per level and rounds up without float noise', () => {
    assert.deepStrictEqual(BuildingService.getShelteredResources({ level: 3 }), {
      plastic: 5120,
      mushroom: 3840,
      plasma: 512,
      water: 256
    })
    assert.deepStrictEqual(BuildingService.getShelteredResources({ level: 4 }), {
      plastic: 8192,
      mushroom: 6144,
      plasma: 820,
      water: 410
    })
  })
})

describe('BuildingService.getRecruitQueueLimit', () => {
  it('has no waiting slot without a command center', () => {
    assert.strictEqual(BuildingService.getRecruitQueueLimit({ command_center_level: 0 }), 0)
  })

  it('has three waiting slots from level 1, whatever the level', () => {
    assert.strictEqual(BuildingService.getRecruitQueueLimit({ command_center_level: 1 }), 3)
    assert.strictEqual(BuildingService.getRecruitQueueLimit({ command_center_level: 7 }), 3)
  })
})

describe('BuildingService.getEnergyConsumption for the command center', () => {
  it('consumes 30 at level 1 and grows by 1.2', () => {
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.COMMAND_CENTER,
      level: 0
    }), 0)
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.COMMAND_CENTER,
      level: 1
    }), 30)
    assert.strictEqual(BuildingService.getEnergyConsumption({
      code: BuildingCode.COMMAND_CENTER,
      level: 2
    }), 36)
  })
})

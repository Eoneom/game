import assert from 'assert'
import { BuildingCode } from '#core/building/constant/code'
import { RequirementService } from '#core/requirement/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { playableFactionCodes } from '#core/faction/constant/playable'
import { TroopCode } from '#core/troop/constant/code'
import {
  TroopRole,
  troop_role
} from '#core/troop/constant/role'
import { TroopService } from '#core/troop/service'

describe('RequirementService water buildings (slice 035)', () => {
  it('requires architecture 3 for the water purifier', () => {
    assert.deepStrictEqual(RequirementService.getBuildingRequirement({ building_code: BuildingCode.WATER_PURIFIER }), {
      buildings: [],
      technologies: [
        {
          code: TechnologyCode.ARCHITECTURE,
          level: 3
        }
      ]
    })
  })

  it('requires architecture 2 for the trading post', () => {
    assert.deepStrictEqual(RequirementService.getBuildingRequirement({ building_code: BuildingCode.TRADING_POST }), {
      buildings: [],
      technologies: [
        {
          code: TechnologyCode.ARCHITECTURE,
          level: 2
        }
      ]
    })
  })
})

describe('RequirementService early outpost loop', () => {
  const cloningFactoryLevel = (code: TroopCode): number | undefined => RequirementService.getTroopRequirement({ troop_code: code })
    .buildings.find(requirement => requirement.code === BuildingCode.CLONING_FACTORY)?.level

  it('unlocks scouts at cloning factory 1, gatherers at 2, carriers at 3 and founders at 9 for every playable faction', () => {
    const expected: Partial<Record<TroopRole, number>> = {
      [TroopRole.SCOUT]: 1,
      [TroopRole.CULTIVATOR]: 2,
      [TroopRole.SALVAGER]: 2,
      [TroopRole.CARRIER]: 3,
      [TroopRole.FOUNDER]: 9,
    }
    for (const faction of playableFactionCodes()) {
      for (const code of TroopService.codesForFaction(faction)) {
        const level = expected[troop_role[code]]
        if (level !== undefined) {
          assert.strictEqual(cloningFactoryLevel(code), level, code)
        }
      }
    }
  })

  it('gives the system factions the same gatherer (2) and carrier (3) levels', () => {
    for (const code of [
      TroopCode.HARVESTER,
      TroopCode.RECLAIMER,
      TroopCode.SPORE_ACOLYTE,
      TroopCode.SCRAP_LECTOR,
    ]) {
      assert.strictEqual(cloningFactoryLevel(code), 2, code)
    }
    assert.strictEqual(cloningFactoryLevel(TroopCode.HAULER), 3)
    assert.strictEqual(cloningFactoryLevel(TroopCode.BONE_CART), 3)
  })

  it('requires research lab 3 and cloning factory 2 for outpost logistics, whatever its level', () => {
    assert.deepStrictEqual(RequirementService.getTechnologyRequirement({
      technology_code: TechnologyCode.OUTPOST_LOGISTICS,
      technology_level: 0,
    }).buildings, [
      {
        code: BuildingCode.RESEARCH_LAB,
        level: 3
      },
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      }
    ])
    assert.deepStrictEqual(RequirementService.getTechnologyRequirement({
      technology_code: TechnologyCode.OUTPOST_LOGISTICS,
      technology_level: 2,
    }).buildings.find(requirement => requirement.code === BuildingCode.CLONING_FACTORY)?.level, 2)
  })
})

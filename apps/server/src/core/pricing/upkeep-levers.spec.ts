import assert from 'node:assert/strict'
import { BuildingCode } from '#core/building/constant/code'
import { PricingService } from '#core/pricing/service'
import { BuildingRequirement } from '#core/requirement/constant/building'
import { TechnologyRequirement } from '#core/requirement/constant/technology'
import { TechnologyCode } from '#core/technology/constant/code'
import { scaleGameDurationSeconds } from '#shared/game-time-scale'

/** Slice 077 §3–4: the Réfectoire, Rationnement and Vivres de campagne cost and requirements. */
describe('upkeep levers pricing', () => {
  const building = (level: number) => PricingService.getBuildingLevelCost({
    code: BuildingCode.REFECTORY,
    level,
    architecture_level: 0,
  })
  const technology = (code: TechnologyCode, level: number) => PricingService.getTechnologyLevelCost({
    code,
    level,
    research_lab_level: 0,
  })

  it('prices the Réfectoire ×1.6 a level', () => {
    assert.deepEqual(building(1).resource, {
      plastic: 1_500,
      mushroom: 2_500,
      plasma: 0,
      water: 0,
    })
    assert.equal(building(1).duration, scaleGameDurationSeconds(60))
    assert.equal(building(5).resource.mushroom, Math.ceil(2_500 * 1.6 ** 4))
    assert.equal(building(10).resource.plastic, Math.ceil(1_500 * 1.6 ** 9))
    assert.equal(building(20).resource.plastic, Math.ceil(1_500 * 1.6 ** 19))
  })

  it('prices Rationnement ×1.6 and Vivres de campagne ×1.7 a level', () => {
    assert.deepEqual(technology(TechnologyCode.RATIONING, 1).resource, {
      plastic: 4_000,
      mushroom: 6_000,
      plasma: 0,
      water: 0,
    })
    assert.equal(technology(TechnologyCode.RATIONING, 10).resource.mushroom, Math.ceil(6_000 * 1.6 ** 9))
    assert.deepEqual(technology(TechnologyCode.FIELD_RATIONS, 1).resource, {
      plastic: 6_000,
      mushroom: 6_000,
      plasma: 0,
      water: 0,
    })
    assert.equal(technology(TechnologyCode.FIELD_RATIONS, 5).duration, scaleGameDurationSeconds(Math.ceil(150 * 2 ** 4)))
  })

  it('requires the command center and the farms, then the research lab', () => {
    assert.deepEqual(BuildingRequirement[BuildingCode.REFECTORY].buildings, [
      {
        code: BuildingCode.COMMAND_CENTER,
        level: 1,
      },
      {
        code: BuildingCode.MUSHROOM_FARM,
        level: 5,
      },
    ])
    assert.deepEqual(TechnologyRequirement[TechnologyCode.FIELD_RATIONS].technologies, [ {
      code: TechnologyCode.RATIONING,
      level: 2,
    } ])
  })
})

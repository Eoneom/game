import { describe, expect, it } from 'vitest'
import { BuildingCode } from '@eoneom/api-client'

import { building_family, BuildingFamily, groupByBuildingFamily } from '#building/family'
import { isBuildingListed, isLevelCappedBuilding } from '#building/layer'
import { BuildingFamilyLabels } from '#building/translations'

describe('building_family (043)', () => {
  it('gives every listed building a family and leaves the Enceinte to the Défense tab', () => {
    const listed = Object.values(BuildingCode).filter(code => isBuildingListed({ code }))
    expect(Object.keys(building_family).sort()).toEqual([ ...listed ].sort())
    expect(BuildingCode.CITY_WALL in building_family).toBe(false)
  })

  it('files buildings as decided', () => {
    expect(building_family[BuildingCode.SOLAR_PANEL]).toBe(BuildingFamily.PRODUCTION)
    expect(building_family[BuildingCode.WATER_PURIFIER]).toBe(BuildingFamily.PRODUCTION)
    expect(building_family[BuildingCode.UNDERGROUND_SHELTER]).toBe(BuildingFamily.STORAGE)
    expect(building_family[BuildingCode.COMMAND_CENTER]).toBe(BuildingFamily.MILITARY)
    expect(building_family[BuildingCode.RESEARCH_LAB]).toBe(BuildingFamily.SPECIAL)
    expect(building_family[BuildingCode.TRADING_POST]).toBe(BuildingFamily.SPECIAL)
    expect(building_family[BuildingCode.ARMY_BARRACKS]).toBe(BuildingFamily.SPECIAL)
  })

  it('lists a guild building only to members of its guild (slice 056)', () => {
    const guild = (dormant: boolean) => ({ dormant })
    expect(isBuildingListed({ code: BuildingCode.ARMY_BARRACKS, guild: guild(false) })).toBe(true)
    expect(isBuildingListed({ code: BuildingCode.ARMY_BARRACKS, guild: guild(true) })).toBe(false)
    const groups = groupByBuildingFamily([
      { code: BuildingCode.RESEARCH_LAB },
      { code: BuildingCode.ARMY_BARRACKS, guild: guild(false) },
      { code: BuildingCode.SHADOWS_DEN, guild: guild(true) },
    ].filter(isBuildingListed))
    expect(groups).toEqual([
      { family: BuildingFamily.SPECIAL, items: [ { code: BuildingCode.RESEARCH_LAB }, { code: BuildingCode.ARMY_BARRACKS, guild: guild(false) } ] },
    ])
  })

  it('lists the Reliquaire only once discovered or built (slice 050 « Discovery »)', () => {
    expect(isBuildingListed({ code: BuildingCode.RELIQUARY, undiscovered: true })).toBe(false)
    expect(isBuildingListed({ code: BuildingCode.RELIQUARY })).toBe(true)
  })

  it('has French labels for every family', () => {
    expect(BuildingFamilyLabels).toEqual({
      [BuildingFamily.CITY]: 'Ville',
      [BuildingFamily.PRODUCTION]: 'Production',
      [BuildingFamily.STORAGE]: 'Stockage',
      [BuildingFamily.MILITARY]: 'Militaire',
      [BuildingFamily.SPECIAL]: 'Spécial',
    })
  })
})

describe('groupByBuildingFamily', () => {
  it('shows the « Ville » family first, with the Agrandissement alone, never capped (slice 074)', () => {
    expect(building_family[BuildingCode.CITY_EXTENSION]).toBe(BuildingFamily.CITY)
    expect(Object.entries(building_family).filter(([ , family ]) => family === BuildingFamily.CITY).map(([ code ]) => code))
      .toEqual([ BuildingCode.CITY_EXTENSION ])
    expect(isBuildingListed({ code: BuildingCode.CITY_EXTENSION })).toBe(true)
    expect(isLevelCappedBuilding(BuildingCode.CITY_EXTENSION)).toBe(false)
    expect(isLevelCappedBuilding(BuildingCode.RECYCLING_PLANT)).toBe(true)
    const groups = groupByBuildingFamily([
      { code: BuildingCode.RECYCLING_PLANT },
      { code: BuildingCode.RESEARCH_LAB },
      { code: BuildingCode.CITY_EXTENSION },
    ])
    expect(groups.map(group => group.family)).toEqual([ BuildingFamily.CITY, BuildingFamily.PRODUCTION, BuildingFamily.SPECIAL ])
  })

  it('groups in family order, keeps the server order and drops empty families and the Enceinte', () => {
    const groups = groupByBuildingFamily([
      { code: BuildingCode.RESEARCH_LAB },
      { code: BuildingCode.MUSHROOM_FARM },
      { code: BuildingCode.CITY_WALL },
      { code: BuildingCode.RECYCLING_PLANT },
      { code: BuildingCode.TRADING_POST },
    ])

    expect(groups.map(group => group.family)).toEqual([ BuildingFamily.PRODUCTION, BuildingFamily.SPECIAL ])
    expect(groups[0].items.map(item => item.code)).toEqual([ BuildingCode.MUSHROOM_FARM, BuildingCode.RECYCLING_PLANT ])
    expect(groups[1].items.map(item => item.code)).toEqual([ BuildingCode.RESEARCH_LAB, BuildingCode.TRADING_POST ])
  })
})

import { describe, expect, it } from 'vitest'
import { BuildingCode, DefenseCode, FactionCode, TechnologyCode, TroopCode } from '@eoneom/api-client'

import { guildExclusiveArtSrc, setGuildArtFaction } from '#guild/art'
import { buildingImageSrc } from '#building/image'
import { defenseImageSrc } from '#defense/image'
import { technologyImageSrc } from '#technology/image'
import { troopImageSrc } from '#troop/image'

describe('guild exclusive art (slice 056)', () => {
  it('follows the viewer faction for every kind of exclusive and leaves other codes alone', () => {
    setGuildArtFaction(FactionCode.THE_BASTION_ORDER)
    expect(troopImageSrc(TroopCode.ARMY_ELITE)).toBe('/guilds/the_bastion_order/army.elite.webp')
    expect(buildingImageSrc(BuildingCode.SCHOLARS_LIBRARY)).toBe('/guilds/the_bastion_order/scholars.library.webp')
    expect(technologyImageSrc(TechnologyCode.DIGGERS_STRATIGRAPHY)).toBe('/guilds/the_bastion_order/diggers.stratigraphy.webp')
    expect(defenseImageSrc(DefenseCode.WARDENS_BULWARK)).toBe('/guilds/the_bastion_order/wardens.bulwark.webp')
    expect(troopImageSrc(TroopCode.GRENADIER)).toBe('/troops/grenadier.webp')

    setGuildArtFaction(FactionCode.THE_SYMBIOSIS)
    expect(troopImageSrc(TroopCode.ARMY_ELITE)).toBe('/guilds/the_symbiosis/army.elite.webp')
  })

  it('shows the Confédération dressing for a non-playable viewer faction', () => {
    setGuildArtFaction(FactionCode.THE_TECHNOLOGICAL_SINGULARITY)
    expect(troopImageSrc(TroopCode.ARMY_ELITE)).toBe('/guilds/the_confederation/army.elite.webp')
  })

  it('ignores codes that are not guild exclusives', () => {
    expect(guildExclusiveArtSrc(TroopCode.LEGIONNAIRE)).toBeUndefined()
    expect(guildExclusiveArtSrc('unknown.code')).toBeUndefined()
  })
})

import { BuildingCode } from '#core/building/constant/code'
import { RELIQUARY_MAX_LEVEL } from '#core/relic/constant/rules'
import { GUILD_MAX_LEVEL } from '#core/guild/constant/exclusive'
import { TERRAFORMING_STATION_MAX_LEVEL } from '#core/terraform/constant'
import { CITY_EXTENSION_MAX_LEVEL } from '#core/city/constant'
import { RADIATION_DOME_MAX_LEVEL } from '#core/building/constant/radiation-dome'

/** Buildings with a maximum level (slices 050 / 056 / 060 / 074 / 076); every other building has none. */
export const BUILDING_MAX_LEVEL: Partial<Record<BuildingCode, number>> = {
  [BuildingCode.CITY_EXTENSION]: CITY_EXTENSION_MAX_LEVEL,
  [BuildingCode.RELIQUARY]: RELIQUARY_MAX_LEVEL,
  [BuildingCode.TERRAFORMING_STATION]: TERRAFORMING_STATION_MAX_LEVEL,
  [BuildingCode.RADIATION_DOME]: RADIATION_DOME_MAX_LEVEL,
  ...Object.fromEntries(Object.values(BuildingCode)
    .filter(code => GUILD_MAX_LEVEL[code] !== undefined)
    .map(code => [
      code,
      GUILD_MAX_LEVEL[code],
    ])),
}

/** The level after `level` stays within the building's maximum. */
export const isBelowMaxLevel = (code: BuildingCode, level: number): boolean => {
  const max = BUILDING_MAX_LEVEL[code]
  return max === undefined || level < max
}

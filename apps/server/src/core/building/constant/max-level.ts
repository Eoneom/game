import { BuildingCode } from '#core/building/constant/code'
import { RELIQUARY_MAX_LEVEL } from '#core/relic/constant/rules'

/** Buildings with a maximum level (slice 050); every other building has none. */
export const BUILDING_MAX_LEVEL: Partial<Record<BuildingCode, number>> = { [BuildingCode.RELIQUARY]: RELIQUARY_MAX_LEVEL }

/** The level after `level` stays within the building's maximum. */
export const isBelowMaxLevel = (code: BuildingCode, level: number): boolean => {
  const max = BUILDING_MAX_LEVEL[code]
  return max === undefined || level < max
}

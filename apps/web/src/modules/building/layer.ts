import { BuildingCode } from '@eoneom/api-client'

/** The Enceinte has its own layer (Défense tab) and is outside the city's building level cap (slice 029). */
export const isLevelCappedBuilding = (code: BuildingCode): boolean => code !== BuildingCode.CITY_WALL

/**
 * Buildings shown in the building list: the Enceinte is shown in the Défense tab instead, and a guild building
 * (slice 056) only to members of its guild (it is `dormant` for everyone else, including players without a guild).
 */
export const isBuildingListed = ({ code, guild }: { code: BuildingCode, guild?: { dormant: boolean } }): boolean =>
  code !== BuildingCode.CITY_WALL && !guild?.dormant

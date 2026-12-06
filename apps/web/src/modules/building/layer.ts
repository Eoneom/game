import { BuildingCode, isOutsideLevelCap } from '@eoneom/api-client'

/** The Enceinte (slice 029) and the Agrandissement (slice 074) are outside the city's building level cap. */
export const isLevelCappedBuilding = (code: BuildingCode): boolean => !isOutsideLevelCap(code)

/**
 * Buildings shown in the building list: the Enceinte is shown in the Défense tab instead, a guild building
 * (slice 056) only to members of its guild (it is `dormant` for everyone else, including players without a guild),
 * and the Reliquaire only once the player has a relic clue or has built it (`undiscovered` otherwise, slice 050).
 */
export const isBuildingListed = ({ code, guild, undiscovered }: { code: BuildingCode, guild?: { dormant: boolean }, undiscovered?: boolean }): boolean =>
  code !== BuildingCode.CITY_WALL && !guild?.dormant && !undiscovered

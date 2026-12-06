import { BuildingCode } from './code'

/**
 * Constructions outside the city's building level cap: the Enceinte (slice 029) and the Agrandissement (slice 074).
 * Their levels are not counted in `building_levels_used` and they can start in a full city. Shared with the web
 * (`@server-core/building/constant/level-cap`), hence the relative import.
 */
const OUTSIDE_LEVEL_CAP_CODES: readonly BuildingCode[] = [
  BuildingCode.CITY_WALL,
  BuildingCode.CITY_EXTENSION,
]

export const isOutsideLevelCap = (code: BuildingCode): boolean => OUTSIDE_LEVEL_CAP_CODES.includes(code)

/** The codes `getTotalLevels` and the level sums of the AI leave out. */
export const outsideLevelCapCodes = (): BuildingCode[] => [ ...OUTSIDE_LEVEL_CAP_CODES ]

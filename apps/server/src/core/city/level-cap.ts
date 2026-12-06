import {
  CITY_EXTENSION_LEVELS_PER_LEVEL,
  CITY_EXTENSION_MAX_LEVEL,
  MAIN_CITY_CELL_BUILDING_COUNT,
} from './constant/index'

export { CITY_EXTENSION_MAX_LEVEL }

/**
 * The city's building level cap (slice 074): 150 plus 50 per Agrandissement level. Shared with the web (the
 * Agrandissement card and details), hence the relative import.
 */
export const cityMaximumBuildingLevels = (extension_level: number): number =>
  MAIN_CITY_CELL_BUILDING_COUNT + CITY_EXTENSION_LEVELS_PER_LEVEL * Math.max(0, extension_level)

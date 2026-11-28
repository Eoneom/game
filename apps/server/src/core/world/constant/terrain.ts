// Relative import: the web and the API client read this file directly.
import { Terrain } from '../value/terrain'

/** Distance units of one orthogonal step on `plain` (slice 055 §1): 4 × less than the 10 000 of the 100 × 100 world. */
export const BASE_STEP = 2500

/** Cost factor of a diagonal step (slice 055 §4). */
export const DIAGONAL_FACTOR = 1.414

/** Cost of any cell with a `road` (slice 055 §4), whatever its terrain. */
export const ROAD_COST = 0.5

/** Cost of a `dry_riverbed` cell without road. */
export const DRY_RIVERBED_COST = 0.8

/** Multiplier of a step onto a `river` cell without `bridge`, `dam` nor `road`. */
export const RIVER_CROSSING_COST = 2

/** The cheapest step cost of any cell: the A* heuristic multiplies the octile distance by it. */
export const MIN_STEP_COST = Math.min(ROAD_COST, DRY_RIVERBED_COST)

/** Movement cost of the destination cell of a step (slice 055 §4); `null` = impassable. */
export const TERRAIN_COST: Record<Terrain, number | null> = {
  [Terrain.SEA]: null,
  [Terrain.LAKE]: null,
  [Terrain.PEAK]: null,
  [Terrain.PLAIN]: 1,
  [Terrain.SALT_FLAT]: 1,
  [Terrain.SCRUB]: 1.1,
  [Terrain.SCORCHED_PLAIN]: 1.1,
  [Terrain.RUINS]: 1.25,
  // Not in the slice 055 table: data-centre fields cross like ruins.
  [Terrain.DATACENTER]: 1.25,
  [Terrain.DESERT]: 1.5,
  [Terrain.HILLS]: 1.5,
  [Terrain.DEAD_FOREST]: 1.5,
  [Terrain.MEGACITY]: 1.75,
  [Terrain.DUNES]: 2,
  [Terrain.FOREST]: 2,
  [Terrain.MARSH]: 2.5,
  [Terrain.MOUNTAIN]: 3,
  [Terrain.DROWNED_CITY]: 3,
}

export const isPassableTerrain = (terrain: Terrain): boolean => TERRAIN_COST[terrain] !== null

/** Terrains where no city may be founded (slice 055 §5). */
const CITY_FORBIDDEN_TERRAINS: readonly Terrain[] = [
  Terrain.SEA,
  Terrain.LAKE,
  Terrain.PEAK,
  Terrain.MOUNTAIN,
  Terrain.DROWNED_CITY,
]

/** Terrains where no outpost or temporary camp may stand (slice 055 §5). */
const OUTPOST_FORBIDDEN_TERRAINS: readonly Terrain[] = [
  Terrain.SEA,
  Terrain.LAKE,
  Terrain.PEAK,
]

/** A cell where a city may be founded: spawns and settles (slice 055 §5). */
export const isLivableTerrain = (terrain: Terrain): boolean => !CITY_FORBIDDEN_TERRAINS.includes(terrain)

export const isOutpostAllowedTerrain = (terrain: Terrain): boolean => !OUTPOST_FORBIDDEN_TERRAINS.includes(terrain)

/** Plastic, mushroom, water and solar coefficients of a terrain before features and noise (slice 055 §6). */
interface TerrainCoefficients {
  plastic: number
  mushroom: number
  water: number
  solar: number
}

const NEUTRAL: TerrainCoefficients = {
  plastic: 1,
  mushroom: 1,
  water: 1,
  solar: 1,
}

/** Sea, lakes and peaks are never settled: they keep neutral coefficients. */
export const TERRAIN_COEFFICIENTS: Record<Terrain, TerrainCoefficients> = {
  [Terrain.SEA]: NEUTRAL,
  [Terrain.LAKE]: NEUTRAL,
  [Terrain.PEAK]: NEUTRAL,
  [Terrain.PLAIN]: {
    plastic: 1.0,
    mushroom: 1.0,
    water: 1.0,
    solar: 1.2,
  },
  [Terrain.SCRUB]: {
    plastic: 0.9,
    mushroom: 0.9,
    water: 0.8,
    solar: 1.3,
  },
  [Terrain.SCORCHED_PLAIN]: {
    plastic: 0.9,
    mushroom: 0.6,
    water: 0.6,
    solar: 1.6,
  },
  [Terrain.DESERT]: {
    plastic: 0.8,
    mushroom: 0.5,
    water: 0.5,
    solar: 1.9,
  },
  [Terrain.DUNES]: {
    plastic: 0.6,
    mushroom: 0.5,
    water: 0.5,
    solar: 2.0,
  },
  [Terrain.SALT_FLAT]: {
    plastic: 0.7,
    mushroom: 0.5,
    water: 0.6,
    solar: 2.0,
  },
  [Terrain.FOREST]: {
    plastic: 0.8,
    mushroom: 2.0,
    water: 1.4,
    solar: 0.6,
  },
  [Terrain.DEAD_FOREST]: {
    plastic: 0.9,
    mushroom: 1.1,
    water: 0.8,
    solar: 1.1,
  },
  [Terrain.MARSH]: {
    plastic: 0.8,
    mushroom: 1.7,
    water: 1.6,
    solar: 0.8,
  },
  [Terrain.HILLS]: {
    plastic: 1.0,
    mushroom: 0.9,
    water: 1.0,
    solar: 1.4,
  },
  [Terrain.MOUNTAIN]: {
    plastic: 1.1,
    mushroom: 0.7,
    water: 1.2,
    solar: 1.5,
  },
  [Terrain.RUINS]: {
    plastic: 1.6,
    mushroom: 1.0,
    water: 0.9,
    solar: 1.0,
  },
  [Terrain.MEGACITY]: {
    plastic: 2.0,
    mushroom: 1.1,
    water: 0.9,
    solar: 0.9,
  },
  [Terrain.DATACENTER]: {
    plastic: 1.8,
    mushroom: 0.6,
    water: 1.0,
    solar: 1.3,
  },
  [Terrain.DROWNED_CITY]: {
    plastic: 1.7,
    mushroom: 1.5,
    water: 1.5,
    solar: 0.8,
  },
}

/** Feature modifiers, added before clamping (slice 055 §6). */
export const RIVER_WATER_BONUS = 0.4
export const RIVER_MUSHROOM_BONUS = 0.1
export const SHORE_WATER_BONUS = 0.2
export const UNDERGROUND_MUSHROOM_BONUS = 0.5
export const ROAD_PLASTIC_BONUS = 0.1
/** Seeded noise amplitude on each coefficient of a cell. */
export const COEFFICIENT_NOISE = 0.1
export const MIN_COEFFICIENT = 0.5
export const MAX_COEFFICIENT = 2.0

/**
 * Defender troop multiplier of the battle cell (slice 055 §7), applied to the defending troops' life. City defenses
 * (slice 029) are not affected. Terrains without a battle (water, peaks) stay neutral.
 */
export const TERRAIN_DEFENSE_MULTIPLIER: Record<Terrain, number> = {
  [Terrain.SEA]: 1,
  [Terrain.LAKE]: 1,
  [Terrain.PEAK]: 1,
  [Terrain.MOUNTAIN]: 1.25,
  [Terrain.HILLS]: 1.15,
  [Terrain.FOREST]: 1.15,
  [Terrain.MEGACITY]: 1.1,
  [Terrain.RUINS]: 1.05,
  [Terrain.DEAD_FOREST]: 1.05,
  [Terrain.PLAIN]: 0.95,
  [Terrain.SCRUB]: 0.95,
  [Terrain.SCORCHED_PLAIN]: 0.95,
  [Terrain.DESERT]: 0.95,
  [Terrain.DUNES]: 0.95,
  [Terrain.SALT_FLAT]: 0.95,
  [Terrain.DATACENTER]: 0.95,
  [Terrain.MARSH]: 0.95,
  [Terrain.DROWNED_CITY]: 0.9,
}

/** Altitude of today's risen sea (slice 055 vocabulary); the old world's sea level was 64. */
export const SEA_LEVEL = 72
export const OLD_SEA_LEVEL = 64

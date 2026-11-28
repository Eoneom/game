/**
 * The landscape of a cell (slice 055 §2). Replaces the three cell types of slice 005.
 * The order of `TERRAIN_IDS` is the index sent by `GET /world/terrain`: append new terrains at the end.
 */
export enum Terrain {
  SEA = 'sea',
  DROWNED_CITY = 'drowned_city',
  LAKE = 'lake',
  MARSH = 'marsh',
  PLAIN = 'plain',
  SCRUB = 'scrub',
  SCORCHED_PLAIN = 'scorched_plain',
  DESERT = 'desert',
  DUNES = 'dunes',
  SALT_FLAT = 'salt_flat',
  FOREST = 'forest',
  DEAD_FOREST = 'dead_forest',
  HILLS = 'hills',
  MOUNTAIN = 'mountain',
  PEAK = 'peak',
  RUINS = 'ruins',
  MEGACITY = 'megacity',
  DATACENTER = 'datacenter',
}

/** Index → id of `GET /world/terrain` and of the generator's `terrain` array. */
export const TERRAIN_IDS: readonly Terrain[] = [
  Terrain.SEA,
  Terrain.DROWNED_CITY,
  Terrain.LAKE,
  Terrain.MARSH,
  Terrain.PLAIN,
  Terrain.SCRUB,
  Terrain.SCORCHED_PLAIN,
  Terrain.DESERT,
  Terrain.DUNES,
  Terrain.SALT_FLAT,
  Terrain.FOREST,
  Terrain.DEAD_FOREST,
  Terrain.HILLS,
  Terrain.MOUNTAIN,
  Terrain.PEAK,
  Terrain.RUINS,
  Terrain.MEGACITY,
  Terrain.DATACENTER,
]

const TERRAIN_INDEX = new Map<Terrain, number>(TERRAIN_IDS.map((terrain, index) => [
  terrain,
  index,
]))

export const terrainIndex = (terrain: Terrain): number => TERRAIN_INDEX.get(terrain) as number

export const terrainAt = (index: number): Terrain => TERRAIN_IDS[index] ?? Terrain.PLAIN

export const isTerrain = (value: string): value is Terrain => TERRAIN_INDEX.has(value as Terrain)

export type TerrainGroup = 'water' | 'wet' | 'open' | 'heat' | 'wood' | 'relief' | 'human'

export const TERRAIN_GROUP: Record<Terrain, TerrainGroup> = {
  [Terrain.SEA]: 'water',
  [Terrain.DROWNED_CITY]: 'water',
  [Terrain.LAKE]: 'water',
  [Terrain.MARSH]: 'wet',
  [Terrain.PLAIN]: 'open',
  [Terrain.SCRUB]: 'open',
  [Terrain.SCORCHED_PLAIN]: 'heat',
  [Terrain.DESERT]: 'heat',
  [Terrain.DUNES]: 'heat',
  [Terrain.SALT_FLAT]: 'heat',
  [Terrain.FOREST]: 'wood',
  [Terrain.DEAD_FOREST]: 'wood',
  [Terrain.HILLS]: 'relief',
  [Terrain.MOUNTAIN]: 'relief',
  [Terrain.PEAK]: 'relief',
  [Terrain.RUINS]: 'human',
  [Terrain.MEGACITY]: 'human',
  [Terrain.DATACENTER]: 'human',
}

/** Water of the target proportions (§3): sea, lakes and drowned cities, even though drowned cities can be crossed. */
export const isWaterTerrain = (terrain: Terrain): boolean => TERRAIN_GROUP[terrain] === 'water'

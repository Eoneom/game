import { FEATURE_BITS, Feature, Terrain, UNKNOWN_TERRAIN_INDEX, WorldTerrainDataResponse, WorldMapRevealedEventPayload } from '@eoneom/api-client'

/**
 * Shaded relief of the world (slice 055 §8): the terrain arrays of `GET /world/terrain`, one muted colour per terrain
 * multiplied by a hillshade computed from the altitude (light from the north-west), and the river and road lines.
 * Cell index = (y − 1) × size + (x − 1); north (higher y) is drawn at the top.
 */
export interface WorldTerrainGrid {
  size: number
  seed: number
  generator_version: number
  /** Terrain id per cell. */
  terrain: Uint8Array
  ids: Terrain[]
  altitude: Uint8Array
  features: Uint8Array
  /** Terrain id of an Inconnu cell (slice 064): nobody of the viewer's side has seen it. */
  unknown_index: number
}

const decodeBase64 = (value: string): Uint8Array => {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

/** Thrown when the terrain document is not the slice 055 shape (an old cached copy, for example). */
export const TERRAIN_OUTDATED_ERROR = 'world:terrain-outdated'

export const decodeTerrain = (data: WorldTerrainDataResponse): WorldTerrainGrid => {
  if (typeof data.terrain !== 'string' || typeof data.altitude !== 'string' || typeof data.features !== 'string' || !Array.isArray(data.terrain_ids)) {
    throw new Error(TERRAIN_OUTDATED_ERROR)
  }
  return decodeTerrainArrays(data)
}

const decodeTerrainArrays = (data: WorldTerrainDataResponse): WorldTerrainGrid => ({
  size: data.size,
  seed: data.seed,
  generator_version: data.generator_version,
  terrain: decodeBase64(data.terrain),
  ids: data.terrain_ids,
  altitude: decodeBase64(data.altitude),
  features: decodeBase64(data.features),
  unknown_index: data.unknown_index ?? UNKNOWN_TERRAIN_INDEX,
})

/** Whether the viewer's side has mapped the cell (slice 064); `false` outside the world. */
export const isCellKnown = (grid: WorldTerrainGrid, coordinates: { x: number; y: number }): boolean => {
  const index = cellIndex(grid, coordinates.x, coordinates.y)
  return index >= 0 && grid.terrain[index] !== grid.unknown_index
}

/**
 * Cells just mapped (`world:map-revealed`, slice 064) written into a copy of the grid: the terrain layer redraws
 * without downloading the world again. Returns the same grid when nothing changed.
 */
export const patchTerrain = (grid: WorldTerrainGrid, cells: WorldMapRevealedEventPayload['cells']): WorldTerrainGrid => {
  const changed = cells.filter(([ x, y ]) => {
    const index = cellIndex(grid, x, y)
    return index >= 0 && grid.terrain[index] === grid.unknown_index
  })
  if (changed.length === 0) return grid
  const next: WorldTerrainGrid = {
    ...grid,
    terrain: grid.terrain.slice(),
    altitude: grid.altitude.slice(),
    features: grid.features.slice(),
  }
  for (const [ x, y, terrain, altitude, features ] of changed) {
    const index = cellIndex(grid, x, y)
    next.terrain[index] = terrain
    next.altitude[index] = altitude
    next.features[index] = features
  }
  return next
}

const cellIndex = (grid: Pick<WorldTerrainGrid, 'size'>, x: number, y: number): number =>
  x < 1 || y < 1 || x > grid.size || y > grid.size ? -1 : (y - 1) * grid.size + (x - 1)

export interface CellTerrain {
  terrain: Terrain
  altitude: number
  features: Feature[]
}

/** Terrain, altitude and features of one cell; `undefined` outside the world, before the download or on an Inconnu cell. */
export const cellTerrain = (grid: WorldTerrainGrid | undefined, coordinates: { x: number; y: number }): CellTerrain | undefined => {
  if (!grid) return undefined
  const index = cellIndex(grid, coordinates.x, coordinates.y)
  if (index < 0 || grid.terrain[index] === grid.unknown_index) return undefined
  const flags = grid.features[index]
  return {
    terrain: grid.ids[grid.terrain[index]] ?? Terrain.PLAIN,
    altitude: grid.altitude[index],
    features: (Object.keys(FEATURE_BITS) as Feature[]).filter(feature => (flags & FEATURE_BITS[feature]) !== 0),
  }
}

export const TERRAIN_LABELS: Record<Terrain, string> = {
  [Terrain.SEA]: 'Mer',
  [Terrain.DROWNED_CITY]: 'Ville engloutie',
  [Terrain.LAKE]: 'Lac',
  [Terrain.MARSH]: 'Marais',
  [Terrain.PLAIN]: 'Plaine',
  [Terrain.SCRUB]: 'Maquis',
  [Terrain.SCORCHED_PLAIN]: 'Plaine brûlée',
  [Terrain.DESERT]: 'Désert',
  [Terrain.DUNES]: 'Dunes',
  [Terrain.SALT_FLAT]: 'Salines',
  [Terrain.FOREST]: 'Dernière forêt',
  [Terrain.DEAD_FOREST]: 'Forêt morte',
  [Terrain.HILLS]: 'Collines',
  [Terrain.MOUNTAIN]: 'Montagne',
  [Terrain.PEAK]: 'Sommet',
  [Terrain.RUINS]: 'Ruines',
  [Terrain.MEGACITY]: 'Mégapole en ruine',
  [Terrain.DATACENTER]: 'Champ de serveurs',
}

export const FEATURE_LABELS: Record<Feature, string> = {
  [Feature.RIVER]: 'Rivière',
  [Feature.DRY_RIVERBED]: 'Lit asséché',
  [Feature.ROAD]: 'Ancienne route',
  [Feature.BRIDGE]: 'Pont',
  [Feature.DAM]: 'Barrage',
  [Feature.UNDERGROUND]: 'Souterrains',
}

export const terrainLabel = (terrain: Terrain | undefined): string => (terrain ? TERRAIN_LABELS[terrain] : 'Inconnu')

/** Muted base colours in the dark palette; water and heat groups clearly apart. */
const TERRAIN_RGB: Record<Terrain, [number, number, number]> = {
  [Terrain.SEA]: [ 30, 52, 72 ],
  [Terrain.DROWNED_CITY]: [ 56, 76, 92 ],
  [Terrain.LAKE]: [ 44, 80, 106 ],
  [Terrain.MARSH]: [ 62, 84, 66 ],
  [Terrain.PLAIN]: [ 112, 108, 74 ],
  [Terrain.SCRUB]: [ 96, 98, 64 ],
  [Terrain.SCORCHED_PLAIN]: [ 124, 92, 60 ],
  [Terrain.DESERT]: [ 158, 128, 86 ],
  [Terrain.DUNES]: [ 180, 150, 98 ],
  [Terrain.SALT_FLAT]: [ 184, 178, 162 ],
  [Terrain.FOREST]: [ 42, 82, 54 ],
  [Terrain.DEAD_FOREST]: [ 86, 76, 58 ],
  [Terrain.HILLS]: [ 108, 96, 72 ],
  [Terrain.MOUNTAIN]: [ 100, 90, 84 ],
  [Terrain.PEAK]: [ 176, 172, 168 ],
  [Terrain.RUINS]: [ 106, 86, 76 ],
  [Terrain.MEGACITY]: [ 128, 70, 62 ],
  [Terrain.DATACENTER]: [ 82, 100, 116 ],
}

export const terrainColor = (terrain: Terrain): string => `rgb(${TERRAIN_RGB[terrain].join(', ')})`

/** Inconnu cells (slice 064): an old parchment, darker than any land and apart from the sea, with a faint grain. */
const UNKNOWN_RGB: [number, number, number] = [ 38, 33, 27 ]
export const UNKNOWN_COLOR = `rgb(${UNKNOWN_RGB.join(', ')})`

/** Legend order: water, wet, open, heat, wood, relief, human. */
export const TERRAIN_LEGEND: Terrain[] = [
  Terrain.SEA,
  Terrain.LAKE,
  Terrain.DROWNED_CITY,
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

const WATER = new Set([ Terrain.SEA, Terrain.LAKE ])
/** Altitude exaggeration of the hillshade (altitude units per cell are small on the plains). */
const SHADE_Z = 0.12
const LIGHT = (() => {
  const vector = [ -1, 1, 1.4 ]
  const length = Math.hypot(vector[0], vector[1], vector[2])
  return vector.map(value => value / length)
})()

/**
 * Light factor per cell, about 0.55 (facing away from the north-west light) to 1.35 (facing it); open water stays
 * flat at 1.
 */
export const hillshade = (grid: WorldTerrainGrid): Float32Array => {
  const { size, altitude } = grid
  const shade = new Float32Array(size * size)
  const flat = LIGHT[2]
  for (let y = 1; y <= size; y++) {
    for (let x = 1; x <= size; x++) {
      const index = (y - 1) * size + (x - 1)
      if (grid.terrain[index] === grid.unknown_index || WATER.has(grid.ids[grid.terrain[index]])) {
        shade[index] = 1
        continue
      }
      // An Inconnu neighbour (altitude 0) would carve a cliff along the edge of the map: it takes the cell's height.
      const at = (cx: number, cy: number) => {
        const neighbour = (Math.min(size, Math.max(1, cy)) - 1) * size + (Math.min(size, Math.max(1, cx)) - 1)
        return grid.terrain[neighbour] === grid.unknown_index ? altitude[index] : altitude[neighbour]
      }
      const dzdx = (at(x + 1, y) - at(x - 1, y)) / 2 * SHADE_Z
      const dzdy = (at(x, y + 1) - at(x, y - 1)) / 2 * SHADE_Z
      const length = Math.hypot(dzdx, dzdy, 1)
      const lit = (-dzdx * LIGHT[0] - dzdy * LIGHT[1] + LIGHT[2]) / length
      // 1 on flat ground, brighter on slopes facing the light, darker on the others.
      shade[index] = Math.max(0.55, Math.min(1.35, 1 + (lit / flat - 1) * 1.6))
    }
  }
  return shade
}

/** RGBA pixels of the whole world, one pixel per cell, north row first: the offscreen canvas of the terrain layer. */
export const reliefPixels = (grid: WorldTerrainGrid): Uint8ClampedArray<ArrayBuffer> => {
  const { size } = grid
  const shade = hillshade(grid)
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 1; y <= size; y++) {
    for (let x = 1; x <= size; x++) {
      const index = (y - 1) * size + (x - 1)
      const unknown = grid.terrain[index] === grid.unknown_index
      const [ r, g, b ] = unknown ? UNKNOWN_RGB : TERRAIN_RGB[grid.ids[grid.terrain[index]] ?? Terrain.PLAIN]
      // The parchment grain: a fixed ±4 per cell, so the unknown reads as a surface rather than a hole.
      const factor = unknown ? 1 + (((x * 7 + y * 13) % 9) - 4) / 100 : shade[index]
      const offset = ((size - y) * size + (x - 1)) * 4
      pixels[offset] = r * factor
      pixels[offset + 1] = g * factor
      pixels[offset + 2] = b * factor
      pixels[offset + 3] = 255
    }
  }
  return pixels
}

/** Segments `[x1, y1, x2, y2, …]` in world units through cell centres, where a feature continues to a neighbour. */
export const featureSegments = (grid: WorldTerrainGrid, feature: Feature): Float32Array => {
  const { size, features } = grid
  const bit = FEATURE_BITS[feature]
  const has = (x: number, y: number) => x >= 1 && y >= 1 && x <= size && y <= size && (features[(y - 1) * size + (x - 1)] & bit) !== 0
  const segments: number[] = []
  for (let y = 1; y <= size; y++) {
    for (let x = 1; x <= size; x++) {
      if (!has(x, y)) continue
      // East and north once per pair; diagonals only where no orthogonal pair already joins the two cells.
      if (has(x + 1, y)) segments.push(x, y, x + 1, y)
      if (has(x, y + 1)) segments.push(x, y, x, y + 1)
      if (has(x + 1, y + 1) && !has(x + 1, y) && !has(x, y + 1)) segments.push(x, y, x + 1, y + 1)
      if (has(x - 1, y + 1) && !has(x - 1, y) && !has(x, y + 1)) segments.push(x, y, x - 1, y + 1)
    }
  }
  return Float32Array.from(segments)
}

/** Cells with a feature (bridges, dams), as `[x, y, …]`. */
export const featureCells = (grid: WorldTerrainGrid, feature: Feature): Int16Array => {
  const bit = FEATURE_BITS[feature]
  const cells: number[] = []
  grid.features.forEach((flags, index) => {
    if (flags & bit) cells.push((index % grid.size) + 1, Math.floor(index / grid.size) + 1)
  })
  return Int16Array.from(cells)
}

/** Hover card band of a land altitude (sea level 72). */
export const altitudeBand = (altitude: number): string => {
  if (altitude < 110) return 'Basse'
  if (altitude < 170) return 'Moyenne'
  return 'Haute'
}

/** « Altitude : Moyenne · Rivière, Ancienne route »: the altitude band (none on water) and the features. */
export const terrainDescription = (cell: CellTerrain): string => {
  const water = cell.terrain === Terrain.SEA || cell.terrain === Terrain.LAKE || cell.terrain === Terrain.DROWNED_CITY
  return [
    water ? null : `Altitude : ${altitudeBand(cell.altitude)}`,
    cell.features.length > 0 ? cell.features.map(feature => FEATURE_LABELS[feature]).join(', ') : null,
  ].filter(Boolean).join(' · ')
}


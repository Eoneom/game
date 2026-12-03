import { Repository } from '#app/port/repository/generic'
import { WORLD_SIZE } from '#core/world/constant/size'
import { CellEntity } from '#core/world/cell/entity'
import { PathFinder } from '#core/world/path/finder'
import {
  Terrain,
  terrainIndex,
} from '#core/world/value/terrain'
import type { WorldInfo } from '#core/world/value/world-info'

interface WorldCells {
  /** Every cell, row-major from (1, 1): index = (y − 1) × size + (x − 1). */
  cells: CellEntity[]
  by_id: Map<string, CellEntity>
  /** Cell of each index (`(y − 1) × size + (x − 1)`), `undefined` where the world has none (slice 064). */
  by_index: (CellEntity | undefined)[]
  /** The `world` row (slice 055); `null` on a world generated before it (tests). */
  info: WorldInfo | null
  /** Per cell, same order: terrain index (`TERRAIN_IDS`), altitude, feature flags. Missing cells are sea. */
  terrain: Uint8Array
  altitude: Uint8Array
  features: Uint8Array
  /** Non-sea cells: the continent's size for the map share (slice 064). */
  land_count: number
  /** Fastest paths over this world (slice 055 §4). */
  path_finder: PathFinder
}

const cellIndex = ({
  x, y
}: { x: number, y: number }): number => (y - 1) * WORLD_SIZE + (x - 1)

/**
 * The whole world grid, read once and kept in memory (slices 044 / 055): cells are generated once at the first boot
 * and never change. Serves the terrain arrays, the known cells, the coordinates of the player's locations and the
 * path finder, so a movement needs no database read for its route.
 */
export class WorldCellCache {
  private static pending: Promise<WorldCells> | null = null

  static get(repository: Repository): Promise<WorldCells> {
    if (!this.pending) {
      this.pending = this.load(repository).catch((error: unknown) => {
        this.pending = null
        throw error
      })
    }
    return this.pending
  }

  /** Forget the loaded world (tests, and a server whose world was just generated). */
  static reset(): void {
    this.pending = null
  }

  private static async load(repository: Repository): Promise<WorldCells> {
    const [
      loaded,
      info,
    ] = await Promise.all([
      repository.cell.getByBounds({
        min_x: 1,
        max_x: WORLD_SIZE,
        min_y: 1,
        max_y: WORLD_SIZE
      }),
      repository.world?.get() ?? Promise.resolve(null),
    ])
    const total = WORLD_SIZE * WORLD_SIZE
    const cells: CellEntity[] = new Array(total)
    const terrain = new Uint8Array(total).fill(terrainIndex(Terrain.SEA))
    const altitude = new Uint8Array(total)
    const features = new Uint8Array(total)
    for (const cell of loaded) {
      const index = cellIndex(cell.coordinates)
      if (index < 0 || index >= total) {
        continue
      }
      cells[index] = cell
      terrain[index] = terrainIndex(cell.terrain)
      altitude[index] = cell.altitude
      features[index] = cell.features
    }
    const ordered = cells.filter((cell): cell is CellEntity => cell !== undefined)

    return {
      cells: ordered,
      by_id: new Map(ordered.map(cell => [
        cell.id,
        cell
      ])),
      by_index: cells,
      info,
      terrain,
      altitude,
      features,
      land_count: ordered.filter(cell => cell.terrain !== Terrain.SEA).length,
      path_finder: new PathFinder({
        size: WORLD_SIZE,
        terrain,
        features,
      }),
    }
  }
}

import { Factory } from '#adapter/factory'
import { GenericQuery } from '#query/generic'
import { isKnownTo } from '#app/port/fog'
import { WorldCellCache } from '#app/query/world/world-cells'
import { effectiveCoefficients } from '#core/terraform/coefficient'
import type { CellImprovement } from '#core/terraform/type'
import type { VisionSource } from '#core/world/fog/constant'

interface WorldExplorationQueryRequest {
  player_id: string
}

/** Terraforming bonus of an improved cell (slice 060): `[plastic, mushroom, solar, water]`, 2 decimals. */
type ExploredImprovement = [number, number, number, number]

/**
 * `[x, y, plastic, mushroom, solar, water]`, effective coefficients rounded to 2 decimals (water since slice 055); an
 * improved cell adds its bonuses as a 7th element (slice 060).
 */
type ExploredCell =
  | [number, number, number, number, number, number]
  | [number, number, number, number, number, number, ExploredImprovement]

interface WorldExplorationQueryResponse {
  cells: ExploredCell[]
  vision_sources: VisionSource[]
  mapped_count: number
  land_count: number
  revision: string
  fog_notice: boolean
}

const round2 = (value: number): number => Math.round(value * 100) / 100

/**
 * The viewer's Cartographié cells (own ∪ allies, slice 064 §8) with their coefficients (slice 044), their vision
 * sources, the map share figures and the one-time fog notice. The world cache holds the terrain's base coefficients;
 * the improvements are read fresh, since they change.
 */
export class WorldExplorationQuery extends GenericQuery<WorldExplorationQueryRequest, WorldExplorationQueryResponse> {
  constructor() {
    super({ name: 'world:exploration:get' })
  }

  protected async get({ player_id }: WorldExplorationQueryRequest): Promise<WorldExplorationQueryResponse> {
    const [
      world,
      viewer,
      own_map,
      improvements,
    ] = await Promise.all([
      WorldCellCache.get(this.repository),
      Factory.getFogPort().viewer(player_id),
      this.repository.map_knowledge?.get(player_id) ?? Promise.resolve(null),
      this.repository.cell.listImprovements?.() ?? Promise.resolve([]),
    ])
    const improved = new Map<string, CellImprovement>(improvements.map(row => [
      row.cell_id,
      row.improvement,
    ]))

    return {
      cells: world.cells
        .filter(cell => isKnownTo(viewer, cell.coordinates))
        .map((cell): ExploredCell => {
          const improvement = improved.get(cell.id)
          const base = {
            resource_coefficient: cell.base_resource_coefficient,
            solar_coefficient: cell.base_solar_coefficient,
          }
          const coefficients = improvement ? effectiveCoefficients(base, improvement) : base
          const values: [number, number, number, number, number, number] = [
            cell.coordinates.x,
            cell.coordinates.y,
            round2(coefficients.resource_coefficient.plastic),
            round2(coefficients.resource_coefficient.mushroom),
            round2(coefficients.solar_coefficient),
            round2(coefficients.resource_coefficient.water),
          ]
          return improvement
            ? [
              ...values,
              [
                round2(improvement.plastic),
                round2(improvement.mushroom),
                round2(improvement.solar),
                round2(improvement.water),
              ],
            ]
            : values
        }),
      vision_sources: viewer.vision_sources,
      mapped_count: viewer.mapped_count,
      land_count: world.land_count,
      revision: viewer.revision_key,
      fog_notice: own_map?.fog_notice ?? false,
    }
  }
}

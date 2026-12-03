import type { VisionSource } from '@server-core/world/fog/constant'
import { GenericResponse } from '../../response'

/** `GET /world/exploration` (slices 044 / 064): the viewer's known cells with their coefficients, and what they see. */
export interface WorldExplorationDataResponse {
  /**
   * One tuple per Cartographié cell (own and allies' maps): [x, y, plastic, mushroom, solar, water], effective
   * coefficients rounded to 2 decimals; a terraformed cell adds its bonuses `[plastic, mushroom, solar, water]` as a
   * 7th element (slice 060).
   */
  cells: (
    | [number, number, number, number, number, number]
    | [number, number, number, number, number, number, [number, number, number, number]]
  )[]
  /** Own and allies' vision sources: the En vue cells are their Manhattan discs (slice 064 §2). */
  vision_sources: VisionSource[]
  /** Cells the viewer mapped themselves (`cells_mapped`). */
  mapped_count: number
  /** Every non-sea cell of the world: the continent's size for the map share. */
  land_count: number
  /** Knowledge key of the viewer and their allies: changes with any reveal. */
  revision: string
  /** A player of the alpha who has not been told the fog fell (slice 064 §13). */
  fog_notice: boolean
}

export type WorldExplorationResponse = GenericResponse<WorldExplorationDataResponse>

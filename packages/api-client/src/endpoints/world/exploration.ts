import { GenericResponse } from '../../response'

/** `GET /world/exploration` (slice 044): the viewer's explored cells with their coefficients. */
export interface WorldExplorationDataResponse {
  /**
   * One tuple per explored cell: [x, y, plastic, mushroom, solar, water], effective coefficients rounded to 2 decimals;
   * a terraformed cell adds its bonuses `[plastic, mushroom, solar, water]` as a 7th element (slice 060).
   */
  cells: (
    | [number, number, number, number, number, number]
    | [number, number, number, number, number, number, [number, number, number, number]]
  )[]
}

export type WorldExplorationResponse = GenericResponse<WorldExplorationDataResponse>

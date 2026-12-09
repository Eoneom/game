import type { TroopCode } from '@server-core/troop/constant/code'
import type { UpkeepView } from '@server-core/troop/view'
import { GenericResponse } from '../../response'

/** `GET /troop/upkeep` (slice 077). */
export type TroopUpkeepResponse = GenericResponse<UpkeepView>

/** `POST /troop/disband`: « Démobiliser » free units of an own city or outpost garrison, with no refund. */
export interface TroopDisbandRequest {
  location: { kind: 'city' | 'outpost', id: string }
  code: TroopCode
  count: number
}

export type TroopDisbandResponse = GenericResponse<{ disbanded: number }>

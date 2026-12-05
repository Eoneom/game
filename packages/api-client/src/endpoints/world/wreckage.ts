import type { WorldWreckageView } from '@server-core/wreckage/view'
import { GenericResponse } from '../../response'

/** The wreckage read models live in the server core (slice 073). */
export type { WorldWreckageKnowledge } from '@server-core/wreckage/view'

/** `GET /world/wreckage`: the viewer's knowledge records plus visible event wreckage on cells they explored. */
export type WorldWreckageDataResponse = WorldWreckageView

export type WorldWreckageResponse = GenericResponse<WorldWreckageDataResponse>

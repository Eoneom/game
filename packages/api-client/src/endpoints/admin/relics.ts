import type { AdminRelicCopy } from '@server-core/relic/admin-view'
import { GenericResponse } from '../../response'

/** The relic admin read model lives in the server core (slice 073). */
export type { AdminRelicCopy } from '@server-core/relic/admin-view'

export type AdminRelicsResponse = GenericResponse<{ copies: AdminRelicCopy[] }>

export interface AdminRelicAssignRequest {
  city_id: string
}

export type AdminRelicActionResponse = GenericResponse<{ copy: AdminRelicCopy }>

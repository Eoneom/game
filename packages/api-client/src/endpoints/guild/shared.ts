import type {
  GuildBoardView,
  GuildOverviewView,
} from '@server-core/guild/view'
import type { GuildJobStatus, GuildServiceCode } from '@server-core/guild/constant/code'
import { GenericResponse } from '../../response'

/** The guild read models live in the server core (slice 073). */
export type {
  GuildCatalogueEntry,
  GuildConvertible,
  GuildExclusiveView,
  GuildJobParamsView,
  GuildJobView,
  GuildPlaceView,
  GuildServiceView,
} from '@server-core/guild/view'

/** `GET /guild`: the catalogue and the viewer's guild state. */
export type GuildOverviewDataResponse = GuildOverviewView

export type GuildOverviewResponse = GenericResponse<GuildOverviewDataResponse>

/** `GET /guild/board/:guild_code`. */
export type GuildBoardDataResponse = GuildBoardView

export type GuildBoardResponse = GenericResponse<GuildBoardDataResponse>

export interface GuildPostJobRequest {
  service_code: GuildServiceCode
  params: Record<string, unknown>
  reward: number
  city_id: string
}

export type GuildJobResponse = GenericResponse<{ job_id: string, status: GuildJobStatus }>

export type GuildActionResponse = GenericResponse<{ ok: true, received?: number, revealed?: number }>

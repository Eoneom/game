import { GenericResponse } from '../../response'
import type { SiteKind, SiteTypeCode } from '@server-core/site/constant/type'
import type { WorldSite } from '@server-core/site/view'

export type { SiteKind, SiteTypeCode }

/** The site read model lives in the server core (slice 073). */
export type { WorldSite } from '@server-core/site/view'

export interface WorldSitesDataResponse {
  sites: WorldSite[]
}

export type WorldSitesResponse = GenericResponse<WorldSitesDataResponse>

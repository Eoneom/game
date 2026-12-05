import type { AdminSitesView } from '@server-core/expedition/admin-view'
import { GenericResponse } from '../../response'

/** The site admin read models live in the server core (slice 073). */
export type { AdminSite } from '@server-core/expedition/admin-view'

/** `GET /admin/sites` (slice 049). */
export type AdminSitesDataResponse = AdminSitesView

export type AdminSitesResponse = GenericResponse<AdminSitesDataResponse>

export interface AdminSiteSpawnRequest {
  type?: string
  x?: number
  y?: number
  tier?: 1 | 2 | 3
}

export type AdminSiteSpawnResponse = GenericResponse<{ site_ids: string[] }>

export type AdminSiteDeleteResponse = GenericResponse<{ resolved_events: number }>

export interface AdminExpeditionResolveRequest {
  choice_id?: string
}

export type AdminExpeditionResolveResponse = GenericResponse<{ report_id: string }>

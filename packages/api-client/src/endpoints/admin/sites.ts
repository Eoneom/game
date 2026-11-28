import type { SiteKind } from '@server-core/site/constant/type'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'

export interface AdminSite {
  id: string
  kind: SiteKind
  type: string
  name: string
  coordinates: Coordinates
  tier: number | null
  visits_left: number | null
  owner_player_id: string | null
  owner_name: string | null
  chain_id: string | null
  chain_step: number | null
  spawned_at: number
  expires_at: number | null
  depleted_at: number | null
  pending_events: number
}

/** `GET /admin/sites` (slice 049). */
export interface AdminSitesDataResponse {
  sites: AdminSite[]
  pending_events: number
  target_count: number
}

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

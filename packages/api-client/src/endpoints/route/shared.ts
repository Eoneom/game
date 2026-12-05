import type { TroopCode } from '@server-core/troop/constant/code'
import type {
  RouteCargo,
  RouteEndpoint,
  RouteRule,
} from '@server-core/route/type'
import type { RouteItem } from '@server-core/route/view'
import { GenericResponse } from '../../response'

/** The route read models live in the server core (slice 073). */
export type {
  RouteEndpointItem,
  RouteHistoryItem,
  RouteItem,
} from '@server-core/route/view'

export interface RouteListDataResponse {
  routes: RouteItem[]
}

export type RouteListResponse = GenericResponse<RouteListDataResponse>

/** Body of `POST /route` and `PUT /route/:id`; every cargo resource is optional (0). */
export interface RouteDefinitionRequest {
  name?: string
  origin: RouteEndpoint
  destination: RouteEndpoint
  carriers: { code: TroopCode, count: number }[]
  cargo: Partial<Record<keyof RouteCargo, { amount?: number, reserve?: number }>>
  rule: RouteRule
}

export type RouteResponse = GenericResponse<{ route: RouteItem }>

export type RouteDeleteResponse = GenericResponse<{ route_id: string }>

export type RouteRefusalsResponse = GenericResponse<{ refused_player_ids: string[] }>

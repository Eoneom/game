import { Fetcher } from '../../fetcher'
import {
  RouteDefinitionRequest,
  RouteDeleteResponse,
  RouteListResponse,
  RouteRefusalsResponse,
  RouteResponse,
} from './shared'

/** Resource routes (slice 061): recurring transports and the alliance route refusals. */
export class ResourceRouteEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  list(token: string): Promise<RouteListResponse> {
    return this.fetcher.get('/route', { token })
  }

  create(token: string, body: RouteDefinitionRequest): Promise<RouteResponse> {
    return this.fetcher.post('/route', {
      token,
      body,
    })
  }

  update(token: string, { route_id, ...body }: RouteDefinitionRequest & { route_id: string }): Promise<RouteResponse> {
    return this.fetcher.put(`/route/${encodeURIComponent(route_id)}`, {
      token,
      body,
    })
  }

  pause(token: string, { route_id }: { route_id: string }): Promise<RouteResponse> {
    return this.fetcher.post(`/route/${encodeURIComponent(route_id)}/pause`, { token })
  }

  resume(token: string, { route_id }: { route_id: string }): Promise<RouteResponse> {
    return this.fetcher.post(`/route/${encodeURIComponent(route_id)}/resume`, { token })
  }

  delete(token: string, { route_id }: { route_id: string }): Promise<RouteDeleteResponse> {
    return this.fetcher.delete(`/route/${encodeURIComponent(route_id)}`, { token })
  }

  /** `PUT /alliance/route-refusals`: the players whose routes the viewer refuses. */
  setRefusals(token: string, body: { refused_player_ids: string[] }): Promise<RouteRefusalsResponse> {
    return this.fetcher.put('/alliance/route-refusals', {
      token,
      body,
    })
  }
}

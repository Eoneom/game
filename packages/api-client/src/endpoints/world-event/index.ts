import { Fetcher } from '../../fetcher'
import {
  ClearingLaunchRequest,
  ClearingLaunchResponse,
  ClearingOptionsResponse,
  HordeDetailResponse,
  WorldEventGetResponse,
  WorldEventListResponse,
} from './shared'

/** World events (slice 053): the public calendar, one event, the horde detail; Ensemencement (slice 076). */
export class WorldEventEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  list(token: string): Promise<WorldEventListResponse> {
    return this.fetcher.get('/world-event', { token })
  }

  get(token: string, { world_event_id }: { world_event_id: string }): Promise<WorldEventGetResponse> {
    return this.fetcher.get(`/world-event/${encodeURIComponent(world_event_id)}`, { token })
  }

  horde(token: string, { world_event_id }: { world_event_id: string }): Promise<HordeDetailResponse> {
    return this.fetcher.get(`/world-event/${encodeURIComponent(world_event_id)}/horde`, { token })
  }

  /** Slice 076: the own and allied places an Ensemencement from `city_id` could protect. */
  clearingOptions(token: string, { world_event_id, city_id }: { world_event_id: string; city_id: string }): Promise<ClearingOptionsResponse> {
    const params = new URLSearchParams({ city_id })
    return this.fetcher.get(`/world-event/${encodeURIComponent(world_event_id)}/clearing-options?${params.toString()}`, { token })
  }

  /** Slice 076: launches an Ensemencement. */
  launchClearing(token: string, { world_event_id, ...body }: ClearingLaunchRequest & { world_event_id: string }): Promise<ClearingLaunchResponse> {
    return this.fetcher.post(`/world-event/${encodeURIComponent(world_event_id)}/clearing`, { token, body })
  }
}

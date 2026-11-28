import { Fetcher } from '../../fetcher'
import {
  HordeDetailResponse,
  WorldEventGetResponse,
  WorldEventListResponse,
} from './shared'

/** World events (slice 053): the public calendar, one event, the horde detail. */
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
}

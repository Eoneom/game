import { Fetcher } from '../../fetcher'
import {
  ExpeditionEventChooseRequest,
  ExpeditionEventChooseResponse,
  ExpeditionEventGetResponse,
  ExpeditionEventListResponse,
} from './event'

/** Site events of expeditions (slice 049). */
export class ExpeditionEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  listPending(token: string): Promise<ExpeditionEventListResponse> {
    return this.fetcher.get('/expedition/event', { token })
  }

  get(token: string, site_event_id: string): Promise<ExpeditionEventGetResponse> {
    return this.fetcher.get(`/expedition/event/${encodeURIComponent(site_event_id)}`, { token })
  }

  choose(token: string, { site_event_id, choice_id }: ExpeditionEventChooseRequest): Promise<ExpeditionEventChooseResponse> {
    return this.fetcher.post(`/expedition/event/${encodeURIComponent(site_event_id)}/choose`, {
      token,
      body: { choice_id },
    })
  }
}

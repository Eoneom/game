import { Fetcher } from '../../fetcher'
import {
  RelicActivateRequest,
  RelicActivateResponse,
  RelicCopyResponse,
  RelicRebuildRequest,
  RelicResponse,
  RelicStudyRequest,
  RelicTransferRequest,
} from './shared'

/** Relics (slice 050): the viewer's copies and catalogue, rebuild, powers, studies and transfers. */
export class RelicEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  overview(token: string): Promise<RelicResponse> {
    return this.fetcher.get('/relic', { token })
  }

  rebuild(token: string, body: RelicRebuildRequest): Promise<RelicCopyResponse> {
    return this.fetcher.post('/relic/rebuild', { token, body })
  }

  cancelRebuild(token: string, { city_id }: { city_id: string }): Promise<RelicCopyResponse> {
    return this.fetcher.delete(`/relic/rebuild/${encodeURIComponent(city_id)}`, { token })
  }

  activate(token: string, { copy_id, ...body }: RelicActivateRequest & { copy_id: string }): Promise<RelicActivateResponse> {
    return this.fetcher.post(`/relic/${encodeURIComponent(copy_id)}/activate`, { token, body })
  }

  study(token: string, { copy_id, ...body }: RelicStudyRequest & { copy_id: string }): Promise<RelicCopyResponse> {
    return this.fetcher.post(`/relic/${encodeURIComponent(copy_id)}/study`, { token, body })
  }

  cancelStudy(token: string, { copy_id }: { copy_id: string }): Promise<RelicCopyResponse> {
    return this.fetcher.delete(`/relic/${encodeURIComponent(copy_id)}/study`, { token })
  }

  transfer(token: string, { copy_id, ...body }: RelicTransferRequest & { copy_id: string }): Promise<RelicCopyResponse> {
    return this.fetcher.post(`/relic/${encodeURIComponent(copy_id)}/transfer`, { token, body })
  }
}

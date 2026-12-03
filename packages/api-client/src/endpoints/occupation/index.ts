import { Fetcher } from '../../fetcher'
import {
  OccupationHaulRequest,
  OccupationHaulResponse,
  OccupationListResponse,
  OccupationPolicyRequest,
  OccupationResponse,
  OccupationRevoltRequest,
  OccupationRevoltResponse,
  OccupationStrategyRequest,
  OccupationWithdrawRequest,
  OccupationWithdrawResponse,
} from './shared'

/** Occupations (slice 070): list, detail, tribute policy, haul, withdrawal, revolt and garrison strategy. */
export class OccupationEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  list(token: string): Promise<OccupationListResponse> {
    return this.fetcher.get('/occupation', { token })
  }

  get(token: string, { occupation_id }: { occupation_id: string }): Promise<OccupationResponse> {
    return this.fetcher.get(`/occupation/${encodeURIComponent(occupation_id)}`, { token })
  }

  setPolicy(token: string, { occupation_id, ...body }: OccupationPolicyRequest & { occupation_id: string }): Promise<OccupationResponse> {
    return this.fetcher.post(`/occupation/${encodeURIComponent(occupation_id)}/policy`, { token, body })
  }

  setStrategy(token: string, { occupation_id, ...body }: OccupationStrategyRequest & { occupation_id: string }): Promise<OccupationResponse> {
    return this.fetcher.post(`/occupation/${encodeURIComponent(occupation_id)}/strategy`, { token, body })
  }

  haul(token: string, { occupation_id, ...body }: OccupationHaulRequest & { occupation_id: string }): Promise<OccupationHaulResponse> {
    return this.fetcher.post(`/occupation/${encodeURIComponent(occupation_id)}/haul`, { token, body })
  }

  withdraw(token: string, { occupation_id, ...body }: OccupationWithdrawRequest & { occupation_id: string }): Promise<OccupationWithdrawResponse> {
    return this.fetcher.post(`/occupation/${encodeURIComponent(occupation_id)}/withdraw`, { token, body })
  }

  revolt(token: string, { occupation_id, ...body }: OccupationRevoltRequest & { occupation_id: string }): Promise<OccupationRevoltResponse> {
    return this.fetcher.post(`/occupation/${encodeURIComponent(occupation_id)}/revolt`, { token, body })
  }
}

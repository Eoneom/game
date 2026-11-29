import { Fetcher } from '../../fetcher'
import {
  TerraformCancelResponse,
  TerraformCityResponse,
  TerraformCityStartRequest,
  TerraformOrderResponse,
  TerraformOutpostOrderRequest,
  TerraformOutpostResponse,
} from './shared'

/** Terraforming (slice 060): city projects and outpost improvements by convoy. */
export class TerraformEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  getCity(token: string, { city_id }: { city_id: string }): Promise<TerraformCityResponse> {
    return this.fetcher.get(`/city/${encodeURIComponent(city_id)}/terraform`, { token })
  }

  startCity(token: string, { city_id, ...body }: TerraformCityStartRequest): Promise<TerraformCityResponse> {
    return this.fetcher.post(`/city/${encodeURIComponent(city_id)}/terraform`, {
      token,
      body,
    })
  }

  cancelCity(token: string, { city_id }: { city_id: string }): Promise<TerraformCancelResponse> {
    return this.fetcher.delete(`/city/${encodeURIComponent(city_id)}/terraform`, { token })
  }

  getOutpost(token: string, { outpost_id }: { outpost_id: string }): Promise<TerraformOutpostResponse> {
    return this.fetcher.get(`/outpost/${encodeURIComponent(outpost_id)}/terraform`, { token })
  }

  orderOutpost(token: string, { outpost_id, ...body }: TerraformOutpostOrderRequest): Promise<TerraformOrderResponse> {
    return this.fetcher.post(`/outpost/${encodeURIComponent(outpost_id)}/terraform`, {
      token,
      body,
    })
  }

  cancelOutpost(token: string, { outpost_id }: { outpost_id: string }): Promise<TerraformCancelResponse> {
    return this.fetcher.delete(`/outpost/${encodeURIComponent(outpost_id)}/terraform`, { token })
  }

  resumeOutpost(token: string, { outpost_id }: { outpost_id: string }): Promise<TerraformOutpostResponse> {
    return this.fetcher.post(`/outpost/${encodeURIComponent(outpost_id)}/terraform/resume`, { token })
  }
}

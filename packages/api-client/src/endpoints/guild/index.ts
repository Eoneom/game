import { Fetcher } from '../../fetcher'
import type { BuildingCode } from '@server-core/building/constant/code'
import type { GuildCode } from '@server-core/guild/constant/code'
import { Coordinates } from '../shared/coordinates'
import {
  GuildActionResponse,
  GuildBoardResponse,
  GuildConvertible,
  GuildJobResponse,
  GuildOverviewResponse,
  GuildPostJobRequest,
} from './shared'

/** Guilds (slice 056): membership, boost, the board and the exclusive actions. */
export class GuildEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  overview(token: string): Promise<GuildOverviewResponse> {
    return this.fetcher.get('/guild', { token })
  }

  join(token: string, body: { guild_code: GuildCode }): Promise<GuildOverviewResponse> {
    return this.fetcher.post('/guild/join', { token, body })
  }

  leave(token: string): Promise<GuildOverviewResponse> {
    return this.fetcher.post('/guild/leave', { token })
  }

  boost(token: string, body: { steps: number, city_id: string }): Promise<GuildOverviewResponse> {
    return this.fetcher.post('/guild/boost', { token, body })
  }

  board(token: string, { guild_code }: { guild_code: GuildCode }): Promise<GuildBoardResponse> {
    return this.fetcher.get(`/guild/board/${encodeURIComponent(guild_code)}`, { token })
  }

  post(token: string, { guild_code, ...body }: GuildPostJobRequest & { guild_code: GuildCode }): Promise<GuildJobResponse> {
    return this.fetcher.post(`/guild/board/${encodeURIComponent(guild_code)}/job`, { token, body })
  }

  take(token: string, { job_id, city_id }: { job_id: string, city_id?: string }): Promise<GuildJobResponse> {
    return this.fetcher.post(`/guild/job/${encodeURIComponent(job_id)}/take`, { token, body: { city_id } })
  }

  abandon(token: string, { job_id }: { job_id: string }): Promise<GuildJobResponse> {
    return this.fetcher.post(`/guild/job/${encodeURIComponent(job_id)}/abandon`, { token })
  }

  cancel(token: string, { job_id }: { job_id: string }): Promise<GuildJobResponse> {
    return this.fetcher.post(`/guild/job/${encodeURIComponent(job_id)}/cancel`, { token })
  }

  deliver(token: string, { job_id }: { job_id: string }): Promise<GuildJobResponse> {
    return this.fetcher.post(`/guild/job/${encodeURIComponent(job_id)}/deliver`, { token })
  }

  convert(token: string, body: { city_id: string, from: GuildConvertible, to: GuildConvertible, amount: number }): Promise<GuildActionResponse> {
    return this.fetcher.post('/guild/house/convert', { token, body })
  }

  raise(token: string, body: { city_id: string, building_code: BuildingCode }): Promise<GuildActionResponse> {
    return this.fetcher.post('/guild/raise', { token, body })
  }

  road(token: string, body: { city_id: string, destination: Coordinates }): Promise<GuildActionResponse> {
    return this.fetcher.post('/guild/road', { token, body })
  }

  mapper(token: string, body: { city_id: string }): Promise<GuildActionResponse> {
    return this.fetcher.post('/guild/mapper', { token, body })
  }
}

import { Fetcher } from '../../fetcher'
import {
  TroopMovementHaltRequest,
  TroopMovementHaltResponse,
  TroopMovementRedirectRequest,
  TroopMovementRedirectResponse,
} from './movement/control'
import {
  TroopPostAmbushRequest,
  TroopPostAmbushResponse,
  TroopPostResumeRequest,
  TroopPostAdvanceRequest,
  TroopPostExtendRequest,
  TroopPostExtendResponse,
  TroopPostListResponse,
  TroopPostMovementResponse,
  TroopPostReturnRequest,
} from './post'
import {
  TroopCancelRequest,
  TroopCancelResponse
} from './cancel'
import type {
  TroopDisbandRequest,
  TroopDisbandResponse,
  TroopUpkeepResponse,
} from './upkeep'
import { TroopListCityRequest } from './list/city'
import { TroopListMovementResponse } from './movement/list'
import {
  TroopRecruitRequest,
  TroopRecruitResponse
} from './recruit'
import { TroopListOutpostRequest } from './list/outpost'
import { TroopListResponse } from './list/shared'
import {
  TroopGetMovementRequest,
  TroopGetMovementResponse
} from './movement/get'
import {
  TroopMovementEstimateRequest,
  TroopMovementEstimateResponse
} from './movement/estimate'
import {
  TroopMovementCreateResponse,
  TroopMovementCreateRequest
} from './movement/create'
import {
  TroopGetRequest,
  TroopGetResponse
} from './get'
import { TroopMovementCapacityResponse } from './movement/capacity'
import { TroopListIncomingMovementResponse } from './movement/incoming'
import {
  TroopCancelQueuedRequest,
  TroopCancelQueuedResponse
} from './cancel-queued'
import {
  TroopReorderQueueRequest,
  TroopReorderQueueResponse
} from './reorder-queue'
import {
  TroopReinforcementAbroadResponse,
  TroopReinforcementListRequest,
  TroopReinforcementListResponse
} from './reinforcement/list'

export class TroopEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  public async recruit(token: string, body: TroopRecruitRequest): Promise<TroopRecruitResponse> {
    return this.fetcher.put('/troop/recruit', {
      body,
      token
    })
  }

  public async listCity(token: string, { city_id }: TroopListCityRequest): Promise<TroopListResponse> {
    return this.fetcher.get(`/city/${city_id}/troop`, { token })
  }

  public async listOutpost(token: string, { outpost_id }: TroopListOutpostRequest): Promise<TroopListResponse> {
    return this.fetcher.get(`/outpost/${outpost_id}/troop`, { token })
  }

  public async get(token: string, { troop_id }: TroopGetRequest): Promise<TroopGetResponse> {
    return this.fetcher.get(`/troop/${troop_id}`, { token })
  }

  public async createMovement(token: string, body: TroopMovementCreateRequest): Promise<TroopMovementCreateResponse> {
    return this.fetcher.post('/troop/movement', {
      token,
      body
    })
  }

  public async listMovement(token: string): Promise<TroopListMovementResponse> {
    return this.fetcher.get('/troop/movement', { token })
  }

  public async getMovementCapacity(token: string): Promise<TroopMovementCapacityResponse> {
    return this.fetcher.get('/troop/movement/capacity', { token })
  }

  public async listIncomingMovement(token: string): Promise<TroopListIncomingMovementResponse> {
    return this.fetcher.get('/troop/movement/incoming', { token })
  }

  public async getMovement(token: string, { movement_id }: TroopGetMovementRequest): Promise<TroopGetMovementResponse> {
    return this.fetcher.get(`/troop/movement/${movement_id}`, { token })
  }

  /** « Halte » (slice 068 §3). */
  public async haltMovement(token: string, { movement_id }: TroopMovementHaltRequest): Promise<TroopMovementHaltResponse> {
    return this.fetcher.post(`/troop/movement/${movement_id}/halt`, {
      body: {},
      token
    })
  }

  /** « Modifier » (slice 068 §5). */
  public async redirectMovement(token: string, { movement_id, ...body }: TroopMovementRedirectRequest): Promise<TroopMovementRedirectResponse> {
    return this.fetcher.post(`/troop/movement/${movement_id}/redirect`, {
      body,
      token
    })
  }

  public async estimateMovement(token: string, body: TroopMovementEstimateRequest): Promise<TroopMovementEstimateResponse> {
    return this.fetcher.post('/troop/movement/estimate', {
      token,
      body
    })
  }

  /** The Player's troop upkeep (slice 077). */
  public async upkeep(token: string): Promise<TroopUpkeepResponse> {
    return this.fetcher.get('/troop/upkeep', { token })
  }

  /** « Démobiliser » (slice 077 §3.4). */
  public async disband(token: string, body: TroopDisbandRequest): Promise<TroopDisbandResponse> {
    return this.fetcher.post('/troop/disband', {
      body,
      token
    })
  }

  public async cancel(token: string, body: TroopCancelRequest): Promise<TroopCancelResponse> {
    return this.fetcher.put('/troop/cancel', {
      body,
      token
    })
  }

  public async cancelQueued(token: string, body: TroopCancelQueuedRequest): Promise<TroopCancelQueuedResponse> {
    return this.fetcher.put('/troop/queue/cancel', {
      body,
      token
    })
  }

  /** Reorders the waiting recruitment batches (slice 009 « Reordering »). */
  public async reorderQueue(token: string, body: TroopReorderQueueRequest): Promise<TroopReorderQueueResponse> {
    return this.fetcher.put('/troop/queue/order', {
      body,
      token
    })
  }

  /** Allied troops stationed in one of the caller's cities (slice 033). */
  public async listReinforcement(token: string, { city_id }: TroopReinforcementListRequest): Promise<TroopReinforcementListResponse> {
    return this.fetcher.get('/troop/reinforcement', {
      token,
      searchParams: { city_id }
    })
  }

  /** The player's field posts (slices 064 / 068). */
  public async listPosts(token: string): Promise<TroopPostListResponse> {
    return this.fetcher.get('/troop/post', { token })
  }

  public async advancePost(token: string, { post_id, ...body }: TroopPostAdvanceRequest): Promise<TroopPostMovementResponse> {
    return this.fetcher.post(`/troop/post/${post_id}/advance`, {
      body,
      token
    })
  }

  public async returnPost(token: string, { post_id, ...body }: TroopPostReturnRequest): Promise<TroopPostMovementResponse> {
    return this.fetcher.post(`/troop/post/${post_id}/return`, {
      body,
      token
    })
  }

  public async extendPost(token: string, { post_id }: TroopPostExtendRequest): Promise<TroopPostExtendResponse> {
    return this.fetcher.post(`/troop/post/${post_id}/extend`, {
      body: {},
      token
    })
  }

  /** « Reprendre » (slice 068 §4.3). */
  public async resumePost(token: string, { post_id }: TroopPostResumeRequest): Promise<TroopPostMovementResponse> {
    return this.fetcher.post(`/troop/post/${post_id}/resume`, {
      body: {},
      token
    })
  }

  /** « Embuscade » on or off (slice 068 §7.1). */
  public async setPostAmbush(token: string, { post_id, ...body }: TroopPostAmbushRequest): Promise<TroopPostAmbushResponse> {
    return this.fetcher.post(`/troop/post/${post_id}/ambush`, {
      body,
      token
    })
  }

  /** The caller's troops stationed in allied cities (slice 033). */
  public async listReinforcementAbroad(token: string): Promise<TroopReinforcementAbroadResponse> {
    return this.fetcher.get('/troop/reinforcement/abroad', { token })
  }
}

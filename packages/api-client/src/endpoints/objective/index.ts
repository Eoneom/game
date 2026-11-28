import { Fetcher } from '../../fetcher'
import { ObjectiveOverviewResponse } from './overview'
import {
  OwnAchievementListResponse,
  PlayerAchievementListRequest,
  PlayerAchievementListResponse,
  PlayerSetTitleRequest,
  PlayerSetTitleResponse
} from './achievement'
import {
  ObjectiveClaimAllRequest,
  ObjectiveClaimAllResponse,
  ObjectiveClaimRequest,
  ObjectiveClaimResponse,
  ObjectiveRerollRequest,
  ObjectiveRerollResponse,
  ObjectiveSkipRequest,
  ObjectiveSkipResponse
} from './claim'

/** Objectives, achievements and titles (slice 052). */
export class ObjectiveEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  overview(token: string): Promise<ObjectiveOverviewResponse> {
    return this.fetcher.get('/objective', { token })
  }

  ownAchievements(token: string): Promise<OwnAchievementListResponse> {
    return this.fetcher.get('/objective/achievement', { token })
  }

  playerAchievements(token: string, { player_id }: PlayerAchievementListRequest): Promise<PlayerAchievementListResponse> {
    return this.fetcher.get(`/player/${encodeURIComponent(player_id)}/achievement`, { token })
  }

  claim(token: string, body: ObjectiveClaimRequest): Promise<ObjectiveClaimResponse> {
    return this.fetcher.post('/objective/claim', { token, body })
  }

  claimAll(token: string, body: ObjectiveClaimAllRequest): Promise<ObjectiveClaimAllResponse> {
    return this.fetcher.post('/objective/claim-all', { token, body })
  }

  skip(token: string, body: ObjectiveSkipRequest): Promise<ObjectiveSkipResponse> {
    return this.fetcher.post('/objective/skip', { token, body })
  }

  reroll(token: string, body: ObjectiveRerollRequest): Promise<ObjectiveRerollResponse> {
    return this.fetcher.post('/objective/task/reroll', { token, body })
  }

  setTitle(token: string, body: PlayerSetTitleRequest): Promise<PlayerSetTitleResponse> {
    return this.fetcher.put('/player/title', { token, body })
  }
}

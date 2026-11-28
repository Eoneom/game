import type { PlayerAchievementView } from '@server-core/player/achievement'
import { GenericResponse } from '../../response'
import type { AchievementCode } from '@server-core/objective/constant/achievement'
import { OwnAchievementView } from './shared'

/** `GET /objective/achievement` (slice 052): the owner's view, private codes and progress included. */
export interface OwnAchievementListDataResponse {
  title_code: AchievementCode | null
  achievements: OwnAchievementView[]
}

export type OwnAchievementListResponse = GenericResponse<OwnAchievementListDataResponse>

export interface PlayerAchievementListRequest {
  player_id: string
}

/** `GET /player/:player_id/achievement` (slice 052 contract for slice 054): public codes only, newest first. */
export interface PlayerAchievementListDataResponse {
  player_id: string
  title_code: AchievementCode | null
  achievements: PlayerAchievementView[]
}

export type PlayerAchievementListResponse = GenericResponse<PlayerAchievementListDataResponse>

export interface PlayerSetTitleRequest {
  achievement_code: AchievementCode | null
}

export type PlayerSetTitleResponse = GenericResponse<{ title_code: AchievementCode | null }>

import { TroopCode } from '@server-core/troop/constant/code'
import { GenericResponse } from '../../../response'
import { Requirement } from '../../shared/requirement'
import type { GuildExclusiveInfo } from '../../shared/guild-exclusive'

export interface TroopRecruitQueueEntry {
  id: string
  troop_code: TroopCode
  count: number
}

export interface TroopListDataResponse {
  troops: {
    id: string
    code: TroopCode
    count: number
    /** Carriers held by open exchange orders of the city ("réservés pour la bourse", slice 035); 0 elsewhere. */
    exchange_reserved: number
    /** Carriers assigned to resource routes leaving from here while home (« dont N sur une route », slice 061). */
    route_reserved: number
    ongoing_recruitment?: {
      finish_at: number
      remaining_count: number
      duration_per_unit: number
      started_at: number
    }
    /** Per-unit cost (same as `GET /troop/:troop_id`). */
    cost: {
      plastic: number
      mushroom: number
      plasma: number
      duration: number
    }
    requirement: Requirement
    /** Slice 077: mushroom per game hour per unit here (« Entretien : 25/h par unité »). */
    upkeep_per_hour: number
    /** Slice 056: guild exclusives only. */
    guild?: GuildExclusiveInfo
  }[]
  /** Waiting recruitment batches of the city in queue order (oldest first unless reordered; empty for outposts). */
  recruit_queue: TroopRecruitQueueEntry[]
  /** Waiting slots in the city: `TROOP_RECRUIT_QUEUE_LIMIT` once its command center is built, otherwise 0. */
  recruit_queue_limit: number
}

export type TroopListResponse = GenericResponse<TroopListDataResponse>

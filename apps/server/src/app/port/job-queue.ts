import type { DefenseCode } from '#core/defense/constant/code'
import type { WorldEventStatus } from '#core/world-event/constant/code'

export type PendingBuildingUpgrade = {
  player_id: string
  city_id: string
  building_id: string
  level: number
  execute_at: number
  /** Real start of the upgrade (ms), stored with the job so progress stays stable when durations change. */
  started_at?: number
  job_id: string
}

export type PendingTechnologyResearch = {
  player_id: string
  city_id: string
  technology_id: string
  level: number
  execute_at: number
  /** Real start of the research (ms), stored with the job so progress stays stable when durations change. */
  started_at?: number
  job_id: string
}

export type TroopRecruitProgressJobData = {
  player_id: string
  city_id: string
  troop_id: string
  remaining_count: number
  finish_at: number
  started_at: number
  last_progress: number
  /** Slice 078: the batch's ordered count, carried unchanged; absent on jobs scheduled before the slice. */
  total_count?: number
}

export type PendingTroopRecruitProgress = TroopRecruitProgressJobData & {
  execute_at: number
  job_id: string
}

/** Same progression as troop recruitment, keyed by city (slice 029). */
export type DefenseBuildProgressJobData = {
  player_id: string
  city_id: string
  defense_code: DefenseCode
  remaining_count: number
  finish_at: number
  started_at: number
  last_progress: number
  /** Slice 078: the batch's ordered count, carried unchanged; absent on jobs scheduled before the slice. */
  total_count?: number
}

export type PendingDefenseBuildProgress = DefenseBuildProgressJobData & {
  execute_at: number
  job_id: string
}

export type PendingTroopMovementFinish = {
  player_id: string
  movement_id: string
  execute_at: number
  job_id: string
}

export type PendingCityResourcesGather = {
  execute_at: number
  job_id: string
}

export type PendingOutpostResourcesGather = {
  execute_at: number
  job_id: string
}

export type PendingReportCleanup = {
  execute_at: number
  job_id: string
}

export type PendingChatCleanup = {
  execute_at: number
  job_id: string
}

export type PendingRankingCompute = {
  execute_at: number
  job_id: string
}

export type PendingExchangeOrderExpire = {
  execute_at: number
  job_id: string
}

export type SystemPlayerTickJobData = {
  tick_index: number
}

export type PendingSystemPlayerTick = SystemPlayerTickJobData & {
  execute_at: number
  job_id: string
}

/** Relic jobs (slice 050), one queue per kind; each is idempotent and checks the copy's state under lock. */
export type RelicJobData =
  | { kind: 'rebuild-finish', copy_id: string }
  | { kind: 'study-finish', study_id: string }
  | { kind: 'effect-end', effect_id: string }
  | { kind: 'world-trigger', copy_id: string, power_id: string, player_id: string }
  | { kind: 'transfer-arrive', copy_id: string }

/** Terraforming jobs (slice 060): `terraform.project-finish`, `terraform.work-finish`; each re-reads its row. */
export type TerraformJobData =
  | { kind: 'project-finish', project_id: string }
  | { kind: 'work-finish', work_id: string }

export interface JobQueue {
  start(): Promise<void>
  stop(): Promise<void>

  scheduleBuildingUpgradeFinish(args: {
    player_id: string
    city_id: string
    building_id: string
    level: number
    execute_at: number
    started_at?: number
  }): Promise<string | null>

  /** Daily purge of expired sessions (slice 062, queue `auth.session.purge`), self-rescheduling; ensured at boot. */
  scheduleSessionPurge(args: { execute_at: number }): Promise<string | null>
  ensureSessionPurgeScheduled(args: { execute_at: number }): Promise<string | null>
  /** Readiness probe (slice 062): pg-boss started and its schema reachable. */
  isReady(): Promise<boolean>

  cancelBuildingUpgradeFinish(args: { city_id: string }): Promise<void>

  getPendingBuildingUpgrade(args: { city_id: string }): Promise<PendingBuildingUpgrade | null>

  scheduleTechnologyResearchFinish(args: {
    player_id: string
    city_id: string
    technology_id: string
    level: number
    execute_at: number
    started_at?: number
  }): Promise<string | null>

  cancelTechnologyResearchFinish(args: { player_id: string }): Promise<void>

  getPendingTechnologyResearch(args: { player_id: string }): Promise<PendingTechnologyResearch | null>

  scheduleTroopRecruitProgress(args: TroopRecruitProgressJobData & {
    execute_at: number
  }): Promise<string | null>

  cancelTroopRecruitProgress(args: { city_id: string }): Promise<void>

  getPendingTroopRecruitProgress(args: { city_id: string }): Promise<PendingTroopRecruitProgress | null>

  scheduleDefenseBuildProgress(args: DefenseBuildProgressJobData & {
    execute_at: number
  }): Promise<string | null>

  cancelDefenseBuildProgress(args: { city_id: string }): Promise<void>

  getPendingDefenseBuildProgress(args: { city_id: string }): Promise<PendingDefenseBuildProgress | null>

  scheduleTroopMovementFinish(args: {
    player_id: string
    movement_id: string
    execute_at: number
  }): Promise<string | null>

  cancelTroopMovementFinish(args: { movement_id: string }): Promise<void>

  getPendingTroopMovementFinish(args: { movement_id: string }): Promise<PendingTroopMovementFinish | null>

  scheduleCityResourcesGather(args: {
    execute_at: number
  }): Promise<string | null>

  getPendingCityResourcesGather(): Promise<PendingCityResourcesGather | null>

  ensureCityResourcesGatherScheduled(args: {
    execute_at: number
  }): Promise<string | null>

  scheduleOutpostResourcesGather(args: {
    execute_at: number
  }): Promise<string | null>

  getPendingOutpostResourcesGather(): Promise<PendingOutpostResourcesGather | null>

  ensureOutpostResourcesGatherScheduled(args: {
    execute_at: number
  }): Promise<string | null>

  scheduleReportCleanup(args: {
    execute_at: number
  }): Promise<string | null>

  getPendingReportCleanup(): Promise<PendingReportCleanup | null>

  ensureReportCleanupScheduled(args: {
    execute_at: number
  }): Promise<string | null>

  scheduleChatCleanup(args: {
    execute_at: number
  }): Promise<string | null>

  getPendingChatCleanup(): Promise<PendingChatCleanup | null>

  ensureChatCleanupScheduled(args: {
    execute_at: number
  }): Promise<string | null>

  scheduleRankingCompute(args: {
    execute_at: number
  }): Promise<string | null>

  getPendingRankingCompute(): Promise<PendingRankingCompute | null>

  ensureRankingComputeScheduled(args: {
    execute_at: number
  }): Promise<string | null>

  /** Admin objective recompute of every human player (slice 052, queue `objective.recompute`). */
  scheduleObjectiveRecompute(args: {
    rebuild_counters: boolean
    execute_at: number
  }): Promise<string | null>

  /** Battle record backfill (slice 054), ensured at boot until it is done. */
  ensureBattleRecordBackfillScheduled(args: {
    execute_at: number
  }): Promise<string | null>

  scheduleExchangeOrderExpire(args: {
    execute_at: number
  }): Promise<string | null>

  getPendingExchangeOrderExpire(): Promise<PendingExchangeOrderExpire | null>

  ensureExchangeOrderExpireScheduled(args: {
    execute_at: number
  }): Promise<string | null>

  scheduleSystemPlayerTick(args: {
    execute_at: number
    tick_index: number
  }): Promise<string | null>

  getPendingSystemPlayerTick(): Promise<PendingSystemPlayerTick | null>

  ensureSystemPlayerTickScheduled(args: {
    execute_at: number
    tick_index: number
  }): Promise<string | null>

  /** Public site maintenance (slice 049, queue `world.sites.maintain`), every 30 min. */
  scheduleSiteMaintain(args: {
    execute_at: number
  }): Promise<string | null>

  ensureSiteMaintainScheduled(args: {
    execute_at: number
  }): Promise<string | null>

  /** Timeout of a pending site event (slice 049, queue `expedition.event-expire`). */
  scheduleSiteEventExpire(args: {
    site_event_id: string
    execute_at: number
  }): Promise<string | null>

  /** End of a field post's stay (slices 064 / 068, queue `field-post.expire`). */
  scheduleFieldPostExpire(args: {
    post_id: string
    execute_at: number
  }): Promise<string | null>

  /** A passage alert at its entry time (slice 065, stately queue `territory.passage`, one per movement and owner). */
  scheduleTerritoryPassage(args: {
    movement_id: string
    owner_player_id: string
    execute_at: number
  }): Promise<string | null>

  /** A field encounter at the movement's entry time (slice 068, stately queue `field.encounter`, one per movement and cell). */
  scheduleFieldEncounter(args: {
    movement_id: string
    x: number
    y: number
    execute_at: number
  }): Promise<string | null>

  /** `relic.rebuild-finish`, `relic.study-finish`, `relic.effect-end`, `relic.world-trigger`, `relic.transfer-arrive`. */
  scheduleRelicJob(args: RelicJobData & { execute_at: number }): Promise<string | null>

  /** End of a city project or an outpost work (slice 060). */
  scheduleTerraformJob(args: TerraformJobData & { execute_at: number }): Promise<string | null>

  /** Occupation sweep (slice 070, queue `occupation.tick`), every 10 game minutes, self-rescheduling; ensured at boot. */
  scheduleOccupationTick(args: { execute_at: number }): Promise<string | null>
  ensureOccupationTickScheduled(args: { execute_at: number }): Promise<string | null>

  /** Troop upkeep (slice 077, queue `troop.upkeep`), every game minute, self-rescheduling; ensured at boot. */
  scheduleTroopUpkeep(args: { execute_at: number }): Promise<string | null>
  ensureTroopUpkeepScheduled(args: { execute_at: number }): Promise<string | null>

  /** Guild board sweep (slice 056, queue `guild.tick`), self-rescheduling; ensured at boot. */
  scheduleGuildTick(args: { execute_at: number }): Promise<string | null>
  ensureGuildTickScheduled(args: { execute_at: number }): Promise<string | null>
  /** Daily boost fade at 04:00 Europe/Paris (queue `guild.boost-fade`), self-rescheduling; ensured at boot. */
  scheduleGuildBoostFade(args: { execute_at: number }): Promise<string | null>
  ensureGuildBoostFadeScheduled(args: { execute_at: number }): Promise<string | null>

  /** Resource route departures (slice 061, queue `route.check`), self-rescheduling; ensured at boot. */
  scheduleRouteCheck(args: { execute_at: number }): Promise<string | null>
  ensureRouteCheckScheduled(args: { execute_at: number }): Promise<string | null>
  /** Time of the next `route.check`, `null` when none is planned. */
  getPendingRouteCheck(): Promise<number | null>

  /** World event scheduler (slice 053, queue `world-event.tick`), self-rescheduling; ensured at boot. */
  scheduleWorldEventTick(args: { execute_at: number }): Promise<string | null>

  ensureWorldEventTickScheduled(args: { execute_at: number }): Promise<string | null>

  /** One exact transition of a world event (queue `world-event.transition`). */
  scheduleWorldEventTransition(args: { world_event_id: string, to: WorldEventStatus, execute_at: number }): Promise<string | null>

  /** Spawn of one horde wave (queue `world-event.horde.wave`). */
  scheduleHordeWave(args: { world_event_id: string, wave: number, execute_at: number }): Promise<string | null>

  scheduleCombatRoundAdvance(args: {
    battle_id: string
    round: number
    execute_at: number
  }): Promise<string | null>
}

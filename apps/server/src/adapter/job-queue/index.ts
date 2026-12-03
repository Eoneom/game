export {
  BUILDING_UPGRADE_FINISH_QUEUE,
  type BuildingUpgradeFinishJobData
} from '#adapter/job-queue/building/finish-upgrade'

export {
  TECHNOLOGY_RESEARCH_FINISH_QUEUE,
  type TechnologyResearchFinishJobData
} from '#adapter/job-queue/technology/finish-research'

export {
  TROOP_RECRUIT_PROGRESS_QUEUE,
  type TroopRecruitProgressJobData
} from '#adapter/job-queue/troop/recruit'

export {
  DEFENSE_BUILD_PROGRESS_QUEUE,
  type DefenseBuildProgressJobData
} from '#adapter/job-queue/defense/build'

export {
  TROOP_MOVEMENT_FINISH_QUEUE,
  type TroopMovementFinishJobData
} from '#adapter/job-queue/troop/finish-movement'

export {
  CITY_RESOURCES_GATHER_QUEUE,
  CITY_RESOURCES_GATHER_SINGLETON_KEY,
  type CityResourcesGatherJobData
} from '#adapter/job-queue/city/gather'

export {
  OUTPOST_RESOURCES_GATHER_QUEUE,
  OUTPOST_RESOURCES_GATHER_SINGLETON_KEY,
  type OutpostResourcesGatherJobData
} from '#adapter/job-queue/outpost/gather'

export {
  REPORT_CLEANUP_QUEUE,
  REPORT_CLEANUP_SINGLETON_KEY,
  type ReportCleanupJobData
} from '#adapter/job-queue/communication/cleanup-old-read-reports'

export {
  CHAT_CLEANUP_QUEUE,
  type ChatCleanupJobData
} from '#adapter/job-queue/communication/cleanup-chat'

export {
  RANKING_COMPUTE_QUEUE,
  type RankingComputeJobData
} from '#adapter/job-queue/ranking/compute'

export {
  EXCHANGE_ORDER_EXPIRE_QUEUE,
  type ExchangeOrderExpireJobData
} from '#adapter/job-queue/exchange/expire'

export {
  SYSTEM_PLAYER_TICK_QUEUE,
  SYSTEM_PLAYER_TICK_SINGLETON_KEY,
  type SystemPlayerTickJobData
} from '#adapter/job-queue/player/system-tick'

export {
  BATTLE_RECORD_BACKFILL_QUEUE,
  type BattleRecordBackfillJobData
} from '#adapter/job-queue/player/battle-record-backfill'

export {
  OBJECTIVE_RECOMPUTE_QUEUE,
  type ObjectiveRecomputeJobData
} from '#adapter/job-queue/objective/recompute'

export {
  COMBAT_ROUND_ADVANCE_QUEUE,
  type CombatRoundAdvanceJobData,
} from '#adapter/job-queue/combat/advance-round'

export {
  SITE_MAINTAIN_QUEUE,
  type SiteMaintainJobData,
} from '#adapter/job-queue/exploration/site-maintain'

export {
  SITE_EVENT_EXPIRE_QUEUE,
  type SiteEventExpireJobData,
} from '#adapter/job-queue/exploration/event-expire'

export {
  FIELD_POST_EXPIRE_QUEUE,
  type FieldPostExpireJobData,
} from '#adapter/job-queue/troop/field-post-expire'

export {
  FIELD_ENCOUNTER_QUEUE,
  type FieldEncounterJobData,
} from '#adapter/job-queue/troop/encounter'

export {
  TERRITORY_PASSAGE_QUEUE,
  type TerritoryPassageJobData,
} from '#adapter/job-queue/territory/passage'

export { RELIC_JOB_QUEUES } from '#adapter/job-queue/relic/jobs'
export { TERRAFORM_JOB_QUEUES } from '#adapter/job-queue/terraform/jobs'

export {
  WORLD_EVENT_HORDE_WAVE_QUEUE,
  WORLD_EVENT_TICK_QUEUE,
  WORLD_EVENT_TRANSITION_QUEUE,
  type WorldEventHordeWaveJobData,
  type WorldEventTickJobData,
  type WorldEventTransitionJobData,
} from '#adapter/job-queue/world-event/jobs'

export {
  JobQueue,
  createJobQueue
} from '#adapter/job-queue/job-queue'

export type {
  PendingBuildingUpgrade,
  PendingTechnologyResearch,
  PendingTroopRecruitProgress,
  PendingTroopMovementFinish,
  PendingCityResourcesGather,
  PendingOutpostResourcesGather,
  PendingReportCleanup,
  PendingSystemPlayerTick
} from '#app/port/job-queue'

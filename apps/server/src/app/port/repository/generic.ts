import { AuthRepository } from '#app/port/repository/auth'
import { BuildingRepository } from '#app/port/repository/building'
import { BuildingUpgradeQueueRepository } from '#app/port/repository/building-upgrade-queue'
import { TechnologyResearchQueueRepository } from '#app/port/repository/technology-research-queue'
import { CityRepository } from '#app/port/repository/city'
import { PlayerRepository } from '#app/port/repository/player'
import { TechnologyRepository } from '#app/port/repository/technology'
import { CellRepository } from '#app/port/repository/cell'
import { BaseEntity } from '#core/type/base/entity'
import { TroopRepository } from '#app/port/repository/troop'
import { MapKnowledgeRepository } from '#app/port/repository/map-knowledge'
import { FieldPostRepository } from '#app/port/repository/field-post'
import { MovementRepository } from '#app/port/repository/movement'
import { ReportRepository } from '#app/port/repository/report'
import { OutpostRepository } from '#app/port/repository/outpost'
import { ResourceStockRepository } from '#app/port/repository/resource-stock'
import { BattleRepository } from '#app/port/battle-repository'
import { SystemPlayerMemoryRepository } from '#app/port/repository/system-player-memory'
import { TroopRecruitQueueRepository } from '#app/port/repository/troop-recruit-queue'
import { DefenseRepository } from '#app/port/repository/defense'
import { DefenseBuildQueueRepository } from '#app/port/repository/defense-build-queue'
import { MailRepository } from '#app/port/repository/mail'
import { ChatMessageRepository } from '#app/port/repository/chat-message'
import { PlayerBlockRepository } from '#app/port/repository/player-block'
import { AbuseReportRepository } from '#app/port/repository/abuse-report'
import { AllianceRepository } from '#app/port/repository/alliance'
import { RankingRepository } from '#app/port/repository/ranking'
import { ExchangeRepository } from '#app/port/repository/exchange'
import { CellWreckageRepository } from '#app/port/repository/cell-wreckage'
import { WreckageKnowledgeRepository } from '#app/port/repository/wreckage-knowledge'
import { PlayerBattleRecordRepository } from '#app/port/repository/player-battle-record'
import { DataBackfillRepository } from '#app/port/repository/data-backfill'
import { PlayerCounterRepository } from '#app/port/repository/player-counter'
import { PlayerObjectiveRepository } from '#app/port/repository/player-objective'
import { PlayerAchievementRepository } from '#app/port/repository/player-achievement'
import { SiteRepository } from '#app/port/repository/site'
import { SiteEventRepository } from '#app/port/repository/site-event'
import { JournalRepository } from '#app/port/repository/journal'
import { RelicRepository } from '#app/port/repository/relic'
import { WorldEventRepository } from '#app/port/repository/world-event'
import { WorldRepository } from '#app/port/repository/world'
import { GuildRepository } from '#app/port/repository/guild'
import { ResourceRouteRepository } from '#app/port/repository/resource-route'
import { TerraformRepository } from '#app/port/repository/terraform'
import { BugReportRepository } from '#app/port/repository/bug-report'
import { OnboardingRepository } from '#app/port/repository/onboarding'
import { TerritoryRepository } from '#app/port/repository/territory'
import { OccupationRepository } from '#app/port/repository/occupation'
import { PlayerUpkeepRepository } from '#app/port/repository/player-upkeep'

export interface GenericRepository<Entity extends BaseEntity> {
  create(entity: Entity | Omit<Entity, 'id'>): Promise<string>
  updateOne(entity: Entity, options?: { upsert: boolean }): Promise<void>
  delete(id: string): Promise<void>
}

export interface Repository {
  connect(): Promise<void>
  /** Readiness probe (slice 062): one round trip to the database. */
  ping(): Promise<void>

  auth: AuthRepository
  building: BuildingRepository
  building_upgrade_queue: BuildingUpgradeQueueRepository
  technology_research_queue: TechnologyResearchQueueRepository
  cell: CellRepository
  resource_stock: ResourceStockRepository
  city: CityRepository
  /** Slice 064: per-player map bitmaps, sightings, contacts and report map blocks. */
  map_knowledge: MapKnowledgeRepository
  /** Slices 064 / 068: troops kept on a field cell. */
  field_post: FieldPostRepository
  movement: MovementRepository
  outpost: OutpostRepository
  player: PlayerRepository
  report: ReportRepository
  technology: TechnologyRepository
  troop: TroopRepository
  troop_recruit_queue: TroopRecruitQueueRepository
  defense: DefenseRepository
  defense_build_queue: DefenseBuildQueueRepository
  battle: BattleRepository
  system_player_memory: SystemPlayerMemoryRepository
  mail: MailRepository
  chat_message: ChatMessageRepository
  player_block: PlayerBlockRepository
  abuse_report: AbuseReportRepository
  alliance: AllianceRepository
  ranking: RankingRepository
  exchange: ExchangeRepository
  cell_wreckage: CellWreckageRepository
  wreckage_knowledge: WreckageKnowledgeRepository
  player_battle_record: PlayerBattleRecordRepository
  data_backfill: DataBackfillRepository
  player_counter: PlayerCounterRepository
  player_objective: PlayerObjectiveRepository
  player_achievement: PlayerAchievementRepository
  site: SiteRepository
  site_event: SiteEventRepository
  journal: JournalRepository
  relic: RelicRepository
  world_event: WorldEventRepository
  world: WorldRepository
  guild: GuildRepository
  /** Resource routes (slice 061). */
  resource_route: ResourceRouteRepository
  /** Terraforming projects, outpost orders and reports (slice 060). */
  terraform: TerraformRepository
  /** Bug reports from players (slice 063). */
  bug_report: BugReportRepository
  /** Revealed dock entries and the tutorial state (slice 066). */
  onboarding: OnboardingRepository
  /** Claimed cells, passage reports and rebase reasons (slice 065). */
  territory: TerritoryRepository
  /** Slice 070: occupations, their reports, the militia and the répit of settlements. */
  occupation: OccupationRepository
  /** Slice 077: troop upkeep state, its grouped troop read and the `upkeep` reports. */
  player_upkeep: PlayerUpkeepRepository
}

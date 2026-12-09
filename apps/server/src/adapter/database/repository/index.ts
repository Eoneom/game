import { Factory } from '#app/factory'
import {
  getRootDatabase,
  setRootDatabase
} from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import { Repository } from '#app/port/repository/generic'
import { AuthRepository } from '#app/port/repository/auth'
import { BuildingRepository } from '#app/port/repository/building'
import { BuildingUpgradeQueueRepository } from '#app/port/repository/building-upgrade-queue'
import { TechnologyResearchQueueRepository } from '#app/port/repository/technology-research-queue'
import { BattleRepository } from '#app/port/battle-repository'
import { CityRepository } from '#app/port/repository/city'
import { PlayerRepository } from '#app/port/repository/player'
import { TechnologyRepository } from '#app/port/repository/technology'
import { CellRepository } from '#app/port/repository/cell'
import { TroopRepository } from '#app/port/repository/troop'
import { MapKnowledgeRepository } from '#app/port/repository/map-knowledge'
import { FieldPostRepository } from '#app/port/repository/field-post'
import { MovementRepository } from '#app/port/repository/movement'
import { ReportRepository } from '#app/port/repository/report'
import { OutpostRepository } from '#app/port/repository/outpost'
import { ResourceStockRepository } from '#app/port/repository/resource-stock'
import { PostgresAuthRepository } from '#adapter/database/repository/auth'
import { PostgresBuildingRepository } from '#adapter/database/repository/building'
import { PostgresBuildingUpgradeQueueRepository } from '#adapter/database/repository/building-upgrade-queue'
import { PostgresTechnologyResearchQueueRepository } from '#adapter/database/repository/technology-research-queue'
import { PostgresCellRepository } from '#adapter/database/repository/cell'
import { PostgresCityRepository } from '#adapter/database/repository/city'
import { PostgresMapKnowledgeRepository } from '#adapter/database/repository/map-knowledge'
import { PostgresFieldPostRepository } from '#adapter/database/repository/field-post'
import { PostgresMovementRepository } from '#adapter/database/repository/movement'
import { PostgresOutpostRepository } from '#adapter/database/repository/outpost'
import { PostgresPlayerRepository } from '#adapter/database/repository/player'
import { PostgresReportRepository } from '#adapter/database/repository/report'
import { PostgresResourceStockRepository } from '#adapter/database/repository/resource-stock'
import { PostgresTechnologyRepository } from '#adapter/database/repository/technology'
import { PostgresTroopRepository } from '#adapter/database/repository/troop'
import { PostgresBattleRepository } from '#adapter/database/repository/battle'
import { PostgresSystemPlayerMemoryRepository } from '#adapter/database/repository/system-player-memory'
import { SystemPlayerMemoryRepository } from '#app/port/repository/system-player-memory'
import { TroopRecruitQueueRepository } from '#app/port/repository/troop-recruit-queue'
import { PostgresTroopRecruitQueueRepository } from '#adapter/database/repository/troop-recruit-queue'
import { DefenseRepository } from '#app/port/repository/defense'
import { PostgresDefenseRepository } from '#adapter/database/repository/defense'
import { DefenseBuildQueueRepository } from '#app/port/repository/defense-build-queue'
import { PostgresDefenseBuildQueueRepository } from '#adapter/database/repository/defense-build-queue'
import { MailRepository } from '#app/port/repository/mail'
import { PostgresMailRepository } from '#adapter/database/repository/mail'
import { ChatMessageRepository } from '#app/port/repository/chat-message'
import { PostgresChatMessageRepository } from '#adapter/database/repository/chat-message'
import { PlayerBlockRepository } from '#app/port/repository/player-block'
import { PostgresPlayerBlockRepository } from '#adapter/database/repository/player-block'
import { AbuseReportRepository } from '#app/port/repository/abuse-report'
import { PostgresAbuseReportRepository } from '#adapter/database/repository/abuse-report'
import { AllianceRepository } from '#app/port/repository/alliance'
import { PostgresAllianceRepository } from '#adapter/database/repository/alliance'
import { RankingRepository } from '#app/port/repository/ranking'
import { PostgresRankingRepository } from '#adapter/database/repository/ranking'
import { ExchangeRepository } from '#app/port/repository/exchange'
import { PostgresExchangeRepository } from '#adapter/database/repository/exchange'
import { CellWreckageRepository } from '#app/port/repository/cell-wreckage'
import { PostgresCellWreckageRepository } from '#adapter/database/repository/cell-wreckage'
import { WreckageKnowledgeRepository } from '#app/port/repository/wreckage-knowledge'
import { PostgresWreckageKnowledgeRepository } from '#adapter/database/repository/wreckage-knowledge'
import { PlayerBattleRecordRepository } from '#app/port/repository/player-battle-record'
import { PostgresPlayerBattleRecordRepository } from '#adapter/database/repository/player-battle-record'
import { DataBackfillRepository } from '#app/port/repository/data-backfill'
import { PostgresDataBackfillRepository } from '#adapter/database/repository/data-backfill'
import { PlayerCounterRepository } from '#app/port/repository/player-counter'
import { PostgresPlayerCounterRepository } from '#adapter/database/repository/player-counter'
import { PlayerObjectiveRepository } from '#app/port/repository/player-objective'
import { PostgresPlayerObjectiveRepository } from '#adapter/database/repository/player-objective'
import { PlayerAchievementRepository } from '#app/port/repository/player-achievement'
import { PostgresPlayerAchievementRepository } from '#adapter/database/repository/player-achievement'
import { SiteRepository } from '#app/port/repository/site'
import { PostgresSiteRepository } from '#adapter/database/repository/site'
import { SiteEventRepository } from '#app/port/repository/site-event'
import { PostgresSiteEventRepository } from '#adapter/database/repository/site-event'
import { JournalRepository } from '#app/port/repository/journal'
import { PostgresJournalRepository } from '#adapter/database/repository/journal'
import { RelicRepository } from '#app/port/repository/relic'
import { PostgresRelicRepository } from '#adapter/database/repository/relic'
import { WorldEventRepository } from '#app/port/repository/world-event'
import { PostgresWorldEventRepository } from '#adapter/database/repository/world-event'
import { WorldRepository } from '#app/port/repository/world'
import { PostgresWorldRepository } from '#adapter/database/repository/world'
import { GuildRepository } from '#app/port/repository/guild'
import { PostgresGuildRepository } from '#adapter/database/repository/guild'
import { ResourceRouteRepository } from '#app/port/repository/resource-route'
import { PostgresResourceRouteRepository } from '#adapter/database/repository/resource-route'
import { TerraformRepository } from '#app/port/repository/terraform'
import { PostgresTerraformRepository } from '#adapter/database/repository/terraform'
import { BugReportRepository } from '#app/port/repository/bug-report'
import { PostgresBugReportRepository } from '#adapter/database/repository/bug-report'
import { OnboardingRepository } from '#app/port/repository/onboarding'
import { PostgresOnboardingRepository } from '#adapter/database/repository/onboarding'
import { TerritoryRepository } from '#app/port/repository/territory'
import { PostgresTerritoryRepository } from '#adapter/database/repository/territory'
import { OccupationRepository } from '#app/port/repository/occupation'
import { PostgresOccupationRepository } from '#adapter/database/repository/occupation'
import { PlayerUpkeepRepository } from '#app/port/repository/player-upkeep'
import { PostgresPlayerUpkeepRepository } from '#adapter/database/repository/player-upkeep'
import {
  Kysely,
  sql
} from 'kysely'

export class PostgresRepository implements Repository {
  auth: AuthRepository
  building: BuildingRepository
  building_upgrade_queue: BuildingUpgradeQueueRepository
  technology_research_queue: TechnologyResearchQueueRepository
  cell: CellRepository
  resource_stock: ResourceStockRepository
  city: CityRepository
  map_knowledge: MapKnowledgeRepository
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
  resource_route: ResourceRouteRepository
  terraform: TerraformRepository
  bug_report: BugReportRepository
  onboarding: OnboardingRepository
  territory: TerritoryRepository
  occupation: OccupationRepository
  player_upkeep: PlayerUpkeepRepository

  private db: Kysely<DB>

  constructor(db?: Kysely<DB>) {
    if (db) {
      setRootDatabase(db)
    }
    this.db = getRootDatabase()
    this.auth = new PostgresAuthRepository(this.db)
    this.building = new PostgresBuildingRepository(this.db)
    this.building_upgrade_queue = new PostgresBuildingUpgradeQueueRepository(this.db)
    this.technology_research_queue = new PostgresTechnologyResearchQueueRepository(this.db)
    this.cell = new PostgresCellRepository(this.db)
    this.resource_stock = new PostgresResourceStockRepository(this.db)
    this.city = new PostgresCityRepository(this.db)
    this.map_knowledge = new PostgresMapKnowledgeRepository()
    this.field_post = new PostgresFieldPostRepository()
    this.movement = new PostgresMovementRepository(this.db)
    this.outpost = new PostgresOutpostRepository(this.db)
    this.report = new PostgresReportRepository(this.db)
    this.player = new PostgresPlayerRepository(this.db)
    this.technology = new PostgresTechnologyRepository(this.db)
    this.troop = new PostgresTroopRepository(this.db)
    this.troop_recruit_queue = new PostgresTroopRecruitQueueRepository(this.db)
    this.defense = new PostgresDefenseRepository(this.db)
    this.defense_build_queue = new PostgresDefenseBuildQueueRepository(this.db)
    this.battle = new PostgresBattleRepository(this.db)
    this.system_player_memory = new PostgresSystemPlayerMemoryRepository(this.db)
    this.mail = new PostgresMailRepository(this.db)
    this.chat_message = new PostgresChatMessageRepository(this.db)
    this.player_block = new PostgresPlayerBlockRepository()
    this.abuse_report = new PostgresAbuseReportRepository()
    this.alliance = new PostgresAllianceRepository()
    this.ranking = new PostgresRankingRepository()
    this.exchange = new PostgresExchangeRepository()
    this.cell_wreckage = new PostgresCellWreckageRepository()
    this.wreckage_knowledge = new PostgresWreckageKnowledgeRepository()
    this.player_battle_record = new PostgresPlayerBattleRecordRepository()
    this.data_backfill = new PostgresDataBackfillRepository()
    this.player_counter = new PostgresPlayerCounterRepository()
    this.player_objective = new PostgresPlayerObjectiveRepository()
    this.player_achievement = new PostgresPlayerAchievementRepository()
    this.site = new PostgresSiteRepository()
    this.site_event = new PostgresSiteEventRepository()
    this.journal = new PostgresJournalRepository()
    this.relic = new PostgresRelicRepository()
    this.world_event = new PostgresWorldEventRepository()
    this.world = new PostgresWorldRepository()
    this.guild = new PostgresGuildRepository()
    this.resource_route = new PostgresResourceRouteRepository()
    this.terraform = new PostgresTerraformRepository()
    this.bug_report = new PostgresBugReportRepository()
    this.onboarding = new PostgresOnboardingRepository()
    this.territory = new PostgresTerritoryRepository()
    this.occupation = new PostgresOccupationRepository()
    this.player_upkeep = new PostgresPlayerUpkeepRepository()
  }

  async connect(): Promise<void> {
    const logger = Factory.getLogger('adapter:repository')
    logger.info('connecting to postgres...')
    await sql`select 1`.execute(this.db)
    logger.info('connected to postgres')
  }

  async ping(): Promise<void> {
    await sql`select 1`.execute(this.db)
  }
}

import { AllianceEndpoint } from './endpoints/alliance'
import { BuildingEndpoint } from './endpoints/building'
import { CityEndpoint } from './endpoints/city'
import { CommunicationEndpoint } from './endpoints/communication'
import { DefenseEndpoint } from './endpoints/defense'
import { ExchangeEndpoint } from './endpoints/exchange'
import { LocationEndpoint } from './endpoints/location'
import { ObjectiveEndpoint } from './endpoints/objective'
import { OutpostEndpoint } from './endpoints/outpost'
import { RankingEndpoint } from './endpoints/ranking'
import { PlayerEndpoint } from './endpoints/player'
import { TechnologyEndpoint } from './endpoints/technology'
import { TroopEndpoint } from './endpoints/troop'
import { WorldEndpoint } from './endpoints/world'
import { ExpeditionEndpoint } from './endpoints/expedition'
import { JournalEndpoint } from './endpoints/journal'
import { RelicEndpoint } from './endpoints/relic'
import { AdminEndpoint } from './endpoints/admin'
import { WorldEventEndpoint } from './endpoints/world-event'
import { GuildEndpoint } from './endpoints/guild'
import { ResourceRouteEndpoint } from './endpoints/route'
import { OccupationEndpoint } from './endpoints/occupation'
import { TerraformEndpoint } from './endpoints/terraform'
import { BugReportEndpoint } from './endpoints/bug-report'
import { OnboardingEndpoint } from './endpoints/onboarding'
import { ApiCallFailure, Fetcher } from './fetcher'
export { TechnologyCode } from '@server-core/technology/constant/code'
export { BuildingCode } from '@server-core/building/constant/code'
export { BUILDING_UPGRADE_QUEUE_LIMIT } from '@server-core/building/constant/upgrade-queue'
export { isOutsideLevelCap } from '@server-core/building/constant/level-cap'
export { CITY_EXTENSION_MAX_LEVEL, cityMaximumBuildingLevels } from '@server-core/city/level-cap'
export { RESEARCH_QUEUE_LIMIT } from '@server-core/technology/constant/research-queue'
export { TROOP_RECRUIT_QUEUE_LIMIT } from '@server-core/troop/constant/recruit-queue'
export { DEFENSE_BUILD_QUEUE_LIMIT } from '@server-core/defense/constant/build-queue'
export { DefenseCode } from '@server-core/defense/constant/code'
export { defense_faction } from '@server-core/defense/constant/faction'
export { Terrain, TERRAIN_IDS, TERRAIN_GROUP } from '@server-core/world/value/terrain'
export type { TerrainGroup } from '@server-core/world/value/terrain'
export { Feature, FEATURE_BITS, FEATURE_ORDER, featuresOf, hasFeature } from '@server-core/world/value/feature'
export {
  SEA_LEVEL,
  TERRAIN_DEFENSE_MULTIPLIER,
  isLivableTerrain,
  isOutpostAllowedTerrain,
  isPassableTerrain,
} from '@server-core/world/constant/terrain'
export { FactionCode } from '@server-core/faction/constant/code'
export { playableFactionCodes } from '@server-core/faction/constant/playable'
export { TroopCode } from '@server-core/troop/constant/code'
export { TroopRole, troop_role } from '@server-core/troop/constant/role'
export { troop_faction } from '@server-core/troop/constant/faction'
export { faction_logistics_modifier } from '@server-core/faction/constant/logistics-modifier'
export { ReportType } from '@server-core/communication/value/report-type'
export type { ReportOutcome } from '@server-core/communication/report/outcome'
export { ChatChannel } from '@server-core/communication/chat/channel'
export { AllianceRole } from '@server-core/alliance/constant/role'
export {
  ALLIANCE_APPLICATION_MESSAGE_MAX_LENGTH,
  ALLIANCE_DESCRIPTION_MAX_LENGTH,
  ALLIANCE_NAME_MAX_LENGTH,
  ALLIANCE_NAME_MIN_LENGTH,
} from '@server-core/alliance/constant/limits'
export { AllianceError } from '@server-core/alliance/error'
export { ExchangeSide } from '@server-core/exchange/value/side'
export { ExchangeResource } from '@server-core/exchange/value/resource'
export { ExchangeOrderStatus } from '@server-core/exchange/value/order-status'
export { exchange_lot_size } from '@server-core/exchange/constant/lot'
export {
  EXCHANGE_BOOK_DEPTH,
  EXCHANGE_HISTORY_LIMIT,
  EXCHANGE_ORDER_LIFETIME_MS,
} from '@server-core/exchange/constant/limits'
export { ExchangeError } from '@server-core/exchange/error'
export { RankingCategory } from '@server-core/ranking/value/category'
export { RankingKind } from '@server-core/ranking/value/kind'
export { RANKING_PAGE_SIZE } from '@server-core/ranking/constant/limits'
export { AbuseReportKind } from '@server-core/communication/abuse-report/kind'
export {
  ABUSE_REPORT_REASON_MAX_LENGTH,
  CHAT_BODY_MAX_LENGTH,
  MAIL_BODY_MAX_LENGTH,
  MAIL_SUBJECT_MAX_LENGTH,
  PLAYER_SEARCH_MIN_LENGTH,
} from '@server-core/communication/constant/limits'
export { OutpostType } from '@server-core/outpost/constant/type'
export { MovementAction } from '@server-core/troop/constant/movement-action'
export { MovementKind } from '@server-core/troop/constant/movement-kind'
export { WORLD_SIZE } from '@server-core/world/constant/size'
export { CombatStrategy } from '@server-core/combat/value/combat-strategy'
export { CombatTroopClass } from '@server-core/combat/value/combat-troop-class'
export { CombatRole } from '@server-core/troop/constant/combat-role'
export { CombatError } from '@server-core/combat/error'
export type { ReportBattleEncounter, ReportBattleMetadata, ReportBattleWreckage } from './types/report-battle'
export type { ReportSpyMetadata, ReportSpyDetectedMetadata, ReportSpyTarget } from './types/report-spy'
export type { ReportTradeMetadata, ReportTradeCity } from './types/report-trade'
export type { ReportExpeditionMetadata, ReportExpeditionRound } from './types/report-expedition'
export type { ReportRelicMetadata, ReportRelicEvent, ReportBattleRelic } from './types/report-relic'
export type { ReportWorldEventMetadata, ReportCaravanMetadata } from './types/report-world-event'
export type { ReportGuildMetadata, ReportGuildEvent } from './types/report-guild'
export { resource_transport_weight } from '@server-core/troop/constant/transport-weight'
export { AuthError } from '@server-core/auth/error'
export { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@server-core/auth/constant'
export { BuildingError } from '@server-core/building/error'
export { CityError } from '@server-core/city/error'
export { CommunicationError } from '@server-core/communication/error'
export { DefenseError } from '@server-core/defense/error'
export { FactionError } from '@server-core/faction/error'
export { IntelError } from '@server-core/intel/error'
export {
  SPY_SUCCESS_BASE,
  SPY_SUCCESS_MAX,
  SPY_SUCCESS_MIN,
  SPY_SUCCESS_PER_EXTRA_SCOUT,
  SPY_SUCCESS_PER_GAP,
} from '@server-core/intel/constant/probability'
export { OutpostError } from '@server-core/outpost/error'
export { PlayerError } from '@server-core/player/error'
export { RequirementError } from '@server-core/requirement/error'
export { ResourceStockError } from '@server-core/resources/resource-stock/error'
export { TechnologyError } from '@server-core/technology/error'
export { TroopError } from '@server-core/troop/error'
export { WorldError } from '@server-core/world/error'
export {
  CITY_VISION_RADIUS,
  OUTPOST_VISION_RADIUS,
  RECONNAISSANCE_VISION_RADIUS,
  SETTLEMENT_VISION_DETECTION_BONUS,
  SETTLEMENT_VISION_DETECTION_LEVEL,
  SIGHTINGS_POLL_MS,
  UNKNOWN_TERRAIN_INDEX,
  cellState,
} from '@server-core/world/fog/constant'
export type { CellState, VisionSource, VisionSourceKind } from '@server-core/world/fog/constant'
export { FieldPostError } from '@server-core/troop/post/error'
export { TerritoryError } from '@server-core/territory/error'
export {
  PASSAGE_GROUP_MAX,
  TERRITORY_RADIUS,
} from '@server-core/territory/constant'
export type {
  PassageAction,
  RebaseReason,
  ReportTerritoryPassageMetadata,
  ReportTerritoryPostMetadata,
  TerritoryPassage,
  TerritoryPostEntry,
} from '@server-core/territory/type'
export type { ReportMap, ReportMapContact, ReportMapSite } from '@server-core/world/fog/report'
export {
  AMBUSH_SIGHTING_DETECTION,
  FIELD_BATTLE_DELAY_MS,
  FIELD_POST_LOCAL_EXPLORE_MS,
  FIELD_POST_MAX_STAY_MS,
  POST_SCOUT_VISION_RADIUS,
  REDIRECT_REGROUP_MS,
  TERRITORY_POST_GROUP_MAX,
  TERRITORY_POST_GROUP_WINDOW_MS,
} from '@server-core/troop/post/constant'
export type { FieldPostKind, FieldPostResume, FieldPostStance } from '@server-core/troop/post/constant'
export type { FieldPostKind as PostKind, FieldPostStance as PostStance } from '@server-core/troop/post/constant'
export { FieldPostError as PostError } from '@server-core/troop/post/error'
export { InterceptError } from '@server-core/troop/interception/error'
export {
  INTERCEPT_MAX_CANDIDATES,
  INTERCEPT_MAX_DISTANCE,
} from '@server-core/troop/interception/constant'
export type { InterceptionOutcome, ReportInterceptionMetadata } from '@server-core/troop/interception/constant'
export type { MovementControlBlocker } from '@server-core/troop/movement/control'
export { WreckageError } from '@server-core/wreckage/error'
export {
  WRECKAGE_LOCAL_COLLECT_SECONDS,
  WRECKAGE_SHARE,
} from '@server-core/wreckage/constant/share'
export { AdminError } from '@server-core/admin/error'
export { ObjectiveError } from '@server-core/objective/error'
export { SiteError } from '@server-core/site/error'
export { ExpeditionError } from '@server-core/expedition/error'
export { JournalError } from '@server-core/journal/error'
export { RelicError } from '@server-core/relic/error'
export { WorldEventError } from '@server-core/world-event/error'
export { GuildError } from '@server-core/guild/error'
export { RouteError } from '@server-core/route/error'
export { OccupationError } from '@server-core/occupation/error'
export {
  ATTACK_MODES,
  DEFAULT_ATTACK_MODE,
  DEFAULT_OCCUPATION_POLICY,
  MILITIA_ATTACK,
  MILITIA_LIFE,
  MILITIA_MIN,
  MILITIA_OUTPOST,
  MILITIA_POINTS_PER_UNIT,
  MILITIA_RECOVERY_MS,
  OCCUPATION_IMMUNITY_MS,
  OCCUPATION_POLICIES,
  OCCUPATION_POLICY_RULES,
  OCCUPIED_RECRUIT_COST_MULTIPLIER,
  RESISTANCE_ALERT_LEVEL,
  RESISTANCE_MAX,
  REVOLT_COOLDOWN_MS,
  TRIBUTE_CAP_HOURS,
  isAttackMode,
  isOccupationPolicy,
} from '@server-core/occupation/constant'
export type {
  AttackMode,
  OccupationEndReason,
  OccupationLocationKind,
  OccupationPolicy,
  OccupationRefusal,
  TributeStock,
} from '@server-core/occupation/constant'
export type {
  OccupationView,
  OccupationViewerRole,
  PlaceOccupationView,
} from '@server-core/occupation/view'
export type {
  ReportOccupationEvent,
  ReportOccupationMetadata,
  ReportOccupationSabotageMetadata,
} from '@server-core/occupation/report'
export type { MilitiaView } from '@server-core/city/militia'
export type {
  DesertionLoss,
  ReportUpkeepMetadata,
  UpkeepCityView,
  UpkeepReportKind,
  UpkeepStatus,
  UpkeepUpdatedPayload,
  UpkeepView,
} from '@server-core/troop/view'
export {
  DESERTION_RATE_PER_HOUR,
  TROOP_UPKEEP,
  UPKEEP_SHORTAGE_GRACE_HOURS,
  fieldRationsDivisor,
  rationingDivisor,
  refectoryDivisor,
  upkeepReduction,
} from '@server-core/troop/constant/upkeep'
export type {
  TroopDisbandRequest,
  TroopDisbandResponse,
  TroopUpkeepResponse,
} from './endpoints/troop/upkeep'
export {
  ROUTE_INTERVAL_MAX_MS,
  ROUTE_INTERVAL_MIN_MS,
  ROUTE_NAME_MAX_LENGTH,
  ROUTE_ORIGIN_FILL_MAX,
  ROUTE_ORIGIN_FILL_MIN,
  ROUTE_RESOURCES,
} from '@server-core/route/constant'
export type {
  RouteAmounts,
  RouteCargo,
  RouteEndpoint,
  RouteEndpointKind,
  RoutePauseReason,
  RouteResource,
  RouteRule,
  RouteSkipReason,
  RouteState,
  RouteTripOutcome,
} from '@server-core/route/type'
export { TerraformError } from '@server-core/terraform/error'
export {
  OUTPOST_TERRAFORM_TYPES,
  OUTPOST_TERRAFORM_TYPE_RESOURCE,
  TERRAFORMING_STATION_MAX_LEVEL,
  TERRAFORM_COEFFICIENT_CAP,
  TERRAFORM_RESOURCES,
  TERRAFORM_TIERS,
  TERRAFORM_TIER_RULES,
  TERRAFORM_TRACKS,
  TERRAFORM_TRACK_RESOURCE,
} from '@server-core/terraform/constant'
export type {
  OutpostTerraformType,
  TerraformCost,
  TerraformReportEvent,
  TerraformResource,
  TerraformTier,
  TerraformTrack,
  TerraformWorkStatus,
} from '@server-core/terraform/type'
export {
  GuildCode,
  GuildServiceCode,
  GUILD_CODES,
  GUILD_SERVICE_CODES,
  MILITARY_GUILD_CODES,
  DIRECT_GUILD_SERVICES,
  serviceGuild,
  type GuildJobStatus,
} from '@server-core/guild/constant/code'
export {
  GUILD_BUILDINGS,
  GUILD_DEFENSES,
  GUILD_TECHNOLOGIES,
  GUILD_TROOPS,
  GUILD_MAX_LEVEL,
  exclusiveGuild,
  isExclusiveDormant,
  type GuildExclusiveKind,
} from '@server-core/guild/constant/exclusive'
export {
  GUILD_BOOST_MAX_STEPS,
  GUILD_MAX_OPEN_JOBS,
  GUILD_MAX_TAKEN_JOBS,
  GUILD_TAX_RATE,
  HOUSE_RESOURCE_VALUE,
} from '@server-core/guild/constant/rules'
export {
  SCHEDULED_WORLD_EVENT_CODES,
  WORLD_EVENT_KINDS,
  type WorldEventCode,
  type WorldEventKind,
} from '@server-core/world-event/constant/code'
export { RELIC_CODES, CHAIN_IDS } from '@server-core/journal/constant/arc'
export {
  RELIC_HOLD_LIMIT,
  RELIQUARY_MAX_LEVEL,
} from '@server-core/relic/constant/rules'
export { TECHNOLOGY_MAX_LEVEL } from '@server-core/technology/constant/max-level'
export { RADIATION_DOME_MAX_LEVEL } from '@server-core/building/constant/radiation-dome'
export { SITE_TYPE_CODES } from '@server-core/site/constant/type'
export { STANCES } from '@server-core/expedition/constant/stance'
export {
  ACHIEVEMENTS,
  ACHIEVEMENT_CODES,
  ACHIEVEMENT_TIERS,
} from '@server-core/objective/constant/achievement'
export { GUIDE_STEP_CODES } from '@server-core/objective/constant/guide'
export {
  ALWAYS_DOCK_ENTRIES,
  DOCK_ENTRY_CODES,
  DOCK_GROUPS,
  GUIDE_STEP_DOCK_LINK,
  TUTORIAL_STEP_COUNT,
  type DockGroupCode,
} from '@server-core/onboarding/constant'
export { OnboardingError } from '@server-core/onboarding/error'
export { TASK_CODES } from '@server-core/objective/constant/task'
export { RequestError } from './error/request'
export type { ApiCallFailure } from './fetcher'
export { BugReportError } from '@server-core/bug-report/error'
export {
  BUG_REPORT_CLIENT_ERROR_MESSAGE_MAX_LENGTH,
  BUG_REPORT_CLIENT_ERRORS_MAX,
  BUG_REPORT_CONTEXT_MAX_BYTES,
  BUG_REPORT_DESCRIPTION_MAX_LENGTH,
  BUG_REPORT_DESCRIPTION_MIN_LENGTH,
  BUG_REPORT_NOTE_MAX_LENGTH,
  BUG_REPORT_SERVER_CONTEXT_RESERVE_BYTES,
  GAME_LETTER_SENDER_NAME,
} from '@server-core/bug-report/constant'
export {
  BugReportOutcome,
  BUG_REPORT_OUTCOMES,
  BUG_REPORT_OUTCOME_LABELS,
  BUG_REPORT_STATUSES,
  type BugReportClientContext,
  type BugReportClientError,
  type BugReportClientErrorKind,
  type BugReportLocation,
  type BugReportStatus,
  type BugReportStoredContext,
  type BugReportViewport,
} from '@server-core/bug-report/value'

export * from './endpoints/shared/coordinates'
export * from './endpoints/shared/resource'
export * from './endpoints'
export * from './events'
export * from './response'

export class Client {
  private fetcher: Fetcher
  public alliance: AllianceEndpoint
  public city: CityEndpoint
  public communication: CommunicationEndpoint
  public defense: DefenseEndpoint
  public exchange: ExchangeEndpoint
  public location: LocationEndpoint
  public objective: ObjectiveEndpoint
  public outpost: OutpostEndpoint
  public player: PlayerEndpoint
  public ranking: RankingEndpoint
  public building: BuildingEndpoint
  public technology: TechnologyEndpoint
  public troop: TroopEndpoint
  public world: WorldEndpoint
  public expedition: ExpeditionEndpoint
  public journal: JournalEndpoint
  public relic: RelicEndpoint
  public admin: AdminEndpoint
  public worldEvent: WorldEventEndpoint
  public guild: GuildEndpoint
  public route: ResourceRouteEndpoint
  public occupation: OccupationEndpoint
  public terraform: TerraformEndpoint
  public bugReport: BugReportEndpoint
  public onboarding: OnboardingEndpoint

  constructor({ base_url, on_error }: { base_url: string, on_error?: (failure: ApiCallFailure) => void }) {
    this.fetcher = new Fetcher({ base_url, on_error })

    this.alliance = new AllianceEndpoint({ fetcher: this.fetcher })
    this.city = new CityEndpoint({ fetcher: this.fetcher })
    this.communication = new CommunicationEndpoint({ fetcher: this.fetcher })
    this.defense = new DefenseEndpoint({ fetcher: this.fetcher })
    this.exchange = new ExchangeEndpoint({ fetcher: this.fetcher })
    this.location = new LocationEndpoint({ fetcher: this.fetcher })
    this.objective = new ObjectiveEndpoint({ fetcher: this.fetcher })
    this.outpost = new OutpostEndpoint({ fetcher: this.fetcher })
    this.player = new PlayerEndpoint({ fetcher: this.fetcher })
    this.ranking = new RankingEndpoint({ fetcher: this.fetcher })
    this.building = new BuildingEndpoint({ fetcher: this.fetcher })
    this.technology = new TechnologyEndpoint({ fetcher: this.fetcher })
    this.troop = new TroopEndpoint({ fetcher: this.fetcher })
    this.world = new WorldEndpoint({ fetcher: this.fetcher })
    this.expedition = new ExpeditionEndpoint({ fetcher: this.fetcher })
    this.journal = new JournalEndpoint({ fetcher: this.fetcher })
    this.relic = new RelicEndpoint({ fetcher: this.fetcher })
    this.admin = new AdminEndpoint({ fetcher: this.fetcher })
    this.worldEvent = new WorldEventEndpoint({ fetcher: this.fetcher })
    this.guild = new GuildEndpoint({ fetcher: this.fetcher })
    this.route = new ResourceRouteEndpoint({ fetcher: this.fetcher })
    this.occupation = new OccupationEndpoint({ fetcher: this.fetcher })
    this.terraform = new TerraformEndpoint({ fetcher: this.fetcher })
    this.bugReport = new BugReportEndpoint({ fetcher: this.fetcher })
    this.onboarding = new OnboardingEndpoint({ fetcher: this.fetcher })
  }
}

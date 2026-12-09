import { EventEmitter } from 'events'
import { AppEvent } from '#core/events'
import type { BuildingCode } from '#core/building/constant/code'
import type { TechnologyCode } from '#core/technology/constant/code'
import type { TroopCode } from '#core/troop/constant/code'
import type { DefenseCode } from '#core/defense/constant/code'
import type { SystemTickCategory } from '#core/player/system/tick-category'
import type { SystemPlayerTickAttempt } from '#core/system-player/observability/attempt'
import type { BattleWinner } from '#core/combat/value/battle-winner'
import type { ReportPerspective } from '#core/combat/value/report-perspective'
import type { ChatChannel } from '#core/communication/chat/channel'
import type { FactionCode } from '#core/faction/constant/code'
import type { ExchangeResource } from '#core/exchange/value/resource'
import type { CounterCode } from '#core/objective/counter'
import type { ObjectiveKind } from '#core/objective/type'
import type { AchievementTier } from '#core/objective/constant/achievement'
import { AppLogger } from '#app/port/logger'
import type { InterceptionOutcome } from '#core/troop/interception/constant'
import type { OccupationEndReason } from '#core/occupation/constant'
import type { UpkeepUpdatedPayload } from '#core/troop/view'

type CityResourcesGatheredPayload = {
  city_id: string
  player_id: string
}

type BuildingUpgradeFinishedPayload = {
  city_id: string
  player_id: string
}

type BuildingQueueItemDroppedPayload = {
  player_id: string
  city_id: string
  building_code: BuildingCode
  error_code: string
}

type TechnologyResearchFinishedPayload = {
  player_id: string
}

type TechnologyQueueItemDroppedPayload = {
  player_id: string
  city_id: string
  technology_code: TechnologyCode
  error_code: string
}

type TroopMovementFinishedPayload = {
  player_id: string
}

type BattleFinishedPayload = {
  player_id: string
  report_id: string
  perspective: ReportPerspective
  winner: BattleWinner
}

/** Sent to the defender when an attack is launched at them and their `detection` ≥ 1 (slice 030). */
type MovementIncomingPayload = {
  player_id: string
  movement_id: string
  arrive_at: number
}

/** Sent to the recipient when a letter is delivered (slice 032). */
type MailReceivedPayload = {
  player_id: string
  mail_id: string
}

export type ChatMessageView = {
  id: string
  /** `system` = world event announcement with no author (slice 053). */
  kind: 'player' | 'system'
  author: {
    id: string
    name: string
    faction_code: FactionCode
    /** Author's alliance tag, shown as `[TAG] Name` (slice 033). */
    alliance_tag: string | null
  } | null
  body: string
  created_at: number
}

/**
 * Fanned out to every connected player allowed in the channel (slice 032):
 * everyone for `global`, members of `faction_code` for `faction`, the `member_ids` of the alliance
 * for `alliance` (slice 033), minus `excluded_player_ids` (players who blocked the author).
 */
type ChatMessagePayload = {
  channel: ChatChannel
  faction_code: FactionCode | null
  /** Alliance channel only: current members; `null` for the other channels. */
  member_ids: string[] | null
  excluded_player_ids: string[]
  message: ChatMessageView
}

/** Membership, role or description change: sent to every current member (slice 033). */
type AllianceUpdatedPayload = {
  player_ids: string[]
  alliance_id: string
}

type AllianceInvitationReceivedPayload = {
  player_id: string
  invitation_id: string
  alliance_id: string
}

/** Sent to the chef and officers. */
type AllianceApplicationReceivedPayload = {
  player_ids: string[]
  application_id: string
  alliance_id: string
}

type AllianceJoinedPayload = {
  player_id: string
  alliance_id: string
}

export type AllianceLeftReason = 'leave' | 'kick' | 'dissolve'

type AllianceLeftPayload = {
  player_id: string
  alliance_id: string
  reason: AllianceLeftReason
}

/** Sent to the host when allied troops are stationed in one of their cities. */
type ReinforcementArrivedPayload = {
  player_id: string
  city_id: string
  owner_player_id: string
  report_id: string
}

/** Sent to the host when stationed troops leave (owner recall or automatic return). */
type ReinforcementRecalledPayload = {
  player_id: string
  city_id: string
  owner_player_id: string
  movement_id: string
}

/** Sent to each party of a faction exchange fill (slice 035). */
type ExchangeFilledPayload = {
  player_id: string
  order_id: string
  lots: number
  price: number
}

/** The faction's book of `resource` changed; the WS layer throttles it per book (slice 035). */
type ExchangeBookUpdatedPayload = {
  faction_code: FactionCode
  resource: ExchangeResource
}

/** Counter deltas of one committed transaction for one player (slice 052); never forwarded to the client. */
type ObjectiveProgressedPayload = {
  player_id: string
  deltas: { counter: CounterCode, delta: number }[]
}

/** The player's objectives changed (slice 052): the badge count and a refresh of the panel. */
type ObjectiveUpdatedPayload = {
  player_id: string
  claimable_count: number
}

/** One objective completed or one achievement tier earned (slice 052): the toast. */
export type ObjectiveCompletedPayload = {
  player_id: string
  kind: ObjectiveKind | 'achievement'
  code: string
  tier: AchievementTier | null
}

/** Slice 049: the owner's expedition waits at a site for a choice. */
type ExpeditionEventPendingPayload = {
  player_id: string
  site_event_id: string
  site_name: string
  coordinates: { x: number, y: number }
  expires_at: number
}

type ExpeditionEventResolvedPayload = {
  player_id: string
  site_event_id: string
  report_id: string
  by: 'player' | 'timeout'
}

type JournalFragmentAddedPayload = {
  player_id: string
  fragment_id: string
  arc: string
  title: string
}

type SiteUpdatedPayload = {
  player_id: string
  site_id: string
}

type WorldSitesUpdatedPayload = Record<string, never>

/** Slice 050: relic events (`relic:world-effect` goes to every connected player). */
type RelicAcquiredPayload = {
  player_id: string
  copy_id: string
  relic_code: string
  city_id: string
  via: 'rebuild' | 'excavation' | 'theft' | 'admin'
}

type RelicLostPayload = {
  player_id: string
  copy_id: string
  relic_code: string
  reason: 'stolen' | 'evacuated' | 'dispersed'
}

type RelicEffectPayload = {
  player_id: string
  copy_id: string
  power_id: string
  ends_at: number
}

type RelicCopyCityPayload = {
  player_id: string
  copy_id: string
  city_id: string
}

type RelicAwakenedPayload = {
  player_id: string
  copy_id: string
  relic_code: string
}

type RelicWorldEffectPayload = {
  relic_code: string
  message: string
}

/** Slice 053 world events, broadcast to every connected player. */
type WorldEventUpdatedPayload = {
  world_event_id: string
  kind: string
  code: string
  status: string
}

type WorldEventHordeWavePayload = {
  world_event_id: string
  wave: number
  wave_count: number
  arrive_from: number
  arrive_to: number
}

type WorldEventScoreUpdatedPayload = {
  world_event_id: string
  destroyed_ratio: number
  tier: number
}

/** Slice 071: a drifting cloud reached or left a settlement of `player_id`. */
type WorldEventCoveragePayload = {
  player_id: string
  world_event_id: string
  code: string
  change: 'reached' | 'left'
  location: { kind: 'city' | 'outpost', id: string, name: string | null }
  coordinates: { x: number, y: number }
  /** Slice 076: the storm's effective production multiplier there (Coupole), the open Trouée's end. */
  production_multiplier?: number
  clearing_until?: number
}

/** Slice 076: a Trouée opened (broadcast). */
type WorldEventClearingPayload = {
  world_event_id: string
  clearing_id: string
  center: { x: number, y: number }
  radius: number
  ends_at: number
}

/** Slice 076: a Trouée opened or closed, to `player_id`. */
type WorldEventClearingNoticePayload = {
  player_id: string
  world_event_id: string
  code: string
  change: 'opened' | 'closed'
  target: { kind: 'city' | 'outpost', id: string, name: string | null, coordinates: { x: number, y: number } }
  by_player_name: string | null
  ends_at: number
}

type TroopRecruitmentUpdatedPayload = {
  city_id: string
  player_id: string
}

type TroopQueueItemDroppedPayload = {
  player_id: string
  city_id: string
  troop_code: TroopCode
  error_code: string
}

/** `troop:recruitment-finished` (slice 078): the last unit of a batch is done. */
type TroopRecruitmentFinishedPayload = {
  player_id: string
  city_id: string
  city_name: string
  troop_code: TroopCode
  /** The batch's ordered count; null for a batch started before slice 078. */
  count: number | null
  /** The batch's start: with the city, identifies the batch. */
  started_at: number
}

type DefenseBuildUpdatedPayload = {
  city_id: string
  player_id: string
}

/** `defense:build-finished` (slice 078): the last unit of a fortification batch is done. */
type DefenseBuildFinishedPayload = {
  player_id: string
  city_id: string
  city_name: string
  defense_code: DefenseCode
  count: number | null
  started_at: number
}

type DefenseQueueItemDroppedPayload = {
  player_id: string
  city_id: string
  defense_code: DefenseCode
  error_code: string
}

type OutpostCreatedPayload = {
  player_id: string
}

type OutpostDeletedPayload = {
  player_id: string
  outpost_id: string
}

type OutpostResourcesGatheredPayload = {
  outpost_id: string
  player_id: string
}

type SystemPlayerTickObservabilityOutcome = 'success' | 'partial' | 'idle' | 'error'

type SystemPlayerTickCommittedActionPayload = {
  category: SystemTickCategory
  goal?: string
  payload: Record<string, unknown>
}

type SystemPlayerActionCommittedPayload = {
  committed_at: number
  player_id: string
  player_name: string
  tick_index: number
  outcome: SystemPlayerTickObservabilityOutcome
  attempts: SystemPlayerTickAttempt[]
  summary: string
  committed_actions?: SystemPlayerTickCommittedActionPayload[]
  /** Present only when `outcome` is `error`. */
  payload?: Record<string, unknown>
}

type SystemPlayerStatsUpdatedPayload = import('#core/system-player/observability/view').AdminSystemPlayerStatsSnapshot

/** Slice 056. */
type GuildBoostChangedPayload = {
  player_id: string
  boost_steps: number
}

type GuildJobUpdatedPayload = {
  player_ids: string[]
  job_id: string
  status: string
}

type GuildBoardUpdatedPayload = {
  faction_code: FactionCode
  guild_code: string
}

/** Slice 061. */
type RouteUpdatedPayload = {
  player_id: string
  route_id: string
  event: string
  pause_reason: string | null
  skip_reason: string | null
  /** Battle report of a lost convoy, when one exists. */
  report_id: string | null
}

type RouteDeliveredPayload = {
  /** The ally who received the cargo. */
  player_id: string
  report_id: string
  sender_player_id: string
  sender_name: string
  sender_tag: string | null
  resources: { plastic: number, mushroom: number, plasma: number, water: number }
}

/** Slice 060: one payload for both events, to the settlement's owner. */
type TerraformPayload = {
  player_id: string
  location: { kind: 'city' | 'outpost', id: string }
  resource: string
  tier: string
  /** `finished` (the gain was added) or `cancelled` (capture, abandon); `started` on `terraform:started`. */
  outcome: 'started' | 'finished' | 'cancelled'
  /** What the run added (0 unless finished). */
  gain: number
  /** Effective coefficient after the event. */
  coefficient: number
  report_id: string | null
}

/** Slice 064: `[x, y, terrain index, altitude, features, plastic, mushroom, solar, water]` per newly mapped cell. */
export type RevealedCell = [number, number, number, number, number, number, number, number, number]

type WorldMapRevealedPayload = {
  player_ids: string[]
  revealer_id: string
  revision: number
  cells: RevealedCell[]
  /** Public sites on the new cells, for the revealer's radio. */
  sites_found: { name: string, x: number, y: number }[]
}

type PlayerIdsPayload = {
  player_ids: string[]
}

type WorldFirstContactPayload = {
  player_id: string
  report_id: string
  other: { player_id: string, name: string, faction_code: FactionCode }
  coordinates: { x: number, y: number }
}

export type FieldPostEvent = 'arrived' | 'advanced' | 'returned' | 'extended' | 'expired' | 'lost' | 'halted' | 'merged'
  | 'resumed' | 'ambush_on' | 'ambush_off' | 'intercept_waiting'

/** Slice 068: an own movement changed under way. */
type TroopMovementUpdatedPayload = {
  player_id: string
  movement_id: string
  event: 'removed' | 'redirected' | 'delayed'
}

/** Slice 068: an interception waits on its cell, or missed. */
type InterceptionUpdatedPayload = {
  player_id: string
  movement_id: string | null
  post_id: string | null
  event: 'waiting' | 'missed'
  outcome: InterceptionOutcome | null
  report_id: string | null
}

/** Slice 068: an entry of « Entrants » disappeared (halt, redirection, failed interception). */
type MovementIncomingWithdrawnPayload = {
  player_id: string
  movement_id: string
}

/** Slice 068 §4.4: another player's post appeared on the player's territory. */
type TerritoryPostPayload = {
  player_id: string
  report_id: string
  post_id: string
  post_owner: { id: string, name: string, alliance_tag: string | null }
  coordinates: { x: number, y: number }
  at: number
  post_count: number
  grouped: boolean
}

type FieldPostUpdatedPayload = {
  player_id: string
  post_id: string
  kind: string
  stance: string
  event: FieldPostEvent
  coordinates: { x: number, y: number }
  report_id: string | null
}

type TerritoryPassagePayload = {
  player_id: string
  report_id: string
  movement_id: string
  mover: { id: string, name: string, alliance_tag: string | null }
  action: 'attack' | 'spy'
  entry_at: number
  passage_count: number
  grouped: boolean
}

type WorldTerritoryUpdatedPayload = {
  min_x: number
  max_x: number
  min_y: number
  max_y: number
}

type WorldRoadsUpdatedPayload = {
  road_revision: number
}

/** Slice 070: who and where, in every occupation event. */
type OccupationSummaryPayload = {
  id: string
  location: { kind: 'city' | 'outpost', id: string, name: string | null }
  coordinates: { x: number, y: number }
  owner_player_id: string
  occupier_player_id: string
}

type OccupationStartedPayload = {
  player_id: string
  occupation: OccupationSummaryPayload
  report_id: string | null
}

type OccupationUpdatedPayload = {
  player_id: string
  occupation: OccupationSummaryPayload
  resistance: number
  coverage: number | null
  tribute: { plastic: number, mushroom: number, plasma: number, water: number }
  /** A radio line for this player (§9), or null for a plain refresh. */
  alert: 'resistance_high' | 'coverage_low' | 'revolt' | 'liberation' | 'tribute_full' | 'troops_waiting' | null
}

type OccupationEndedPayload = {
  player_id: string
  occupation: OccupationSummaryPayload
  reason: OccupationEndReason
  report_id: string | null
}

/** Slice 077: `upkeep:updated` to the Player. */
type UpkeepUpdatedEventPayload = UpkeepUpdatedPayload & { player_id: string }

type AppEventMap = {
  [AppEvent.UpkeepUpdated]: UpkeepUpdatedEventPayload
  [AppEvent.GuildBoostChanged]: GuildBoostChangedPayload
  [AppEvent.GuildJobUpdated]: GuildJobUpdatedPayload
  [AppEvent.GuildBoardUpdated]: GuildBoardUpdatedPayload
  [AppEvent.WorldRoadsUpdated]: WorldRoadsUpdatedPayload
  [AppEvent.WorldMapRevealed]: WorldMapRevealedPayload
  [AppEvent.WorldKnowledgeChanged]: PlayerIdsPayload
  [AppEvent.WorldVisionChanged]: PlayerIdsPayload
  [AppEvent.WorldFirstContact]: WorldFirstContactPayload
  [AppEvent.FieldPostUpdated]: FieldPostUpdatedPayload
  [AppEvent.TerritoryPassage]: TerritoryPassagePayload
  [AppEvent.TerritoryPost]: TerritoryPostPayload
  [AppEvent.TroopMovementUpdated]: TroopMovementUpdatedPayload
  [AppEvent.InterceptionUpdated]: InterceptionUpdatedPayload
  [AppEvent.MovementIncomingWithdrawn]: MovementIncomingWithdrawnPayload
  [AppEvent.WorldTerritoryUpdated]: WorldTerritoryUpdatedPayload
  [AppEvent.OccupationStarted]: OccupationStartedPayload
  [AppEvent.OccupationUpdated]: OccupationUpdatedPayload
  [AppEvent.OccupationEnded]: OccupationEndedPayload
  [AppEvent.RouteUpdated]: RouteUpdatedPayload
  [AppEvent.RouteDelivered]: RouteDeliveredPayload
  [AppEvent.TerraformStarted]: TerraformPayload
  [AppEvent.TerraformFinished]: TerraformPayload
  [AppEvent.CityResourcesGathered]: CityResourcesGatheredPayload
  [AppEvent.BuildingUpgradeFinished]: BuildingUpgradeFinishedPayload
  [AppEvent.BuildingQueueItemDropped]: BuildingQueueItemDroppedPayload
  [AppEvent.TechnologyResearchFinished]: TechnologyResearchFinishedPayload
  [AppEvent.TechnologyQueueItemDropped]: TechnologyQueueItemDroppedPayload
  [AppEvent.TroopMovementFinished]: TroopMovementFinishedPayload
  [AppEvent.BattleFinished]: BattleFinishedPayload
  [AppEvent.MovementIncoming]: MovementIncomingPayload
  [AppEvent.MailReceived]: MailReceivedPayload
  [AppEvent.ChatMessage]: ChatMessagePayload
  [AppEvent.AllianceUpdated]: AllianceUpdatedPayload
  [AppEvent.AllianceInvitationReceived]: AllianceInvitationReceivedPayload
  [AppEvent.AllianceApplicationReceived]: AllianceApplicationReceivedPayload
  [AppEvent.AllianceJoined]: AllianceJoinedPayload
  [AppEvent.AllianceLeft]: AllianceLeftPayload
  [AppEvent.ReinforcementArrived]: ReinforcementArrivedPayload
  [AppEvent.ReinforcementRecalled]: ReinforcementRecalledPayload
  [AppEvent.ExchangeFilled]: ExchangeFilledPayload
  [AppEvent.ExchangeBookUpdated]: ExchangeBookUpdatedPayload
  [AppEvent.ObjectiveProgressed]: ObjectiveProgressedPayload
  [AppEvent.ObjectiveUpdated]: ObjectiveUpdatedPayload
  [AppEvent.ObjectiveCompleted]: ObjectiveCompletedPayload
  [AppEvent.ExpeditionEventPending]: ExpeditionEventPendingPayload
  [AppEvent.ExpeditionEventResolved]: ExpeditionEventResolvedPayload
  [AppEvent.JournalFragmentAdded]: JournalFragmentAddedPayload
  [AppEvent.SiteUpdated]: SiteUpdatedPayload
  [AppEvent.WorldSitesUpdated]: WorldSitesUpdatedPayload
  [AppEvent.RelicAcquired]: RelicAcquiredPayload
  [AppEvent.RelicLost]: RelicLostPayload
  [AppEvent.RelicEffectStarted]: RelicEffectPayload
  [AppEvent.RelicEffectEnded]: RelicEffectPayload
  [AppEvent.RelicRebuildFinished]: RelicCopyCityPayload
  [AppEvent.RelicStudyFinished]: RelicCopyCityPayload
  [AppEvent.RelicAwakened]: RelicAwakenedPayload
  [AppEvent.RelicWorldEffect]: RelicWorldEffectPayload
  [AppEvent.WorldEventUpdated]: WorldEventUpdatedPayload
  [AppEvent.WorldEventHordeWave]: WorldEventHordeWavePayload
  [AppEvent.WorldEventScoreUpdated]: WorldEventScoreUpdatedPayload
  [AppEvent.WorldEventCoverage]: WorldEventCoveragePayload
  [AppEvent.WorldEventClearing]: WorldEventClearingPayload
  [AppEvent.WorldEventClearingNotice]: WorldEventClearingNoticePayload
  [AppEvent.TroopRecruitmentUpdated]: TroopRecruitmentUpdatedPayload
  [AppEvent.TroopQueueItemDropped]: TroopQueueItemDroppedPayload
  [AppEvent.TroopRecruitmentFinished]: TroopRecruitmentFinishedPayload
  [AppEvent.DefenseBuildUpdated]: DefenseBuildUpdatedPayload
  [AppEvent.DefenseQueueItemDropped]: DefenseQueueItemDroppedPayload
  [AppEvent.DefenseBuildFinished]: DefenseBuildFinishedPayload
  [AppEvent.OutpostCreated]: OutpostCreatedPayload
  [AppEvent.OutpostDeleted]: OutpostDeletedPayload
  [AppEvent.OutpostResourcesGathered]: OutpostResourcesGatheredPayload
  [AppEvent.SystemPlayerActionCommitted]: SystemPlayerActionCommittedPayload
  [AppEvent.SystemPlayerStatsUpdated]: SystemPlayerStatsUpdatedPayload
}

/**
 * Slice 072 §2: events emitted on every pulse of a high-frequency job. Their bus line is `debug`;
 * every other event keeps its `info` line.
 */
const PULSE_EVENTS: ReadonlySet<keyof AppEventMap> = new Set<keyof AppEventMap>([
  AppEvent.CityResourcesGathered,
  AppEvent.OutpostResourcesGathered,
  // Emitted for every system player at every tick, idle ones included; the actions it commits log their own lines.
  AppEvent.SystemPlayerActionCommitted,
])

export class AppEventBus extends EventEmitter {
  private logger: AppLogger

  constructor({ logger }: { logger: AppLogger }) {
    super()
    this.logger = logger
  }

  emit<K extends keyof AppEventMap>(event: K, payload: AppEventMap[K]): boolean {
    if (PULSE_EVENTS.has(event)) {
      this.logger.debug(event, { payload })
    } else {
      this.logger.info(event, { payload })
    }
    return super.emit(event, payload)
  }

  on<K extends keyof AppEventMap>(event: K, listener: (payload: AppEventMap[K]) => void): this {
    return super.on(event, listener)
  }

  off<K extends keyof AppEventMap>(event: K, listener: (payload: AppEventMap[K]) => void): this {
    return super.off(event, listener)
  }
}

import type { ChatChannel } from '@server-core/communication/chat/channel'
import type { ExchangeResource } from '@server-core/exchange/value/resource'
import type { CommunicationChatMessage } from './endpoints/communication/chat/shared'
import type { ObjectiveKind } from '@server-core/objective/type'
import type { AchievementTier } from '@server-core/objective/constant/achievement'
import type { RoutePauseReason, RouteSkipReason } from '@server-core/route/type'
import type { TerraformResource, TerraformTier } from '@server-core/terraform/type'
import type { TroopCode } from '@server-core/troop/constant/code'
import type { DefenseCode } from '@server-core/defense/constant/code'

export { AppEvent } from '@server-core/events'

/** `troop:recruitment-finished` (slice 078): the last unit of a batch is done, sent once per batch. */
export type TroopRecruitmentFinishedEventPayload = {
  player_id: string
  city_id: string
  city_name: string
  troop_code: TroopCode
  /** The batch's ordered count; null for a batch started before slice 078. */
  count: number | null
  /** The batch's start: with the city, identifies the batch. */
  started_at: number
}

/** `defense:build-finished` (slice 078): the last unit of a fortification batch is done, sent once per batch. */
export type DefenseBuildFinishedEventPayload = {
  player_id: string
  city_id: string
  city_name: string
  defense_code: DefenseCode
  count: number | null
  started_at: number
}

export type BattleFinishedEventPayload = {
  player_id: string
  report_id: string
  /** `reinforcement`: the player's troops were stationed in the attacked allied city (slice 033). */
  perspective: 'attacker' | 'defender' | 'reinforcement'
  winner: 'attacker' | 'defender' | 'draw'
}

/** Sent to the recipient when a letter is delivered (slice 032). */
export type MailReceivedEventPayload = {
  mail_id: string
}

/** Sent to every connected player allowed in the channel, except players who blocked the author (slice 032). */
export type ChatMessageEventPayload = {
  channel: ChatChannel
  message: CommunicationChatMessage
}

/** Sent to the defender when an attack is launched at them and their `detection` ≥ 1 (slice 030). */
export type MovementIncomingEventPayload = {
  player_id: string
  movement_id: string
  arrive_at: number
}

/** Membership, role or description change, sent to every member (slice 033). */
export type AllianceUpdatedEventPayload = {
  alliance_id: string
}

/** Sent to the invited player (slice 033). */
export type AllianceInvitationReceivedEventPayload = {
  invitation_id: string
  alliance_id: string
}

/** Sent to the chef and officers (slice 033). */
export type AllianceApplicationReceivedEventPayload = {
  application_id: string
  alliance_id: string
}

/** Sent to the player who joined (slice 033). */
export type AllianceJoinedEventPayload = {
  alliance_id: string
}

/** Sent to the player who left, was kicked, or whose alliance was dissolved (slice 033). */
export type AllianceLeftEventPayload = {
  alliance_id: string
  reason: 'leave' | 'kick' | 'dissolve'
}

/** Sent to the host when allied troops are stationed in their city (slice 033). */
export type ReinforcementArrivedEventPayload = {
  city_id: string
  owner_player_id: string
  report_id: string
}

/** Sent to each party of a faction exchange fill (slice 035). */
export type ExchangeFilledEventPayload = {
  order_id: string
  lots: number
  price: number
}

/** The faction's book of `resource` changed; at most once per 2 s per book (slice 035). */
export type ExchangeBookUpdatedEventPayload = {
  resource: ExchangeResource
}

/** Sent to the host when stationed troops leave (owner recall or automatic return, slice 033). */
export type ReinforcementRecalledEventPayload = {
  city_id: string
  owner_player_id: string
  movement_id: string
}

/** The player's objectives changed (slice 052): new badge count; refresh the panel. */
export type ObjectiveUpdatedEventPayload = {
  claimable_count: number
}

/** An objective completed or an achievement tier was earned (slice 052): the toast. */
export type ObjectiveCompletedEventPayload = {
  kind: ObjectiveKind | 'achievement'
  code: string
  tier: AchievementTier | null
}

/** The player's expedition reached its site and waits for a choice (slice 049). */
export type ExpeditionEventPendingEventPayload = {
  site_event_id: string
  site_name: string
  coordinates: { x: number, y: number }
  expires_at: number
}

/** A site event was resolved, by the player or at the 6 h timeout (slice 049). */
export type ExpeditionEventResolvedEventPayload = {
  site_event_id: string
  report_id: string
  by: 'player' | 'timeout'
}

/** A new fragment joined the player's Journal (slice 049). */
export type JournalFragmentAddedEventPayload = {
  fragment_id: string
  arc: string
  title: string
}

/** A private site of the player was created, moved or removed (slice 049). */
export type SiteUpdatedEventPayload = {
  site_id: string
}

/** The player became the holder of a relic copy (slice 050). */
export type RelicAcquiredEventPayload = {
  copy_id: string
  relic_code: string
  city_id: string
  via: 'rebuild' | 'excavation' | 'theft' | 'admin'
}

/** The player lost a copy: stolen, evacuated to another of their cities, or dispersed (slice 050). */
export type RelicLostEventPayload = {
  copy_id: string
  relic_code: string
  reason: 'stolen' | 'evacuated' | 'dispersed'
}

/** A duration power started or ended (slice 050). */
export type RelicEffectEventPayload = {
  copy_id: string
  power_id: string
  ends_at: number
}

/** A rebuild or a study finished in a city (slice 050). */
export type RelicCopyCityEventPayload = {
  copy_id: string
  city_id: string
}

export type RelicAwakenedEventPayload = {
  copy_id: string
  relic_code: string
}

/** Broadcast to every connected player: a flavour line, never the holder (slice 050). */
export type RelicWorldEffectEventPayload = {
  relic_code: string
  message: string
}

/** A world event was announced, started, finished or cancelled; sent to every connected player (slice 053). */
export type WorldEventUpdatedEventPayload = {
  world_event_id: string
  kind: string
  code: string
  status: string
}

/** A horde wave was spawned: arrivals between `arrive_from` and `arrive_to` (slice 053). */
export type WorldEventHordeWaveEventPayload = {
  world_event_id: string
  wave: number
  wave_count: number
  arrive_from: number
  arrive_to: number
}

/** The horde server ratio moved; at most every 30 s per event (slice 053). */
export type WorldEventScoreUpdatedEventPayload = {
  world_event_id: string
  destroyed_ratio: number
  tier: number
}

/** A drifting storm or mist reached or left one of the player's settlements (slice 071); the radio « MONDE » line. */
export type WorldEventCoverageEventPayload = {
  world_event_id: string
  code: string
  change: 'reached' | 'left'
  location: { kind: 'city' | 'outpost'; id: string; name: string | null }
  coordinates: { x: number; y: number }
  /** Slice 076: a storm's effective production multiplier there (Coupole antiradiations). */
  production_multiplier?: number
  /** Slice 076: the settlement is inside an open Trouée of the event until then. */
  clearing_until?: number
}

/** A Trouée opened in a storm or a mist (slice 076): every connected player refetches the world events. */
export type WorldEventClearingEventPayload = {
  world_event_id: string
  clearing_id: string
  center: { x: number; y: number }
  radius: number
  ends_at: number
}

/** A Trouée opened (to the launcher and the allied target's owner) or closed under the cloud (slice 076). */
export type WorldEventClearingNoticeEventPayload = {
  world_event_id: string
  code: string
  change: 'opened' | 'closed'
  target: { kind: 'city' | 'outpost'; id: string; name: string | null; coordinates: { x: number; y: number } }
  /** The ally who opened it, `null` for the launcher and the closing line. */
  by_player_name: string | null
  ends_at: number
}

/** A member's boost changed: purchase, daily fade, leave (slice 056). */
export type GuildBoostChangedEventPayload = {
  boost_steps: number
}

/** A guild job changed state; sent to its requester and its taker (slice 056). */
export type GuildJobUpdatedEventPayload = {
  job_id: string
  status: string
}

/** A guild board changed; at most every 5 s per board, to the board's faction (slice 056). */
export type GuildBoardUpdatedEventPayload = {
  guild_code: string
}

/** A road was laid by « Tracer une route »: refetch `/world/terrain` (slice 056). */
export type WorldRoadsUpdatedEventPayload = {
  road_revision: number
}

/** A route of the player changed (slice 061): created, edited, left, skipped, paused, resumed, arrived, home, deleted. */
export type RouteUpdatedEventPayload = {
  route_id: string
  event: 'created' | 'updated' | 'departed' | 'skipped' | 'paused' | 'resumed' | 'deleted' | 'arrived' | 'home'
  pause_reason: RoutePauseReason | null
  skip_reason: RouteSkipReason | null
  /** Battle report of a lost convoy, when one exists. */
  report_id: string | null
}

/** An ally's route trip unloaded in one of the player's cities (slice 061). */
export type RouteDeliveredEventPayload = {
  report_id: string
  sender_player_id: string
  sender_name: string
  sender_tag: string | null
  resources: { plastic: number, mushroom: number, plasma: number, water: number }
}

/** `terraform:started` / `terraform:finished` (slice 060), to the settlement's owner. */
export type TerraformEventPayload = {
  location: { kind: 'city' | 'outpost', id: string }
  resource: TerraformResource
  tier: TerraformTier
  /** `cancelled`: the settlement was captured during the work. */
  outcome: 'started' | 'finished' | 'cancelled'
  /** What the run added (0 unless finished). */
  gain: number
  /** Effective coefficient after the event. */
  coefficient: number
  report_id: string | null
}

/**
 * `world:map-revealed` (slice 064): cells newly Cartographié by the player or an ally, with their terrain and base
 * coefficients `[x, y, terrain index, altitude, features, plastic, mushroom, solar, water]`; `sites_found` only for the
 * revealer.
 */
export type WorldMapRevealedEventPayload = {
  revealer_id: string
  revision: number
  cells: [number, number, number, number, number, number, number, number, number][]
  sites_found: { name: string, x: number, y: number }[]
}

/** `world:first-contact` (slice 064): the player saw a settlement of someone they had never seen. */
export type WorldFirstContactEventPayload = {
  report_id: string
  other: { player_id: string, name: string, faction_code: string }
  coordinates: { x: number, y: number }
}

/** `field-post:updated` (slices 064 / 068): a field post of the player appeared, changed, moved on, came back or ended. */
export type FieldPostUpdatedEventPayload = {
  post_id: string
  kind: string
  stance: string
  event: 'arrived' | 'advanced' | 'returned' | 'extended' | 'expired' | 'lost' | 'halted' | 'merged' | 'resumed'
    | 'ambush_on' | 'ambush_off' | 'intercept_waiting'
  coordinates: { x: number, y: number }
  report_id: string | null
}

/** `troop:movement-updated` (slice 068): an own movement was halted (`removed`), redirected or delayed by a battle. */
export type TroopMovementUpdatedEventPayload = {
  player_id: string
  movement_id: string
  event: 'removed' | 'redirected' | 'delayed'
}

/** `interception:updated` (slice 068): an interception waits on its cell, or missed (`outcome`, `report_id`). */
export type InterceptionUpdatedEventPayload = {
  player_id: string
  movement_id: string | null
  post_id: string | null
  event: 'waiting' | 'missed'
  outcome: 'target_lost' | 'too_late' | 'cell_taken' | 'never_came' | null
  report_id: string | null
}

/** `movement:incoming-withdrawn` (slice 068): drop this entry from « Entrants ». */
export type MovementIncomingWithdrawnEventPayload = {
  player_id: string
  movement_id: string
}

/**
 * `territory:post` (slice 068 §4.4): another player's troops stand on the player's territory. `grouped`: appended
 * to an unread report about the same post owner; the radio message is replaced in place with `post_count`.
 */
export type TerritoryPostEventPayload = {
  player_id: string
  report_id: string
  post_id: string
  post_owner: { id: string, name: string, alliance_tag: string | null }
  coordinates: { x: number, y: number }
  at: number
  post_count: number
  grouped: boolean
}

/**
 * `territory:passage` (slice 065): a hostile movement of another player entered the player's territory (Détection ≥ 1).
 * Only the mover, the action and the entry time: no origin, destination or troops. `grouped`: appended to an unread
 * report about the same mover, the radio message is replaced in place with `passage_count`.
 */
export type TerritoryPassageEventPayload = {
  player_id: string
  report_id: string
  movement_id: string
  mover: { id: string, name: string, alliance_tag: string | null }
  action: 'attack' | 'spy'
  entry_at: number
  passage_count: number
  grouped: boolean
}

/** `world:territory-updated` (slice 065, broadcast): claimed cells changed in these bounds. */
export type WorldTerritoryUpdatedEventPayload = {
  min_x: number
  max_x: number
  min_y: number
  max_y: number
}

/** Slice 070: who and where, in every occupation event. */
export type OccupationEventSummary = {
  id: string
  location: { kind: 'city' | 'outpost', id: string, name: string | null }
  coordinates: { x: number, y: number }
  owner_player_id: string
  occupier_player_id: string
}

/** A radio line of an occupation (slice 070 §9). */
export type OccupationAlert = 'resistance_high' | 'coverage_low' | 'revolt' | 'liberation' | 'tribute_full' | 'troops_waiting'

/** `occupation:started` (slice 070): owner, occupier and their alliances. */
export type OccupationStartedEventPayload = {
  occupation: OccupationEventSummary
  report_id: string | null
}

/** `occupation:updated` (slice 070): resistance, coverage or tribute changed, or a radio alert for this player. */
export type OccupationUpdatedEventPayload = {
  occupation: OccupationEventSummary
  resistance: number
  coverage: number | null
  tribute: { plastic: number, mushroom: number, plasma: number, water: number }
  alert: OccupationAlert | null
}

/** `occupation:ended` (slice 070): owner, occupier and their alliances. */
export type OccupationEndedEventPayload = {
  occupation: OccupationEventSummary
  reason: import('@server-core/occupation/constant').OccupationEndReason
  report_id: string | null
}

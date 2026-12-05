import type { SpyReportEntry } from '#app/port/repository/report'
import type { BuildingCode } from '#core/building/constant/code'
import type { BattleWinner } from '#core/combat/value/battle-winner'
import type { DefenseCode } from '#core/defense/constant/code'
import type { GuildExclusiveKind } from '#core/guild/constant/exclusive'
import type { GuildBonuses } from '#core/guild/type'
import type { GuildCode } from '#core/guild/constant/code'
import type { FactionCode } from '#core/faction/constant/code'
import type { TechnologyCode } from '#core/technology/constant/code'
import type { TroopEntity } from '#core/troop/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'

/** What a transport arrival did for a guild job (slice 056 « Completion triggers »). */
export type GuildTransportOutcome =
  /** Goods deposited in the requester's city; `remaining` goes home with the carriers. */
  | { kind: 'delivered', deposited: Resource, remaining: Resource }
  /** Pickup: the carriers loaded the requester's goods and left again; nothing else to do for this arrival. */
  | { kind: 'picked_up' }

/**
 * What the rest of the game asks the guild engine (slice 056): the multipliers of a player's guild, exclusive
 * dormancy, guild building levels, and the completion triggers of board jobs. Tests bind a neutral adapter.
 */
export interface GuildPort {
  bonuses(args: { player_id: string }): Promise<GuildBonuses>
  /**
   * `bonuses` of several players in one query (gathering pulse, slice 072), from technology levels the caller already
   * loaded; a player without a membership row gets the neutral bonuses.
   */
  bonusesOf(args: { players: { player_id: string, technology_levels: Partial<Record<TechnologyCode, number>> }[], at: number }): Promise<Map<string, GuildBonuses>>
  /** The player's faction and guild, for the exclusive badges of the catalogues (`null`: no guild engine). */
  membershipOf(args: { player_id: string }): Promise<{ faction_code: FactionCode, guild_code: GuildCode | null } | null>
  /** Public guild facts of a profile (slice 054): the guild in the player's faction name and the jobs delivered. */
  profile(args: { player_id: string }): Promise<{ guild_code: GuildCode, name: string, delivered: number } | null>
  /** `guild:dormant` unless the player belongs to the exclusive's guild; regular codes always pass. */
  assertUsable(args: { player_id: string, kind: GuildExclusiveKind, code: string }): Promise<void>
  /** Level of a guild building in a city, 0 while dormant for the city's owner. */
  buildingLevel(args: { city_id: string, code: BuildingCode }): Promise<number>
  /** Highest Relais routier level among the player's own cities at either end of a movement (0 when dormant). */
  relayLevel(args: { player_id: string, origin: Coordinates, destination: Coordinates }): Promise<number>
  /** Building speed multiplier of the engineers standing in a city (1 → 1.5). */
  engineerSpeed(args: { city_id: string }): Promise<number>
  /** Buildings of the city raised by « Surélévation ». */
  raisedCodes(args: { city_id: string }): Promise<string[]>

  /** Pickup jobs let a member send empty carriers to the pickup cell. */
  allowsEmptyTransport(args: { player_id: string, destination: Coordinates }): Promise<boolean>
  /** « Renfort à gages »: a taken job lets the member reinforce that same-faction city outside any alliance. */
  allowsReinforce(args: { player_id: string, city_id: string }): Promise<boolean>
  onTransportArrived(args: { player_id: string, movement: MovementEntity, troops: TroopEntity[], arrived_at: number }): Promise<GuildTransportOutcome | null>
  /** Salvage and repatriation: the collected wreckage leaves for the requester's city instead of home. */
  onCollected(args: { player_id: string, movement: MovementEntity, troops: TroopEntity[], collected: Resource, arrived_at: number }): Promise<boolean>
  onStationed(args: { player_id: string, city_id: string, arrived_at: number }): Promise<void>
  /** Slice 068: the movement carries a taken job's goods to its requester (it may not be halted nor redirected). */
  isDelivery(args: { player_id: string, movement_id: string }): Promise<boolean>
  /** Slice 068: that delivery was wiped out on the way: the job reopens and its taker is struck. */
  onDeliveryLost(args: { player_id: string, movement_id: string, at: number }): Promise<void>
  onAttackFinished(args: { player_id: string, target_city_id: string | null, winner: BattleWinner, at: number }): Promise<void>
  onSpySucceeded(args: { player_id: string, target_cell_id: string, entry: SpyReportEntry, at: number }): Promise<void>
  onExpeditionResolved(args: { player_id: string, site_id: string, fragment_ids: string[], at: number }): Promise<void>
  onExploreArrived(args: { player_id: string, destination: Coordinates, at: number }): Promise<void>
  /** After a defense: losses remembered for « Réparation », and the Atelier de réparation restores its share. */
  onDefensesLost(args: { player_id: string, city_id: string, lost: Partial<Record<DefenseCode, number>>, at: number }): Promise<Partial<Record<DefenseCode, number>>>
}

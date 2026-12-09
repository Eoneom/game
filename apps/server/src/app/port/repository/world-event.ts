import type { ExchangeResource } from '#core/exchange/value/resource'
import type { Terrain } from '#core/world/value/terrain'
import type { FactionCode } from '#core/faction/constant/code'
import type { StoredCounterCode } from '#core/objective/counter'
import type { Coordinates } from '#core/world/value/coordinates'
import type { WorldEventStatus } from '#core/world-event/constant/code'
import type {
  WorldEventClearingRecord,
  WorldEventParticipantRecord,
  WorldEventRecord,
  WorldEventSettingsRecord,
} from '#core/world-event/type'

export type NewWorldEvent = Omit<WorldEventRecord, 'id' | 'created_at'> & { id?: string }

/** A human player's city or outpost (horde targets, regions, demand). */
export type HumanSettlement = {
  kind: 'city' | 'outpost'
  id: string
  player_id: string
  name: string | null
  cell_id: string
  coordinates: Coordinates
}

export type ParticipantDelta = {
  score?: number
  horde_value_destroyed?: number
  waves_held?: number
  waves_lost?: number
  lots_sold?: number
}

/** World events (slice 053): rows, participants, settings, reports and the few cross-table reads the planner needs. */
export interface WorldEventRepository {
  create(record: NewWorldEvent): Promise<string>
  /** A story event, `ON CONFLICT DO NOTHING` on the story unique index: `null` when it already fired. */
  createStory(record: NewWorldEvent): Promise<string | null>
  getById(id: string): Promise<WorldEventRecord | null>
  /** Locks the row (`FOR UPDATE`) in the current transaction. */
  getForUpdate(id: string): Promise<WorldEventRecord | null>
  /** Conditional transition (`WHERE status IN from`): `false` when another run already moved it. */
  transition(args: { id: string, from: WorldEventStatus[], to: WorldEventStatus, finished_at?: number | null }): Promise<boolean>
  /** Writes times, region, point, params and state. */
  update(record: WorldEventRecord): Promise<void>
  listByStatuses(statuses: WorldEventStatus[]): Promise<WorldEventRecord[]>
  listRecentFinished(limit: number): Promise<WorldEventRecord[]>
  /** Rows whose next transition is due at `at`. */
  listDue(at: number): Promise<WorldEventRecord[]>
  /** Latest `starts_at` per code over non-cancelled rows. */
  lastStartsAt(): Promise<Partial<Record<string, number>>>
  /** Every story code that already has a row (fired once per world). */
  listStoryCodes(): Promise<string[]>
  /** Latest finish per code (story `after_event` triggers). */
  lastFinishedAt(): Promise<Partial<Record<string, number>>>
  /** Finished events of `codes` that ended after `since` (slice 076: the Embellies' recent sweeps). */
  listFinishedSince(args: { codes: string[], since: number }): Promise<WorldEventRecord[]>
  /** Recent environmental centres (spread). */
  listRecentRegions(args: { since: number }): Promise<Coordinates[]>

  getSettings(): Promise<WorldEventSettingsRecord>
  setSchedulerEnabled(enabled: boolean): Promise<void>

  /** Slice 076: a new Trouée (unique per event and target). */
  createClearing(record: Omit<WorldEventClearingRecord, 'created_at' | 'end_notified_at' | 'refunded_at'>): Promise<void>
  /** Every Trouée of these events, refunded ones included, oldest first. */
  listClearings(world_event_ids: string[]): Promise<WorldEventClearingRecord[]>
  /** Trouées ended at `at` whose closing was not yet handled (`end_notified_at` null, not refunded). */
  listClearingsToClose(at: number): Promise<WorldEventClearingRecord[]>
  markClearingsNotified(args: { ids: string[], at: number }): Promise<void>
  markClearingsRefunded(args: { ids: string[], at: number }): Promise<void>

  /** Adds the deltas (row created when missing): `created` tells the first participation. */
  addToParticipant(args: { world_event_id: string, player_id: string, delta: ParticipantDelta }): Promise<{ created: boolean }>
  getParticipant(args: { world_event_id: string, player_id: string }): Promise<WorldEventParticipantRecord | null>
  /** Score order (desc), then player id. */
  listParticipants(world_event_id: string): Promise<WorldEventParticipantRecord[]>
  countParticipants(world_event_ids: string[]): Promise<Record<string, number>>
  markRewarded(args: { world_event_id: string, player_ids: string[], at: number }): Promise<void>

  /** Every city and outpost of human players. */
  listHumanSettlements(): Promise<HumanSettlement[]>
  /** Human players whose last action is after `since`. */
  listActiveHumanIds(since: number): Promise<string[]>
  listHumanPlayerIds(): Promise<string[]>
  /** Σ `player_counter.value` of one code over human players. */
  sumCounter(counter: StoredCounterCode): Promise<number>
  /** Trade prices of a faction book since `since` (caravan median). */
  listTradePrices(args: { faction_code: FactionCode, resource: ExchangeResource, since: number }): Promise<number[]>
  /** Cells with no settlement and not a lake, plus settlements, to place points (caravan, convoy, relic). */
  /** Every cell with its terrain (slice 055) and whether a city or outpost stands on it. */
  listCellsForPlacement(): Promise<{ id: string, coordinates: Coordinates, terrain: Terrain, settled: boolean }[]>
  /** Horde movements of an event not yet in battle (cancel, early end). */
  listMovementIds(world_event_id: string): Promise<string[]>
  /** Horde movements still pending per event (admin). */
  countMovements(world_event_ids: string[]): Promise<Record<string, number>>

  /** Horde battle reports of a player for an event (`report_battle` with the event tag), for the horde detail. */
  listHordeBattleReports(args: { world_event_id: string, player_id: string }): Promise<{ report_id: string, city_id: string | null, wave: number, held: boolean }[]>
}

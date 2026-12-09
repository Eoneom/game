import { GenericRepository } from '#app/port/repository/generic'
import type { ReportInterceptionMetadata } from '#core/troop/interception/constant'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportBattleMetadata } from '#core/combat/type/report-battle-metadata'
import {
  ReportSpyDetectedMetadata,
  ReportSpyMetadata,
} from '#core/intel/type'
import { ReportTradeMetadata } from '#core/exchange/type'
import { Coordinates } from '#core/world/value/coordinates'
import type { ReportExpeditionMetadata } from '#core/expedition/report'
import type { ReportRelicMetadata } from '#core/relic/report'
import type { ReportGuildMetadata } from '#core/guild/report'
import type {
  ReportCaravanMetadata,
  ReportWorldEventMetadata,
} from '#core/world-event/type'
import { Resource } from '#shared/resource'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { BattleWinner } from '#core/combat/value/battle-winner'

/** One `spy` or `spy_detected` report with its `report_spy` row (slice 030). */
export type SpyReportEntry = {
  report: ReportEntity
  movement_id: string
  spy_player_id: string
  target_player_id: string | null
  metadata: ReportSpyMetadata | ReportSpyDetectedMetadata
}

/** Latest successful `spy` report of a player on one cell (map targets overlay, slice 044). */
export type SpyIntelEntry = {
  report_id: string
  recorded_at: number
  coordinates: Coordinates
  metadata: ReportSpyMetadata
}

/** One `trade` report with its `report_trade` row (slice 035). */
export type TradeReportEntry = {
  report: ReportEntity
  trade_id: string
  counterparty_player_id: string
  metadata: ReportTradeMetadata
}

/**
 * One row of the report list (slice 075): the report and what its outcome word needs, read by LEFT JOINs. `battle`
 * is `null` without a `report_battle` row, `spy` without a `report_spy` row (and for every other type).
 */
export type ReportListEntry = {
  report: ReportEntity
  battle: { perspective: ReportPerspective, winner: BattleWinner } | null
  spy: { success: boolean, aborted: boolean } | null
}

/** A `battle` report with its `report_battle` row. */
export type BattleReportEntry = {
  report: ReportEntity
  metadata: ReportBattleMetadata
}

export type ReportRepository = GenericRepository<ReportEntity> & {
  createBattleReports(args: {
    /** `null` for a horde battle: Harrow gets no report (slice 053). */
    attacker_report: ReportEntity | null
    defender_report: ReportEntity
    attacker_metadata: ReportBattleMetadata
    defender_metadata: ReportBattleMetadata
    /** `reinforcement` perspective reports, one per reinforcement owner (slice 033). */
    reinforcement_reports?: BattleReportEntry[]
  }): Promise<void>

  /** `reinforcement` arrival notice to the host with the troops' owner (slice 033). */
  createReinforcementReport(args: { report: ReportEntity, owner_player_id: string }): Promise<void>

  getReinforcementOwnerByReportId(report_id: string): Promise<string | null>

  getBattleMetadataByReportId(report_id: string): Promise<ReportBattleMetadata | null>

  /**
   * Loot of each listed battle from its attacker-perspective report (`resources`), when that report still exists
   * (read reports are purged after 30 days); battles without one are left out (slice 054 backfill).
   */
  listAttackerLootByBattleIds(battle_ids: string[]): Promise<{ battle_id: string, loot: Resource }[]>

  createSpyReports(entries: SpyReportEntry[]): Promise<void>

  createTradeReports(entries: TradeReportEntry[]): Promise<void>

  /** An `expedition` report with its `report_expedition` row (slice 049). */
  createExpeditionReport(entry: { report: ReportEntity, site_event_id: string, metadata: ReportExpeditionMetadata }): Promise<void>

  getExpeditionByReportId(report_id: string): Promise<{ site_event_id: string, metadata: ReportExpeditionMetadata } | null>

  /** A `relic` report with its `report_relic` row (slice 050). */
  createRelicReport(entry: { report: ReportEntity, copy_id: string, metadata: ReportRelicMetadata }): Promise<void>

  getRelicByReportId(report_id: string): Promise<{ copy_id: string, metadata: ReportRelicMetadata } | null>

  /** A `guild` report with its `report_guild` row (slice 056). */
  createGuildReport(entry: { report: ReportEntity, job_id: string | null, metadata: ReportGuildMetadata }): Promise<void>

  getGuildByReportId(report_id: string): Promise<{ job_id: string | null, metadata: ReportGuildMetadata } | null>

  /** A `world_event` report with its `report_world_event` row (slice 053). */
  createWorldEventReport(entry: { report: ReportEntity, world_event_id: string, metadata: ReportWorldEventMetadata }): Promise<void>

  getWorldEventByReportId(report_id: string): Promise<{ world_event_id: string, metadata: ReportWorldEventMetadata } | null>

  /** A `caravan` report with its `report_caravan` row (slice 053). */
  createCaravanReport(entry: { report: ReportEntity, metadata: ReportCaravanMetadata }): Promise<void>

  getCaravanByReportId(report_id: string): Promise<ReportCaravanMetadata | null>
  /** Slice 068: a missed interception, for the interceptor's owner. */
  createInterceptionReport(entry: { report: ReportEntity, metadata: ReportInterceptionMetadata }): Promise<void>
  getInterceptionByReportId(report_id: string): Promise<ReportInterceptionMetadata | null>

  getTradeByReportId(report_id: string): Promise<{ counterparty_player_id: string, metadata: ReportTradeMetadata } | null>

  /** Metadata of a `spy` or `spy_detected` report; the report type tells which shape it is. */
  getSpyMetadataByReportId(report_id: string): Promise<ReportSpyMetadata | ReportSpyDetectedMetadata | null>

  /** Per cell, the player's latest `spy` report with `success = true`; cells without one are left out. */
  listLatestSpyIntel(query: { player_id: string, coordinates: Coordinates[] }): Promise<SpyIntelEntry[]>

  /** Unread first, then newest first (`was_read ASC, recorded_at DESC, id DESC`, slice 075), under every filter. */
  list(query: {
    player_id: string
    limit: number
    offset: number
    was_read?: boolean
  }): Promise<{ reports: ReportListEntry[]; total: number }>

  getById(id: string): Promise<ReportEntity>

  count(query: { player_id: string, was_read: boolean }): Promise<number>

  markAllAsRead(player_id: string): Promise<void>

  deleteReadOlderThan(before: number): Promise<number>
}

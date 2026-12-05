import type { MilitiaState } from '#core/city/militia'
import type {
  OccupationLocationKind,
  TributeStock,
} from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import type {
  ReportOccupationMetadata,
  ReportOccupationSabotageMetadata,
} from '#core/occupation/report'

/** A city or a permanent outpost, as the occupation rules see it. */
export type SettlementRef = { kind: OccupationLocationKind, id: string }

/** Militia and répit stored on `city` / `outpost` (slice 070 §1.3, §7). */
export interface SettlementOccupationState {
  militia: MilitiaState
  immune_until: number | null
}

/** What the map shows of a settlement (slice 070 §11): its occupier while occupied, the end of its répit. */
export interface OccupationMapMark extends SettlementRef {
  occupier_player_id: string | null
  immune_until: number | null
}

/** `occupation` rows, the occupation reports and the militia / répit columns of settlements (slice 070). */
export interface OccupationRepository {
  findById(id: string): Promise<Occupation | null>
  /** Locks the row for the rest of the transaction. */
  findByIdForUpdate(id: string): Promise<Occupation | null>
  /** The open occupation of a place. */
  findOpenAt(place: SettlementRef): Promise<Occupation | null>
  /** The open occupation on a cell (at most one settlement per cell). */
  findOpenOnCell(cell_id: string): Promise<Occupation | null>
  listOpen(): Promise<Occupation[]>
  /** Open occupations where any of the players is the occupier. */
  listOpenByOccupiers(player_ids: string[]): Promise<Occupation[]>
  /** Open occupations of the player's places. */
  listOpenByOwner(player_id: string): Promise<Occupation[]>
  /** Open occupations of these players' places, in one query (relic effects of the gathering pulse, slice 072). */
  listOpenByOwners(player_ids: string[]): Promise<Occupation[]>
  /** The open occupations of these places, in one query (gathering pulse, slice 072). */
  listOpenAt(places: SettlementRef[]): Promise<Occupation[]>
  /** Writes only the tribute stock of these occupations, in one query (gathering pulse, slice 072). */
  saveTributes(rows: { id: string, tribute: TributeStock }[]): Promise<void>
  /** Insert or update by id. */
  save(occupation: Occupation): Promise<void>

  getSettlementState(place: SettlementRef): Promise<SettlementOccupationState>
  saveMilitia(args: SettlementRef & { state: MilitiaState }): Promise<void>
  setImmuneUntil(args: SettlementRef & { until: number | null }): Promise<void>
  /** Every city and permanent outpost (boot data step: militia full). */
  listSettlementsForMilitia(): Promise<SettlementRef[]>
  /** The places among `places` that are occupied or in their répit at `at` (map markers); others are left out. */
  listMapMarks(args: { places: SettlementRef[], at: number }): Promise<OccupationMapMark[]>

  saveReport(args: { report_id: string, metadata: ReportOccupationMetadata }): Promise<void>
  getReport(report_id: string): Promise<ReportOccupationMetadata | null>
  saveSabotageReport(args: { report_id: string, metadata: ReportOccupationSabotageMetadata }): Promise<void>
  getSabotageReport(report_id: string): Promise<ReportOccupationSabotageMetadata | null>
}

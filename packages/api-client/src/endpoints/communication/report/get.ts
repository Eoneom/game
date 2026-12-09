import type { ReportTerraformMetadata } from '@server-core/terraform/type'
import type { ReportMap } from '@server-core/world/fog/report'
import type { FactionCode } from '@server-core/faction/constant/code'
import type {
  RebaseReason,
  ReportTerritoryPassageMetadata,
  ReportTerritoryPostMetadata,
} from '@server-core/territory/type'
import type { ReportInterceptionMetadata } from '@server-core/troop/interception/constant'
import type {
  ReportOccupationMetadata,
  ReportOccupationSabotageMetadata,
} from '@server-core/occupation/report'
import { ReportBattleMetadata } from '../../../types/report-battle'
import {
  ReportSpyDetectedMetadata,
  ReportSpyMetadata,
} from '../../../types/report-spy'
import { ReportTradeMetadata } from '../../../types/report-trade'
import { ReportExpeditionMetadata } from '../../../types/report-expedition'
import { ReportRelicMetadata } from '../../../types/report-relic'
import {
  ReportCaravanMetadata,
  ReportWorldEventMetadata,
} from '../../../types/report-world-event'
import type { ReportGuildMetadata } from '../../../types/report-guild'
import { ReportType } from '@server-core/communication/value/report-type'
import { TroopCode } from '@server-core/troop/constant/code'
import { GenericResponse } from '../../../response'
import { Coordinates } from '../../shared/coordinates'
import { Resource } from '../../shared/resource'

export interface CommunicationGetReportRequest {
  report_id: string
}

export interface CommunicationGetReportDataResponse {
  id: string
  type: ReportType
  recorded_at: number
  destination: Coordinates
  origin: Coordinates
  was_read: boolean
  troops: {
    code: TroopCode
    count: number
  }[]
  resources: Resource
  remaining_resources: Resource
  battle?: ReportBattleMetadata
  /** Battle reports: `[TAG] Name` of both sides (slice 033). */
  battle_players?: {
    attacker_name: string
    defender_name: string
  }
  /** `delivery` reports: whose resource route unloaded in the city (slice 061); `sender_name` is `[TAG] Name`. */
  delivery?: {
    sender_player_id: string
    sender_name: string
    route_name: string
  }
  /** `terraform` reports: a run finished or an order cancelled (slice 060). */
  terraform?: ReportTerraformMetadata
  /** `reinforcement` reports: who stationed the troops in the city (slice 033). */
  reinforcement?: {
    owner_player_id: string
    owner_name: string
  }
  /** `spy` reports (slice 030). */
  spy?: ReportSpyMetadata
  /** `spy_detected` reports (slice 030). */
  spy_detected?: ReportSpyDetectedMetadata
  /** `trade` reports (slice 035). */
  trade?: ReportTradeMetadata
  /** `expedition` reports (slice 049). */
  expedition?: ReportExpeditionMetadata
  /** `relic` reports (slice 050). */
  relic?: ReportRelicMetadata
  /** `world_event` reports (slice 053). */
  world_event?: ReportWorldEventMetadata
  /** `caravan` reports (slice 053). */
  caravan?: ReportCaravanMetadata
  /** `guild` reports (slice 056). */
  guild?: ReportGuildMetadata
  /** `exploration` and `expedition` reports: cells mapped, sites found, first contacts, outcome (slice 064). */
  map?: ReportMap
  /** `contact` reports: « Premier contact » (slice 064); `other_name` is `[TAG] Name`. */
  contact?: {
    other_player_id: string | null
    other_name: string
    coordinates: Coordinates
    kind: 'city' | 'outpost'
    faction_code: FactionCode
  }
  /** `territory_passage` reports: the mover and one entry per passage (action, entry time), nothing else (slice 065). */
  territory_passage?: ReportTerritoryPassageMetadata
  /** `territory_post` reports: the post owner and one line per post on the reader's land (slice 068 §4.4). */
  territory_post?: ReportTerritoryPostMetadata
  /** `interception` reports: why it failed and where (slice 068 §10); `target_owner_name` is `[TAG] Name`. */
  interception?: ReportInterceptionMetadata & { target_owner_name: string | null }
  /** `rebase` reports: why the troops came back (slice 065); `claimant` for `territory_claimed`. */
  rebase?: { reason: RebaseReason, claimant: { id: string, name: string, alliance_tag: string | null } | null }
  /** `occupation` reports (slice 070): a start, an end or a policy change; names are `[TAG] Name`. */
  occupation?: ReportOccupationMetadata & { owner_name: string, occupier_name: string }
  /** `occupation_sabotage` reports (slice 070): the garrison's losses of the last 6 h and the resistance trend. */
  occupation_sabotage?: ReportOccupationSabotageMetadata & { owner_name: string, occupier_name: string }
  /** `upkeep` reports (slice 077): low reserves, shortage, desertions, supply restored. */
  upkeep?: import('@server-core/troop/view').ReportUpkeepMetadata
}

export type CommunicationGetReportResponse = GenericResponse<CommunicationGetReportDataResponse>

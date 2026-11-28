import type {
  GuildCode,
  GuildServiceCode,
} from '#core/guild/constant/code'
import type { Resource } from '#shared/resource'

/** What a `guild` report tells (slice 056 §7). */
export type GuildReportEvent =
  | 'taken'
  | 'delivered'
  | 'failed'
  | 'reopened'
  | 'abandoned'
  | 'cancelled'
  | 'expired'
  | 'boost_faded'

/** `report_guild.metadata_json`. */
export interface ReportGuildMetadata {
  event: GuildReportEvent
  /** Who reads it: the job's requester or its taker (a fade report has neither). */
  role: 'requester' | 'taker' | 'member'
  guild_code: GuildCode
  guild_name: string
  service_code?: GuildServiceCode
  service_name?: string
  other_player?: { id: string, name: string } | null
  /** Water paid to the taker after the 5 % tax, or refunded to the requester. */
  water?: number
  tax?: number
  refund?: Partial<Resource>
  /** Free text: what was delivered (« 3 ingénieurs sont restés 6 h », « +1 niveau en Architecture »…). */
  detail?: string
  strike?: boolean
}

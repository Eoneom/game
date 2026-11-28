import type { GuildCode, GuildServiceCode } from '@server-core/guild/constant/code'
import { Resource } from '../endpoints/shared/resource'

export type ReportGuildEvent = 'taken' | 'delivered' | 'failed' | 'reopened' | 'abandoned' | 'cancelled' | 'expired' | 'boost_faded'

/** `guild` report details (slice 056 §7). */
export interface ReportGuildMetadata {
  job_id: string | null
  event: ReportGuildEvent
  role: 'requester' | 'taker' | 'member'
  guild_code: GuildCode
  guild_name: string
  service_code?: GuildServiceCode
  service_name?: string
  other_player?: { id: string, name: string } | null
  water?: number
  tax?: number
  refund?: Partial<Resource>
  detail?: string
  strike?: boolean
}

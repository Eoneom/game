import { REPORT_CLEANUP_QUEUE } from '#adapter/job-queue/communication/cleanup-old-read-reports'
import { CHAT_CLEANUP_QUEUE } from '#adapter/job-queue/communication/cleanup-chat'
import { RANKING_COMPUTE_QUEUE } from '#adapter/job-queue/ranking/compute'
import { EXCHANGE_ORDER_EXPIRE_QUEUE } from '#adapter/job-queue/exchange/expire'
import { BATTLE_RECORD_BACKFILL_QUEUE } from '#adapter/job-queue/player/battle-record-backfill'
import { SYSTEM_PLAYER_TICK_QUEUE } from '#adapter/job-queue/player/system-tick'
import { OBJECTIVE_RECOMPUTE_QUEUE } from '#adapter/job-queue/objective/recompute'
import { SITE_MAINTAIN_QUEUE } from '#adapter/job-queue/exploration/site-maintain'
import { WORLD_EVENT_TICK_QUEUE } from '#adapter/job-queue/world-event/jobs'
import { OCCUPATION_TICK_QUEUE } from '#adapter/job-queue/occupation/jobs'
import { GUILD_BOOST_FADE_QUEUE, GUILD_TICK_QUEUE } from '#adapter/job-queue/guild/jobs'
import { ROUTE_CHECK_QUEUE } from '#adapter/job-queue/route/check'
import { SESSION_PURGE_QUEUE } from '#adapter/job-queue/auth/purge-sessions'
import { TROOP_UPKEEP_QUEUE } from '#adapter/job-queue/troop/upkeep'

/**
 * Slice 072 follow-up: polling of rare queues.
 *
 * pg-boss polls each worker's queue every 2 s by default, about 30 queries a minute per queue, whether jobs are due
 * or not. The queues below hold sweeps and maintenance jobs that run every minute at most, and no player watches
 * a countdown for them, so they are polled less often. A job there may start up to this many seconds after its
 * `startAfter`; the sweeps reschedule from their own planned time, so the delay does not add up.
 *
 * Every other queue keeps the 2 s default: building, research, recruitment and defence finishes, movements and
 * combat, gathers, relics, terraforming, world-event transitions and horde waves, field posts and site events.
 */
export const RARE_QUEUE_POLLING_SECONDS = {
  // Once a day, or once at boot.
  [REPORT_CLEANUP_QUEUE]: 60,
  [CHAT_CLEANUP_QUEUE]: 60,
  [SESSION_PURGE_QUEUE]: 60,
  [GUILD_BOOST_FADE_QUEUE]: 60,
  [BATTLE_RECORD_BACKFILL_QUEUE]: 60,
  // Every 5 minutes to every hour, or on demand.
  [RANKING_COMPUTE_QUEUE]: 30,
  [EXCHANGE_ORDER_EXPIRE_QUEUE]: 30,
  [OBJECTIVE_RECOMPUTE_QUEUE]: 30,
  [SITE_MAINTAIN_QUEUE]: 30,
  [WORLD_EVENT_TICK_QUEUE]: 30,
  [OCCUPATION_TICK_QUEUE]: 30,
  [ROUTE_CHECK_QUEUE]: 30,
  // Every minute.
  [SYSTEM_PLAYER_TICK_QUEUE]: 15,
  [GUILD_TICK_QUEUE]: 15,
  [TROOP_UPKEEP_QUEUE]: 15,
} as const

type RareQueue = keyof typeof RARE_QUEUE_POLLING_SECONDS

export type RareQueueWorkOptions = { includeMetadata: true, pollingIntervalSeconds: number }

/** Worker options of a rare queue: job metadata, as every worker here, and its slower polling. */
export const rareQueueWorkOptions = (queue: RareQueue): RareQueueWorkOptions => ({
  includeMetadata: true,
  pollingIntervalSeconds: RARE_QUEUE_POLLING_SECONDS[queue],
})

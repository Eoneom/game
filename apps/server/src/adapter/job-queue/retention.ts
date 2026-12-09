import type { PgBoss } from 'pg-boss'
import type { AppLogger } from '#app/port/logger'
import { PGBOSS_SCHEMA } from '#adapter/job-queue/context'
import { CITY_RESOURCES_GATHER_QUEUE } from '#adapter/job-queue/city/gather'
import { OUTPOST_RESOURCES_GATHER_QUEUE } from '#adapter/job-queue/outpost/gather'
import { SYSTEM_PLAYER_TICK_QUEUE } from '#adapter/job-queue/player/system-tick'
import { GUILD_TICK_QUEUE } from '#adapter/job-queue/guild/jobs'
import { WORLD_EVENT_TICK_QUEUE } from '#adapter/job-queue/world-event/jobs'
import { OCCUPATION_TICK_QUEUE } from '#adapter/job-queue/occupation/jobs'
import { ROUTE_CHECK_QUEUE } from '#adapter/job-queue/route/check'
import { SITE_MAINTAIN_QUEUE } from '#adapter/job-queue/exploration/site-maintain'
import { TERRITORY_PASSAGE_QUEUE } from '#adapter/job-queue/territory/passage'
import { FIELD_ENCOUNTER_QUEUE } from '#adapter/job-queue/troop/encounter'
import { TROOP_UPKEEP_QUEUE } from '#adapter/job-queue/troop/upkeep'

/** Slice 072 §1: finished jobs of the high-frequency queues are deleted after one hour. */
export const SHORT_RETENTION_SECONDS = 3600

/**
 * How often pg-boss runs its deletion for each queue. Its default is 24 h, which would keep a day of
 * 5-second gather jobs whatever `deleteAfterSeconds` says; 5 minutes keeps the table near one hour of them.
 */
export const JOB_MAINTENANCE_INTERVAL_SECONDS = 300

/**
 * The high-frequency queues (slice 072 §1), with their pace at `GAME_TIME_SCALE=1`. Every other queue keeps
 * pg-boss's default of 7 days: they are rare and useful when investigating.
 */
export const SHORT_RETENTION_QUEUES: readonly string[] = [
  CITY_RESOURCES_GATHER_QUEUE, // every 5 s
  OUTPOST_RESOURCES_GATHER_QUEUE, // every 5 s
  SYSTEM_PLAYER_TICK_QUEUE, // every minute
  GUILD_TICK_QUEUE, // every minute
  TROOP_UPKEEP_QUEUE, // every game minute (slice 077)
  WORLD_EVENT_TICK_QUEUE, // every 5 min
  ROUTE_CHECK_QUEUE, // every 5 min
  OCCUPATION_TICK_QUEUE, // every 10 game minutes
  SITE_MAINTAIN_QUEUE, // every 30 min
  TERRITORY_PASSAGE_QUEUE, // one per movement crossing a territory
  FIELD_ENCOUNTER_QUEUE, // one per crossing of movements in the field
]

type RetentionBoss = Pick<PgBoss, 'updateQueue' | 'getDb'>

/**
 * At boot, after `createQueue` (which never changes an existing queue):
 * 1. `updateQueue` sets `deleteAfterSeconds` on each high-frequency queue; pg-boss copies it into every new job.
 * 2. Finished jobs created before that still carry the old 7 days in their own row, so they get the short
 *    retention too, and pg-boss's maintenance deletes them at its next pass. Only finished jobs are touched
 *    (`state > 'active'`: completed, cancelled, failed); once aligned, the update finds nothing.
 * Both steps are idempotent.
 */
export const applyShortJobRetention = async (
  boss: RetentionBoss,
  logger: AppLogger
): Promise<void> => {
  for (const queue of SHORT_RETENTION_QUEUES) {
    await boss.updateQueue(queue, { deleteAfterSeconds: SHORT_RETENTION_SECONDS })
  }

  // A cleanup of pg-boss's own rows: when it fails, old jobs simply age out after their 7 days, so boot goes on.
  let finished_jobs_aligned: number | null = null
  try {
    const { rows } = await boss.getDb().executeSql(
      `WITH aligned AS (
        UPDATE ${PGBOSS_SCHEMA}.job
        SET deletion_seconds = $2
        WHERE name = ANY($1::text[])
          AND state > 'active'
          AND deletion_seconds > $2
        RETURNING 1
      )
      SELECT count(*)::int AS count FROM aligned`,
      [ [ ...SHORT_RETENTION_QUEUES ], SHORT_RETENTION_SECONDS ]
    )
    finished_jobs_aligned = Number(rows[0]?.count ?? 0)
  } catch (err) {
    logger.warn('aligning the retention of finished jobs failed', { err })
  }

  logger.info('short job retention applied', {
    queues: SHORT_RETENTION_QUEUES.length,
    delete_after_seconds: SHORT_RETENTION_SECONDS,
    finished_jobs_aligned,
  })
}

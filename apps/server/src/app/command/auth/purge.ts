import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import {
  SESSION_IDLE_LIFETIME_MS, SESSION_PURGE_INTERVAL_MS
} from '#core/auth/constant'
import { now } from '#shared/time'

/** Daily job `auth.session.purge` (slice 062): deletes expired sessions, then plans the next run. */
export async function purgeExpiredSessions(): Promise<void> {
  return runCommand('auth:purge', async () => {
    const repository = Factory.getRepository()
    const job_queue = Factory.getJobQueue()
    const logger = Factory.getLogger('app:command:auth:purge')
    const at = now()

    const deleted_count = await repository.auth.deleteExpired({
      at,
      idle_before: at - SESSION_IDLE_LIFETIME_MS
    })
    logger.info('purged expired sessions', { deleted_count })

    await job_queue.scheduleSessionPurge({ execute_at: at + SESSION_PURGE_INTERVAL_MS })
  })
}

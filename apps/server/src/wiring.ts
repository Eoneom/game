import { Factory } from '#app/factory'
import { PostgresRepository } from '#adapter/database/repository'
import {
  afterCommit,
  withTransaction
} from '#adapter/database/context'
import { createJobQueue } from '#adapter/job-queue'
import {
  createStdoutLogger,
  createTickLogger
} from '#adapter/logger'
import { LockInMemory } from '#adapter/lock'
import { RateLimiterInMemory } from '#adapter/rate-limiter'
import { CryptoRandomSource } from '#adapter/exploration/random'
import { TransactionalObjectiveRecorder } from '#adapter/objective/recorder'
import { RepositoryBattleRecordPort } from '#adapter/battle-record'
import { serverBuildId } from '#adapter/build-id'
import { getAdminPlayerNamesFromEnv } from '#adapter/admin/player-names'
import { webDistDir } from '#web/config'

/**
 * The composition root (slice 073 §5): the one place that picks the infrastructure adapters and registers them in
 * `Factory`. The server entry, the scripts and the vitest setup call it before anything else. Each provider runs on the
 * getter's first use, so wiring connects to nothing; calling it again re-registers the same providers.
 */
export const wireServer = (): void => {
  Factory.wire({
    repository: () => new PostgresRepository(),
    jobQueue: () => createJobQueue({ logger: Factory.getLogger('job-queue') }),
    logger: component => createStdoutLogger(component),
    tickLogger: component => createTickLogger(component),
    lock: () => new LockInMemory({ logger: Factory.getLogger('lock') }),
    rateLimiter: () => new RateLimiterInMemory(),
    randomSource: () => new CryptoRandomSource(),
    objectiveRecorder: () => new TransactionalObjectiveRecorder(),
    battleRecord: () => new RepositoryBattleRecordPort(),
    transaction: () => ({
      run: withTransaction,
      afterCommit,
    }),
    // Read once by the reader itself (slice 063 `server_version`).
    buildId: () => serverBuildId(webDistDir()),
    adminPlayerNames: () => getAdminPlayerNamesFromEnv(),
  })
}

import { PostgresRepository } from '#adapter/database/repository'
import { Repository } from '#app/port/repository/generic'
import { AppLogger } from '#app/port/logger'
import {
  createStdoutLogger,
  createTickLogger
} from '#adapter/logger'
import { Lock } from '#app/port/lock'
import { LockInMemory } from '#adapter/lock'
import { AppEventBus } from '#app/event-bus'
import { JobQueue } from '#app/port/job-queue'
import { createJobQueue } from '#adapter/job-queue'
import { withTransaction } from '#adapter/database/context'
import { getAdminPlayerNamesFromEnv } from '#adapter/admin/player-names'
import { RateLimiter } from '#app/port/rate-limiter'
import { RateLimiterInMemory } from '#adapter/rate-limiter'
import { WorldEventPort } from '#app/port/world-event'
import { NoopWorldEventPort } from '#adapter/world-event'
import { BattleRecordPort } from '#app/port/battle-record'
import { RepositoryBattleRecordPort } from '#adapter/battle-record'
import { PlayerAchievementPort } from '#app/port/player-achievement'
import { EmptyPlayerAchievementPort } from '#adapter/player-achievement'

export class Factory {
  private static repository: Repository
  private static lock: Lock
  private static eventBus: AppEventBus
  private static jobQueue: JobQueue
  private static rateLimiter: RateLimiter
  private static worldEvent: WorldEventPort
  private static battleRecord: BattleRecordPort
  private static playerAchievement: PlayerAchievementPort

  static getRepository(): Repository {
    if (!this.repository) {
      this.repository = new PostgresRepository()
    }

    return this.repository
  }

  static getLogger(component: string): AppLogger {
    return createStdoutLogger(component)
  }

  static getTickLogger(component: string): AppLogger {
    return createTickLogger(component)
  }

  static getLock(): Lock {
    if (!this.lock) {
      this.lock = new LockInMemory({ logger: this.getLogger('lock') })
    }

    return this.lock
  }

  static getEventBus(): AppEventBus {
    if (!this.eventBus) {
      this.eventBus = new AppEventBus({ logger: this.getLogger('event-bus') })
    }

    return this.eventBus
  }

  static getJobQueue(): JobQueue {
    if (!this.jobQueue) {
      this.jobQueue = createJobQueue({ logger: this.getLogger('job-queue') })
    }

    return this.jobQueue
  }

  static getRateLimiter(): RateLimiter {
    if (!this.rateLimiter) {
      this.rateLimiter = new RateLimiterInMemory()
    }

    return this.rateLimiter
  }

  /** World event hooks (slice 053); a no-op adapter until world events ship. */
  static getWorldEventPort(): WorldEventPort {
    if (!this.worldEvent) {
      this.worldEvent = new NoopWorldEventPort()
    }

    return this.worldEvent
  }

  /** Battle record reads (slice 054), also used by slice 052. */
  static getBattleRecordPort(): BattleRecordPort {
    if (!this.battleRecord) {
      this.battleRecord = new RepositoryBattleRecordPort()
    }

    return this.battleRecord
  }

  /** Public achievements shown on profiles (slice 054); an empty adapter until achievements ship (slice 052). */
  static getPlayerAchievementPort(): PlayerAchievementPort {
    if (!this.playerAchievement) {
      this.playerAchievement = new EmptyPlayerAchievementPort()
    }

    return this.playerAchievement
  }

  static runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
    return withTransaction(fn)
  }

  static getAdminPlayerNames(): string[] {
    return getAdminPlayerNamesFromEnv()
  }
}

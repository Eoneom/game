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
import {
  afterCommit,
  withTransaction
} from '#adapter/database/context'
import { getAdminPlayerNamesFromEnv } from '#adapter/admin/player-names'
import { RateLimiter } from '#app/port/rate-limiter'
import { RateLimiterInMemory } from '#adapter/rate-limiter'
import { WorldEventPort } from '#app/port/world-event'
import { NoopWorldEventPort } from '#adapter/world-event'
import { BattleRecordPort } from '#app/port/battle-record'
import { RepositoryBattleRecordPort } from '#adapter/battle-record'
import { PlayerAchievementPort } from '#app/port/player-achievement'
import { ObjectivePlayerAchievementPort } from '#adapter/player-achievement'
import { ObjectiveRecorder } from '#app/port/objective-recorder'
import { TransactionalObjectiveRecorder } from '#adapter/objective/recorder'
import { StoryStatePort } from '#app/port/story-state'
import { EmptyStoryStatePort } from '#adapter/objective/story-state'
import { StoryGrantPort } from '#app/port/story-grant'
import { LoggingStoryGrantPort } from '#adapter/objective/story-grant'

export class Factory {
  private static repository: Repository
  private static lock: Lock
  private static eventBus: AppEventBus
  private static jobQueue: JobQueue
  private static rateLimiter: RateLimiter
  private static worldEvent: WorldEventPort
  private static battleRecord: BattleRecordPort
  private static playerAchievement: PlayerAchievementPort
  private static objectiveRecorder: ObjectiveRecorder
  private static storyState: StoryStatePort
  private static storyGrant: StoryGrantPort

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

  /** Public achievements shown on profiles (slice 054), from slice 052. */
  static getPlayerAchievementPort(): PlayerAchievementPort {
    if (!this.playerAchievement) {
      this.playerAchievement = new ObjectivePlayerAchievementPort()
    }

    return this.playerAchievement
  }

  /** Counters of game facts for objectives and achievements (slice 052). */
  static getObjectiveRecorder(): ObjectiveRecorder {
    if (!this.objectiveRecorder) {
      this.objectiveRecorder = new TransactionalObjectiveRecorder()
    }

    return this.objectiveRecorder
  }

  /** Replaces the recorder (tests default to a no-op one, see `test-support/vitest-setup.ts`). */
  static setObjectiveRecorder(recorder: ObjectiveRecorder): void {
    this.objectiveRecorder = recorder
  }

  /** Story state read by the `story:*` metrics (slice 052); answers false / 0 until slices 049 and 050 ship. */
  static getStoryStatePort(): StoryStatePort {
    if (!this.storyState) {
      this.storyState = new EmptyStoryStatePort()
    }

    return this.storyState
  }

  /** Grants of claimed story quests (slice 052); a logged no-op until slice 049 ships. */
  static getStoryGrantPort(): StoryGrantPort {
    if (!this.storyGrant) {
      this.storyGrant = new LoggingStoryGrantPort()
    }

    return this.storyGrant
  }

  static runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
    return withTransaction(fn)
  }

  /**
   * Runs `fn` once the current transaction commits, in registration order; dropped on rollback; at once outside a
   * transaction (slice 052). Errors are logged, never thrown back into the committed command.
   */
  static afterCommit(fn: () => void): void {
    afterCommit(() => {
      try {
        fn()
      } catch (err) {
        this.getLogger('adapter:after-commit').error('after-commit callback failed', { err })
      }
    })
  }

  static getAdminPlayerNames(): string[] {
    return getAdminPlayerNamesFromEnv()
  }
}

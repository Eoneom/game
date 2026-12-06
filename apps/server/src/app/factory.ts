import { Repository } from '#app/port/repository/generic'
import { AppLogger } from '#app/port/logger'
import { Lock } from '#app/port/lock'
import { AppEventBus } from '#app/event-bus'
import { JobQueue } from '#app/port/job-queue'
import type { TransactionPort } from '#app/port/transaction'
import { RateLimiter } from '#app/port/rate-limiter'
import { WorldEventPort } from '#app/port/world-event'
import { createWorldEventService } from '#app/service/world-event/create'
import type { WorldEventService } from '#app/service/world-event'
import { BattleRecordPort } from '#app/port/battle-record'
import { PlayerAchievementPort } from '#app/port/player-achievement'
import { ObjectivePlayerAchievementPort } from '#app/service/objective/player-achievement'
import { ObjectiveRecorder } from '#app/port/objective-recorder'
import { StoryStatePort } from '#app/port/story-state'
import { JournalStoryStatePort } from '#app/service/exploration/story-state'
import { StoryGrantPort } from '#app/port/story-grant'
import { JournalStoryGrantPort } from '#app/service/exploration/story-grant'
import { RandomSource } from '#app/port/random'
import { RelicExcavationPort } from '#app/port/relic-excavation'
import { RelicEngineExcavationPort } from '#app/service/exploration/relic-excavation'
import { RelicPort } from '#app/port/relic'
import { EngineRelicPort } from '#app/service/relic/engine'
import { RelicWorldPort } from '#app/port/relic-world'
import { EngineRelicWorldPort } from '#app/service/relic/world'
import type { RoutePort } from '#app/port/route'
import { TerrainRoutePort } from '#app/service/route/terrain'
import type { GuildPort } from '#app/port/guild'
import { EngineGuildPort } from '#app/service/guild/engine'
import type { ResourceRoutePort } from '#app/port/resource-route'
import { EngineResourceRoutePort } from '#app/service/resource-route/engine'
import type { TerraformPort } from '#app/port/terraform'
import type { FogPort } from '#app/port/fog'
import { EngineFogPort } from '#app/service/fog/engine'
import type { TerritoryPort } from '#app/port/territory'
import { EngineTerritoryPort } from '#app/service/territory/engine'
import type { FieldPort } from '#app/port/field'
import { EngineFieldPort } from '#app/service/field/engine'
import type { OccupationPort } from '#app/port/occupation'
import { EngineOccupationPort } from '#app/service/occupation/engine'
import { EngineTerraformPort } from '#app/service/terraform/engine'
import {
  RELIC_CONTENT,
  type RelicContent
} from '#content/relics/index'
import {
  EXPLORATION_CONTENT,
  type ExplorationContent
} from '#content/exploration/index'

/**
 * The infrastructure behind the ports (slice 073 §5). The composition root (`src/wiring.ts`, `wireServer()`) picks the
 * adapters and registers them here; `Factory` calls each provider on first use, so nothing connects at registration.
 */
export type InfrastructureProviders = {
  repository: () => Repository
  jobQueue: () => JobQueue
  logger: (component: string) => AppLogger
  tickLogger: (component: string) => AppLogger
  lock: () => Lock
  rateLimiter: () => RateLimiter
  randomSource: () => RandomSource
  objectiveRecorder: () => ObjectiveRecorder
  battleRecord: () => BattleRecordPort
  transaction: () => TransactionPort
  buildId: () => string | null
  adminPlayerNames: () => string[]
}

/**
 * The service locator of `app/` (slice 073 §5). Infrastructure getters return what `wireServer()` registered, created
 * once on first use; a getter whose provider was never registered throws `factory: <name> is not wired`. App-level
 * getters (feature ports, the world event service, the event bus, content) build their `app/` implementation here.
 */
export class Factory {
  private static providers: Partial<InfrastructureProviders> = {}
  private static repository: Repository
  private static lock: Lock
  private static eventBus: AppEventBus
  // `scripts/ai-simulate.ts` swaps this field for its in-memory queue.
  private static jobQueue: JobQueue
  private static rateLimiter: RateLimiter
  private static transaction: TransactionPort
  private static worldEvent: WorldEventService
  private static battleRecord: BattleRecordPort
  private static playerAchievement: PlayerAchievementPort
  private static objectiveRecorder: ObjectiveRecorder
  private static storyState: StoryStatePort
  private static storyGrant: StoryGrantPort
  private static randomSource: RandomSource
  private static relicExcavation: RelicExcavationPort
  private static explorationContent: ExplorationContent
  private static relic: RelicPort
  private static relicWorld: RelicWorldPort
  private static relicContent: RelicContent
  private static route: RoutePort
  private static guild: GuildPort
  private static resourceRoute: ResourceRoutePort
  private static terraform: TerraformPort
  private static fog: FogPort
  private static territory: TerritoryPort
  private static field: FieldPort
  private static occupation: OccupationPort

  /** Registers the infrastructure providers (called by `wireServer()`). Again is harmless: built instances stay. */
  static wire(providers: InfrastructureProviders): void {
    this.providers = { ...providers }
  }

  private static provider<K extends keyof InfrastructureProviders>(name: K): InfrastructureProviders[K] {
    const provider = this.providers[name]
    if (!provider) {
      throw new Error(`factory: ${name} is not wired`)
    }

    return provider
  }

  static getRepository(): Repository {
    if (!this.repository) {
      this.repository = this.provider('repository')()
    }

    return this.repository
  }

  static getLogger(component: string): AppLogger {
    return this.provider('logger')(component)
  }

  static getTickLogger(component: string): AppLogger {
    return this.provider('tickLogger')(component)
  }

  static getLock(): Lock {
    if (!this.lock) {
      this.lock = this.provider('lock')()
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
      this.jobQueue = this.provider('jobQueue')()
    }

    return this.jobQueue
  }

  static getRateLimiter(): RateLimiter {
    if (!this.rateLimiter) {
      this.rateLimiter = this.provider('rateLimiter')()
    }

    return this.rateLimiter
  }

  /** World event hooks called by earlier slices (048 wreckage, 050 relics), bound to `WorldEventService` (slice 053). */
  static getWorldEventPort(): WorldEventPort {
    return this.getWorldEventService()
  }

  /** World events (slice 053): the port plus the environment hooks served from the modifier cache. */
  static getWorldEventService(): WorldEventService {
    if (!this.worldEvent) {
      this.worldEvent = createWorldEventService()
    }

    return this.worldEvent
  }

  /** Battle record reads (slice 054), also used by slice 052. */
  static getBattleRecordPort(): BattleRecordPort {
    if (!this.battleRecord) {
      this.battleRecord = this.provider('battleRecord')()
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
      this.objectiveRecorder = this.provider('objectiveRecorder')()
    }

    return this.objectiveRecorder
  }

  /** Replaces the recorder (tests default to a no-op one, see `test-support/vitest-setup.ts`). */
  static setObjectiveRecorder(recorder: ObjectiveRecorder): void {
    this.objectiveRecorder = recorder
  }

  /** Story state read by the `story:*` metrics (slice 052), from the Journal (slice 049); relics answer false until 050. */
  static getStoryStatePort(): StoryStatePort {
    if (!this.storyState) {
      this.storyState = new JournalStoryStatePort()
    }

    return this.storyState
  }

  /** Grants of claimed story quests (slice 052): the next fragment or site of a chain (slice 049). */
  static getStoryGrantPort(): StoryGrantPort {
    if (!this.storyGrant) {
      this.storyGrant = new JournalStoryGrantPort()
    }

    return this.storyGrant
  }

  /** Server-side randomness of exploration (slice 049); tests inject their own. */
  static getRandomSource(): RandomSource {
    if (!this.randomSource) {
      this.randomSource = this.provider('randomSource')()
    }

    return this.randomSource
  }

  static setRandomSource(source: RandomSource): void {
    this.randomSource = source
  }

  /** Relic digs of dig and surfacing site events (slice 049 → 050), answered by the relic engine. */
  static getRelicExcavationPort(): RelicExcavationPort {
    if (!this.relicExcavation) {
      this.relicExcavation = new RelicEngineExcavationPort()
    }

    return this.relicExcavation
  }

  /** Relic effects for the modifier hooks, spy reveals and capture theft (slice 050); tests bind a neutral one. */
  static getRelicPort(): RelicPort {
    if (!this.relic) {
      this.relic = new EngineRelicPort()
    }

    return this.relic
  }

  static setRelicPort(port: RelicPort): void {
    this.relic = port
  }

  /** Fastest paths over the terrain (slice 055 §4). */
  static getRoutePort(): RoutePort {
    if (!this.route) {
      this.route = new TerrainRoutePort()
    }

    return this.route
  }

  static setRoutePort(port: RoutePort): void {
    this.route = port
  }

  /** Guild bonuses, dormancy and board triggers (slice 056); tests bind a neutral one. */
  static getGuildPort(): GuildPort {
    if (!this.guild) {
      this.guild = new EngineGuildPort()
    }

    return this.guild
  }

  static setGuildPort(port: GuildPort): void {
    this.guild = port
  }

  /** Route reservations and the hooks of trips, battles and alliances (slice 061); tests bind a neutral one. */
  static getResourceRoutePort(): ResourceRoutePort {
    if (!this.resourceRoute) {
      this.resourceRoute = new EngineResourceRoutePort()
    }

    return this.resourceRoute
  }

  static setResourceRoutePort(port: ResourceRoutePort): void {
    this.resourceRoute = port
  }

  /** Spy report improvements and the battle hook of terraforming (slice 060); tests bind a neutral one. */
  static getTerraformPort(): TerraformPort {
    if (!this.terraform) {
      this.terraform = new EngineTerraformPort()
    }

    return this.terraform
  }

  static setTerraformPort(port: TerraformPort): void {
    this.terraform = port
  }

  /** Reveals, knowledge, field posts and settlement hooks of the fog (slice 064); tests bind a neutral one. */
  static getFogPort(): FogPort {
    if (!this.fog) {
      this.fog = new EngineFogPort()
    }

    return this.fog
  }

  static setFogPort(port: FogPort): void {
    this.fog = port
  }

  /** Claims, building ban, settlement hooks and passages of the territory (slice 065); tests bind a neutral one. */
  static getTerritoryPort(): TerritoryPort {
    if (!this.territory) {
      this.territory = new EngineTerritoryPort()
    }

    return this.territory
  }

  static setTerritoryPort(port: TerritoryPort): void {
    this.territory = port
  }

  /** Encounters on planned paths and posts left by battles (slice 068); tests bind a neutral one. */
  static getFieldPort(): FieldPort {
    if (!this.field) {
      this.field = new EngineFieldPort()
    }

    return this.field
  }

  static setFieldPort(port: FieldPort): void {
    this.field = port
  }

  /** Militia, répit, owner restrictions, tribute and arrivals of occupations (slice 070); tests bind a neutral one. */
  static getOccupationPort(): OccupationPort {
    if (!this.occupation) {
      this.occupation = new EngineOccupationPort()
    }

    return this.occupation
  }

  static setOccupationPort(port: OccupationPort): void {
    this.occupation = port
  }

  /** « Résurgence » surfacing sites for world events (slice 050 → 053). */
  static getRelicWorldPort(): RelicWorldPort {
    if (!this.relicWorld) {
      this.relicWorld = new EngineRelicWorldPort()
    }

    return this.relicWorld
  }

  /** The authored relics (slices 050 / 051). */
  static getRelicContent(): RelicContent {
    if (!this.relicContent) {
      this.relicContent = RELIC_CONTENT
    }

    return this.relicContent
  }

  /** The authored exploration content (slices 049 / 051); tests may swap in a fixture pack. */
  static getExplorationContent(): ExplorationContent {
    if (!this.explorationContent) {
      this.explorationContent = EXPLORATION_CONTENT
    }

    return this.explorationContent
  }

  static setExplorationContent(content: ExplorationContent): void {
    this.explorationContent = content
  }

  private static transactions(): TransactionPort {
    if (!this.transaction) {
      this.transaction = this.provider('transaction')()
    }

    return this.transaction
  }

  static runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
    return this.transactions().run(fn)
  }

  /**
   * Runs `fn` once the current transaction commits, in registration order; dropped on rollback; at once outside a
   * transaction (slice 052). Errors are logged, never thrown back into the committed command.
   */
  static afterCommit(fn: () => void): void {
    this.transactions().afterCommit(() => {
      try {
        fn()
      } catch (err) {
        this.getLogger('adapter:after-commit').error('after-commit callback failed', { err })
      }
    })
  }

  static getAdminPlayerNames(): string[] {
    return this.provider('adminPlayerNames')()
  }

  /** The server's build id (slice 063 `server_version`), `null` when unknown. Read once. */
  static getBuildId(): string | null {
    return this.provider('buildId')()
  }
}

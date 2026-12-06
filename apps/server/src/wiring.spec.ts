/**
 * Slice 073 §5: `wireServer()` registers every infrastructure provider of `Factory`, and a getter left without one
 * fails at first use. Each case loads a fresh `Factory` (`vi.resetModules()`), since the vitest setup already wired
 * the shared one. `pg` and `pg-boss` are replaced, so a getter that connected would show in `connections`.
 */
const connections = vi.hoisted(() => ({
  pools: 0,
  queries: 0,
  boss_starts: 0,
}))

vi.mock('pg', () => ({
  Pool: class {
    constructor() {
      connections.pools += 1
    }

    async connect(): Promise<never> {
      connections.queries += 1
      throw new Error('no database in this spec')
    }

    async query(): Promise<never> {
      connections.queries += 1
      throw new Error('no database in this spec')
    }

    on(): void {}
  },
}))

vi.mock('pg-boss', () => ({
  PgBoss: class {
    async start(): Promise<void> {
      connections.boss_starts += 1
    }

    on(): void {}
  },
}))

type FreshFactory = Record<string, (...args: unknown[]) => unknown>

const freshFactory = async (): Promise<FreshFactory> => {
  vi.resetModules()
  const { Factory } = await import('#app/factory')
  return Factory as unknown as FreshFactory
}

const getterNames = (factory: FreshFactory): string[] => Object.getOwnPropertyNames(factory)
  .filter(name => name.startsWith('get') && typeof factory[name] === 'function')

/** Each infrastructure entry point of `Factory` and the provider it needs. */
const INFRASTRUCTURE = [
  [ 'getRepository', 'repository' ],
  [ 'getJobQueue', 'jobQueue' ],
  [ 'getLogger', 'logger' ],
  [ 'getTickLogger', 'tickLogger' ],
  [ 'getLock', 'lock' ],
  [ 'getRateLimiter', 'rateLimiter' ],
  [ 'getRandomSource', 'randomSource' ],
  [ 'getObjectiveRecorder', 'objectiveRecorder' ],
  [ 'getBattleRecordPort', 'battleRecord' ],
  [ 'getBuildId', 'buildId' ],
  [ 'getAdminPlayerNames', 'adminPlayerNames' ],
  [ 'runInTransaction', 'transaction' ],
  [ 'afterCommit', 'transaction' ],
] as const

describe('wiring (slice 073)', () => {
  beforeEach(() => {
    connections.pools = 0
    connections.queries = 0
    connections.boss_starts = 0
  })

  it('resolves every Factory getter after wireServer(), without connecting', async () => {
    const factory = await freshFactory()
    const { wireServer } = await import('./wiring')
    wireServer()

    const names = getterNames(factory)
    expect(names).toEqual(expect.arrayContaining([
      ...INFRASTRUCTURE.map(([ getter ]) => getter).filter(getter => getter.startsWith('get')),
      'getEventBus',
      'getWorldEventService',
      'getOccupationPort',
    ]))
    for (const name of names) {
      const value = factory[name]('wiring-spec')
      if (name === 'getBuildId') {
        expect(value === null || typeof value === 'string', name).toBe(true)
      } else {
        expect(value, name).toBeDefined()
      }
    }
    expect(connections.queries).toBe(0)
    expect(connections.boss_starts).toBe(0)
  })

  it('registers the infrastructure adapters of the composition root', async () => {
    const factory = await freshFactory()
    const { wireServer } = await import('./wiring')
    const { PostgresRepository } = await import('#adapter/database/repository')
    const { JobQueue } = await import('#adapter/job-queue/job-queue')
    const { LockInMemory } = await import('#adapter/lock')
    const { RateLimiterInMemory } = await import('#adapter/rate-limiter')
    const { CryptoRandomSource } = await import('#adapter/exploration/random')
    const { TransactionalObjectiveRecorder } = await import('#adapter/objective/recorder')
    const { RepositoryBattleRecordPort } = await import('#adapter/battle-record')
    wireServer()

    expect(factory.getRepository()).toBeInstanceOf(PostgresRepository)
    expect(factory.getJobQueue()).toBeInstanceOf(JobQueue)
    expect(factory.getLock()).toBeInstanceOf(LockInMemory)
    expect(factory.getRateLimiter()).toBeInstanceOf(RateLimiterInMemory)
    expect(factory.getRandomSource()).toBeInstanceOf(CryptoRandomSource)
    expect(factory.getObjectiveRecorder()).toBeInstanceOf(TransactionalObjectiveRecorder)
    expect(factory.getBattleRecordPort()).toBeInstanceOf(RepositoryBattleRecordPort)
    expect(Array.isArray(factory.getAdminPlayerNames())).toBe(true)
  })

  it('builds each infrastructure adapter once, and keeps it when wired again', async () => {
    const factory = await freshFactory()
    const { wireServer } = await import('./wiring')
    wireServer()
    const repository = factory.getRepository()
    const job_queue = factory.getJobQueue()

    wireServer()

    expect(factory.getRepository()).toBe(repository)
    expect(factory.getJobQueue()).toBe(job_queue)
    expect(connections.pools).toBe(1)
  })

  it.each(INFRASTRUCTURE)('%s throws « factory: %s is not wired » before wireServer()', async (getter, provider) => {
    const factory = await freshFactory()

    expect(() => factory[getter]('wiring-spec', () => undefined)).toThrow(`factory: ${provider} is not wired`)
  })

  it('needs no provider for content and app-level ports that do not log', async () => {
    const factory = await freshFactory()

    expect(factory.getRelicContent()).toBeDefined()
    expect(factory.getExplorationContent()).toBeDefined()
    expect(factory.getFogPort()).toBeDefined()
  })
})

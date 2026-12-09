import type { AppLogger } from '#app/port/logger'

/** A stand-in for pg-boss that records the boot calls in order (slice 072 §1). */
const boss_calls: { method: string, args: unknown[] }[] = []
const executeSql = vi.fn(async (..._args: unknown[]) => ({ rows: [ { count: 0 } ] }))

// The setup file already loaded the real pg-boss through the factory: reload the modules with the stand-in.
vi.resetModules()
vi.doMock('pg-boss', () => {
  class FakePgBoss {
    static options: unknown[] = []

    constructor(options: unknown) {
      FakePgBoss.options.push(options)
    }

    on(): void {}
    async start(): Promise<void> {
      boss_calls.push({
        method: 'start',
        args: [],
      })
    }
    async createQueue(...args: unknown[]): Promise<void> {
      boss_calls.push({
        method: 'createQueue',
        args,
      })
    }
    async updateQueue(...args: unknown[]): Promise<void> {
      boss_calls.push({
        method: 'updateQueue',
        args,
      })
    }
    getDb() {
      return { executeSql }
    }
  }
  return { PgBoss: FakePgBoss }
})

const { PgBoss } = await import('pg-boss')
const { JobQueue } = await import('#adapter/job-queue/job-queue')
const {
  JOB_MAINTENANCE_INTERVAL_SECONDS,
  SHORT_RETENTION_QUEUES,
  SHORT_RETENTION_SECONDS,
} = await import('#adapter/job-queue/retention')

const logger = {
  info: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  debug: vi.fn(),
  child: vi.fn(),
} as unknown as AppLogger

const bootOnce = async (): Promise<void> => {
  const queue = new JobQueue({
    logger,
    connectionString: 'postgres://test',
  })
  await queue.start()
}

describe('short job retention at boot (slice 072 §1)', () => {
  beforeEach(() => {
    boss_calls.length = 0
    executeSql.mockClear()
  })

  it('lists the high-frequency queues', () => {
    expect([ ...SHORT_RETENTION_QUEUES ].sort()).toEqual([
      'city.resources.gather',
      'field.encounter',
      'guild.tick',
      'occupation.tick',
      'outpost.resources.gather',
      'player.system.tick',
      'route.check',
      'territory.passage',
      'troop.upkeep',
      'world-event.tick',
      'world.sites.maintain',
    ])
    expect(SHORT_RETENTION_SECONDS).toBe(3600)
  })

  it('gives every listed queue deleteAfterSeconds 3600, after its createQueue, and no other queue', async () => {
    await bootOnce()

    const created = boss_calls.filter(call => call.method === 'createQueue').map(call => call.args[0])
    const updated = boss_calls.filter(call => call.method === 'updateQueue')

    expect(updated.map(call => call.args[0]).sort()).toEqual([ ...SHORT_RETENTION_QUEUES ].sort())
    for (const call of updated) {
      expect(call.args[1]).toEqual({ deleteAfterSeconds: 3600 })
    }

    // Every queue exists (createQueue) before any updateQueue runs.
    const last_create = boss_calls.map(call => call.method).lastIndexOf('createQueue')
    const first_update = boss_calls.map(call => call.method).indexOf('updateQueue')
    expect(first_update).toBeGreaterThan(last_create)
    for (const queue of SHORT_RETENTION_QUEUES) {
      expect(created).toContain(queue)
    }
    // Rare queues keep pg-boss's default retention.
    expect(updated.map(call => call.args[0])).not.toContain('troop.movement.finish')
    expect(updated.map(call => call.args[0])).not.toContain('building.upgrade.finish')
    expect(updated.map(call => call.args[0])).not.toContain('troop.recruit.progress')
  })

  it('aligns only finished jobs of the listed queues still carrying a longer retention', async () => {
    await bootOnce()

    expect(executeSql).toHaveBeenCalledTimes(1)
    const [ sql, values ] = executeSql.mock.calls[0] as [ string, unknown[] ]
    expect(sql).toContain('UPDATE pgboss.job')
    expect(sql).toContain('SET deletion_seconds = $2')
    expect(sql).toContain('name = ANY($1::text[])')
    expect(sql).toContain('state > \'active\'')
    expect(sql).toContain('deletion_seconds > $2')
    expect(values).toEqual([ [ ...SHORT_RETENTION_QUEUES ], 3600 ])
  })

  it('is idempotent: a second boot makes the same calls', async () => {
    await bootOnce()
    const first = boss_calls.filter(call => call.method === 'updateQueue')
    boss_calls.length = 0
    await bootOnce()
    const second = boss_calls.filter(call => call.method === 'updateQueue')

    expect(second).toEqual(first)
    expect(executeSql).toHaveBeenCalledTimes(2)
  })

  it('still boots when the alignment of old jobs fails, with a warning', async () => {
    executeSql.mockRejectedValueOnce(new Error('boom'))

    await expect(bootOnce()).resolves.toBeUndefined()

    expect(logger.warn).toHaveBeenCalledWith('aligning the retention of finished jobs failed', expect.anything())
    expect(boss_calls.filter(call => call.method === 'updateQueue')).toHaveLength(SHORT_RETENTION_QUEUES.length)
  })

  it('runs the pg-boss deletion every few minutes instead of once a day', () => {
    const options = (PgBoss as unknown as { options: { maintenanceIntervalSeconds?: number }[] }).options
    expect(options.length).toBeGreaterThan(0)
    expect(options.at(-1)?.maintenanceIntervalSeconds).toBe(JOB_MAINTENANCE_INTERVAL_SECONDS)
    expect(JOB_MAINTENANCE_INTERVAL_SECONDS).toBeLessThanOrEqual(600)
  })
})

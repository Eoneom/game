import {
  BUILDING_UPGRADE_FINISH_QUEUE,
  CITY_RESOURCES_GATHER_QUEUE,
  JobQueue as PgBossJobQueue,
  TROOP_MOVEMENT_FINISH_QUEUE,
} from '#adapter/job-queue'
import { RARE_QUEUE_POLLING_SECONDS } from '#adapter/job-queue/polling'
import { registerJobWorkers } from '#adapter/job-queue/register-workers'
import { WORLD_EVENT_TRANSITION_QUEUE } from '#adapter/job-queue/world-event/jobs'

/** Records each worker registration: queue name and pg-boss work options (slice 072 follow-up, rare queue polling). */
const registerAll = async (): Promise<Map<string, Record<string, unknown>>> => {
  const registered = new Map<string, Record<string, unknown>>()
  const queue = Object.create(PgBossJobQueue.prototype) as PgBossJobQueue
  queue.work = vi.fn(async (name: string, options: Record<string, unknown>) => {
    registered.set(name, options)
    return name
  }) as unknown as PgBossJobQueue['work']
  await registerJobWorkers(queue)
  return registered
}

describe('registerJobWorkers polling', () => {
  it('polls each rare queue at its own slower interval', async () => {
    const registered = await registerAll()

    for (const [ name, seconds ] of Object.entries(RARE_QUEUE_POLLING_SECONDS)) {
      expect(registered.get(name), name).toEqual({
        includeMetadata: true,
        pollingIntervalSeconds: seconds,
      })
    }
  })

  it('keeps the pg-boss default for every other queue', async () => {
    const registered = await registerAll()
    const rare = new Set(Object.keys(RARE_QUEUE_POLLING_SECONDS))
    const timed = [ ...registered ].filter(([ name ]) => !rare.has(name))

    expect(timed.length).toBeGreaterThanOrEqual(20)
    for (const [ name, options ] of timed) {
      expect(options, name).toEqual({ includeMetadata: true })
    }
    for (const name of [
      BUILDING_UPGRADE_FINISH_QUEUE,
      CITY_RESOURCES_GATHER_QUEUE,
      TROOP_MOVEMENT_FINISH_QUEUE,
      WORLD_EVENT_TRANSITION_QUEUE,
    ]) {
      expect(registered.has(name), name).toBe(true)
      expect(rare.has(name), name).toBe(false)
    }
  })
})

import { Factory } from '#app/factory'
import type { JobQueue } from '#adapter/job-queue/job-queue'
import { AppEventBus } from '#app/event-bus'
import type { AppLogger } from '#app/port/logger'
import { ProductionWorld } from '#app/test-support/production-world'
import { progressGatherAllCities } from '#command/city/progress-gather-all'
import { progressGatherAllPermanentOutposts } from '#command/outpost/progress-gather-all'
import { runCommand } from '#command/run'
import { BuildingCode } from '#core/building/constant/code'
import { TroopCode } from '#core/troop/constant/code'

type Line = { level: 'error' | 'warn' | 'info' | 'debug', component: string, message: string }

/** Every logger the factory hands out writes into `lines`, tagged with its component. */
const recordLines = (): Line[] => {
  const lines: Line[] = []
  const make = (component: string): AppLogger => ({
    error: (message: string) => lines.push({
      level: 'error',
      component,
      message,
    }),
    warn: (message: string) => lines.push({
      level: 'warn',
      component,
      message,
    }),
    info: (message: string) => lines.push({
      level: 'info',
      component,
      message,
    }),
    debug: (message: string) => lines.push({
      level: 'debug',
      component,
      message,
    }),
    child: () => make(component),
  })
  vi.spyOn(Factory, 'getLogger').mockImplementation(make)
  vi.spyOn(Factory, 'getTickLogger').mockImplementation(make)
  vi.spyOn(Factory, 'getEventBus').mockReturnValue(new AppEventBus({ logger: make('event-bus') }))
  return lines
}

describe('gather pulse logs (slice 072 §2)', () => {
  let lines: Line[]
  let world: ProductionWorld
  let job_queue: { scheduleCityResourcesGather: ReturnType<typeof vi.fn>, scheduleOutpostResourcesGather: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: [ 'Date' ] })
    vi.setSystemTime(60_000)
    world = new ProductionWorld()
    world.install()
    lines = recordLines()
    job_queue = {
      scheduleCityResourcesGather: vi.fn().mockResolvedValue('job'),
      scheduleOutpostResourcesGather: vi.fn().mockResolvedValue('job'),
    }
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue(job_queue as unknown as JobQueue)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('a city pulse that gathers writes no info line', async () => {
    const player = world.addPlayer({ name: 'alpha' })
    world.addCity({
      player,
      name: 'city',
      at: {
        x: 1,
        y: 1,
      },
      buildings: {
        [BuildingCode.MUSHROOM_FARM]: 2,
        [BuildingCode.RECYCLING_PLANT]: 2,
        [BuildingCode.SOLAR_PANEL]: 3,
      },
      gathered_at: 0,
    })

    await progressGatherAllCities()

    expect(world.callCount('resource_stock.creditGathered')).toBe(1)
    expect(job_queue.scheduleCityResourcesGather).toHaveBeenCalledTimes(1)
    expect(lines.filter(line => line.level === 'info')).toEqual([])
    // The pulse is still traceable at debug: the run line, the summary lines and the event.
    expect(lines.map(line => `${line.component} ${line.message}`)).toEqual(expect.arrayContaining([
      'app:command:city:progress-gather-all run',
      'app:command:city:progress-gather-all gathering resources for all cities',
      'app:command:city:progress-gather-all resources gathered',
      'event-bus city:resources-gathered',
    ]))
  })

  it('an outpost pulse that gathers writes no info line', async () => {
    const player = world.addPlayer({ name: 'alpha' })
    world.addOutpost({
      player,
      at: {
        x: 2,
        y: 2,
      },
      troops: {
        [TroopCode.FARMER]: 10,
        [TroopCode.RECYCLER]: 10,
      },
      gathered_at: 0,
    })

    await progressGatherAllPermanentOutposts()

    expect(world.callCount('resource_stock.creditGathered')).toBe(1)
    expect(job_queue.scheduleOutpostResourcesGather).toHaveBeenCalledTimes(1)
    expect(lines.filter(line => line.level === 'info')).toEqual([])
    expect(lines.map(line => `${line.component} ${line.message}`)).toEqual(expect.arrayContaining([
      'app:command:outpost:progress-gather-all run',
      'app:command:outpost:progress-gather-all resources gathered',
      'event-bus outpost:resources-gathered',
    ]))
  })

  it('a command outside the pulse keeps its info run line', async () => {
    vi.spyOn(Factory, 'runInTransaction').mockImplementation(fn => fn())

    await runCommand('building:upgrade', async () => undefined)
    await runCommand('city:progress-gather-all', async () => undefined, { pulse: true })

    expect(lines).toEqual([
      {
        level: 'info',
        component: 'app:command:building:upgrade',
        message: 'run',
      },
      {
        level: 'debug',
        component: 'app:command:city:progress-gather-all',
        message: 'run',
      },
    ])
  })
})

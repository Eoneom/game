import { Factory } from '#adapter/factory'
import type { JobQueue } from '#adapter/job-queue/job-queue'
import { AppEventBus } from '#app/event-bus'
import type { AppLogger } from '#app/port/logger'
import { Repository } from '#app/port/repository/generic'
import { AppService } from '#app/service'
import { progressGatherAllCities } from '#command/city/progress-gather-all'
import { progressGatherAllPermanentOutposts } from '#command/outpost/progress-gather-all'
import { runCommand } from '#command/run'
import {
  STARTING_MUSHROOM,
  STARTING_PLASTIC
} from '#core/city/constant'
import { CityEntity } from '#core/city/entity'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { id } from '#shared/identification'
import {
  testCityCell,
  testResourceStock
} from '../test-support/resource-stock'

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
  const player_id = id()
  let lines: Line[]
  let job_queue: { scheduleCityResourcesGather: ReturnType<typeof vi.fn>, scheduleOutpostResourcesGather: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    lines = recordLines()
    job_queue = {
      scheduleCityResourcesGather: vi.fn().mockResolvedValue('job'),
      scheduleOutpostResourcesGather: vi.fn().mockResolvedValue('job'),
    }
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue(job_queue as unknown as JobQueue)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('a city pulse that gathers writes no info line', async () => {
    const city_cell = testCityCell({ cell_id: id() })
    const city = CityEntity.initCity({
      name: 'dummy',
      player_id,
      cell_id: city_cell.id,
    })
    const stock = testResourceStock({
      cell_id: city_cell.id,
      plastic: STARTING_PLASTIC,
      mushroom: STARTING_MUSHROOM,
      plasma: 0,
      last_plastic_gather: 0,
      last_mushroom_gather: 0,
    })
    const updateOne = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      city: {
        listAll: vi.fn().mockResolvedValue([ city ]),
        get: vi.fn().mockResolvedValue(city),
      },
      cell: { getById: vi.fn().mockResolvedValue(city_cell) },
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(stock),
        updateOne,
      },
    } as unknown as Repository)
    vi.spyOn(AppService, 'getCityEarningsBySecond').mockResolvedValue({
      plastic: 100,
      mushroom: 100,
      plasma: 0,
    })
    vi.spyOn(AppService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: 30000,
      mushroom: 30000,
      plasma: 0,
    })

    await progressGatherAllCities()

    expect(updateOne).toHaveBeenCalledTimes(1)
    expect(job_queue.scheduleCityResourcesGather).toHaveBeenCalledTimes(1)
    expect(lines.filter(line => line.level === 'info')).toEqual([])
    // The pulse is still traceable at debug: run lines, the summary line and the event.
    expect(lines.map(line => `${line.component} ${line.message}`)).toEqual(expect.arrayContaining([
      'app:command:city:progress-gather-all run',
      'app:command:city:progress-gather-all gathering resources for all cities',
      'app:command:city:gather run',
      'event-bus city:resources-gathered',
    ]))
  })

  it('an outpost pulse that gathers writes no info line', async () => {
    const cell = testCityCell({ cell_id: id() })
    const outpost = OutpostEntity.create({
      id: id(),
      player_id,
      cell_id: cell.id,
      type: OutpostType.PERMANENT,
    })
    const stock = testResourceStock({
      cell_id: cell.id,
      plastic: 100,
      mushroom: 200,
      plasma: 0,
      last_plastic_gather: 0,
      last_mushroom_gather: 0,
    })
    const updateOne = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      outpost: {
        listPermanent: vi.fn().mockResolvedValue([ outpost ]),
        getById: vi.fn().mockResolvedValue(outpost),
      },
      cell: { getById: vi.fn().mockResolvedValue(cell) },
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(stock),
        updateOne,
      },
    } as unknown as Repository)
    vi.spyOn(AppService, 'getOutpostEarningsBySecond').mockResolvedValue({
      plastic: 100,
      mushroom: 100,
      plasma: 0,
    })
    vi.spyOn(AppService, 'getOutpostWarehousesCapacity').mockResolvedValue({
      plastic: 2000,
      mushroom: 1500,
      plasma: 0,
    })

    await progressGatherAllPermanentOutposts()

    expect(updateOne).toHaveBeenCalledTimes(1)
    expect(job_queue.scheduleOutpostResourcesGather).toHaveBeenCalledTimes(1)
    expect(lines.filter(line => line.level === 'info')).toEqual([])
    expect(lines.map(line => `${line.component} ${line.message}`)).toEqual(expect.arrayContaining([
      'app:command:outpost:gather run',
      'event-bus outpost:resources-gathered',
    ]))
  })

  it('a command outside the pulse keeps its info run line', async () => {
    vi.spyOn(Factory, 'runInTransaction').mockImplementation(fn => fn())

    await runCommand('building:upgrade', async () => undefined)
    await runCommand('city:gather', async () => undefined, { pulse: true })

    expect(lines).toEqual([
      {
        level: 'info',
        component: 'app:command:building:upgrade',
        message: 'run',
      },
      {
        level: 'debug',
        component: 'app:command:city:gather',
        message: 'run',
      },
    ])
  })
})

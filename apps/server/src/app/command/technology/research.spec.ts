import type { MockInstance } from 'vitest'
import { researchTechnology } from './research'
import { Factory } from '#app/factory'
import { JobQueue } from '#app/port/job-queue'
import { RequirementLevelsService } from '#app/service/requirement'
import { Repository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingEntity } from '#core/building/entity'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { AppEventBus } from '#app/event-bus'
import { AppEvent } from '#core/events'
import { PricingService } from '#core/pricing/service'
import { RequirementError } from '#core/requirement/error'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyEntity } from '#core/technology/entity'
import { RESEARCH_QUEUE_LIMIT } from '#core/technology/constant/research-queue'
import { TechnologyError } from '#core/technology/error'
import { TechnologyResearchQueueEntity } from '#core/technology/research-queue-entity'
import assert from 'assert'
import {
  testResourceStock, testCityCell 
} from '../../test-support/resource-stock'
import { id } from '#shared/identification'

describe('researchTechnology', () => {
  const player_id = id()
  const other_player_id = id()
  let city: CityEntity
  let city_cell: ReturnType<typeof testCityCell>
  let stock: ReturnType<typeof testResourceStock>
  let technology: TechnologyEntity
  let research_lab: BuildingEntity
  let stockUpdateOne: MockInstance
  let scheduleTechnologyResearchFinish: MockInstance
  let getPendingTechnologyResearch: MockInstance
  let queueCreate: MockInstance
  let queueCountByPlayer: MockInstance
  let listByPlayer: MockInstance
  let repository: Pick<
    Repository,
    'city' | 'technology' | 'building' | 'cell' | 'resource_stock' | 'technology_research_queue'
  >

  beforeEach(() => {
    city_cell = testCityCell({ cell_id: id() })
    city = CityEntity.initCity({
      name: 'dummy',
      player_id,
      cell_id: city_cell.id
    })
    stock = testResourceStock({
      cell_id: city_cell.id,
      plastic: 100000,
      mushroom: 100000,
      plasma: 0
    })
    technology = TechnologyEntity.init({
      player_id,
      code: TechnologyCode.ARCHITECTURE
    })
    research_lab = BuildingEntity.create({
      id: id(),
      city_id: city.id,
      code: BuildingCode.RESEARCH_LAB,
      level: 0
    })

    stockUpdateOne = vi.fn().mockResolvedValue(undefined)
    scheduleTechnologyResearchFinish = vi.fn().mockResolvedValue('job-id')
    getPendingTechnologyResearch = vi.fn().mockResolvedValue(null)
    queueCreate = vi.fn().mockResolvedValue(id())
    queueCountByPlayer = vi.fn().mockResolvedValue(0)
    listByPlayer = vi.fn().mockResolvedValue([])

    repository = {
      city: { get: vi.fn().mockResolvedValue(city) } as unknown as Repository['city'],
      technology: {
        get: vi.fn().mockResolvedValue(technology),
      } as unknown as Repository['technology'],
      building: { get: vi.fn().mockResolvedValue(research_lab) } as unknown as Repository['building'],
      cell: { getById: vi.fn().mockResolvedValue(city_cell) } as unknown as Repository['cell'],
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(stock),
        updateOne: stockUpdateOne
      } as unknown as Repository['resource_stock'],
      technology_research_queue: {
        create: queueCreate,
        countByPlayer: queueCountByPlayer,
        listByPlayer,
        delete: vi.fn().mockResolvedValue(undefined)
      } as unknown as Repository['technology_research_queue']
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      getPendingTechnologyResearch,
      scheduleTechnologyResearchFinish
    } as unknown as JobQueue)
    vi.spyOn(RequirementLevelsService, 'getTechnologyRequirementLevels').mockResolvedValue({
      building: { [BuildingCode.RESEARCH_LAB]: 1 },
      technology: {}
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should prevent a player to research technology in another player city', async () => {
    await assert.rejects(
      () => researchTechnology({
        city_id: city.id,
        player_id: other_player_id,
        technology_code: TechnologyCode.ARCHITECTURE
      }),
      new RegExp(CityError.NOT_OWNER)
    )

    assert.strictEqual(stockUpdateOne.mock.calls.length, 0)
    assert.strictEqual(scheduleTechnologyResearchFinish.mock.calls.length, 0)
  })

  it('should prevent a player to research if city does not have enough resources', async () => {
    const broke = testResourceStock({
      cell_id: city_cell.id,
      plastic: 0,
      mushroom: 0,
      plasma: 0
    })
    repository.resource_stock.getByCellId = vi.fn().mockResolvedValue(broke)

    await assert.rejects(
      () => researchTechnology({
        city_id: city.id,
        player_id,
        technology_code: TechnologyCode.ARCHITECTURE
      }),
      new RegExp(CityError.NOT_ENOUGH_RESOURCES)
    )

    assert.strictEqual(stockUpdateOne.mock.calls.length, 0)
    assert.strictEqual(scheduleTechnologyResearchFinish.mock.calls.length, 0)
  })

  it('refuses « Météorologie » past level 3, counting the queued levels (slice 076)', async () => {
    const meteorology = TechnologyEntity.create({
      id: id(),
      player_id,
      code: TechnologyCode.METEOROLOGY,
      level: 2,
    })
    repository.technology.get = vi.fn().mockResolvedValue(meteorology)
    // A research runs: the new level waits in the queue, behind one more queued level.
    getPendingTechnologyResearch.mockResolvedValue({
      player_id,
      city_id: city.id,
      technology_id: meteorology.id,
      level: 2,
      execute_at: Date.now() + 60_000,
      job_id: 'job'
    })
    listByPlayer.mockResolvedValue([ { technology_code: TechnologyCode.METEOROLOGY } ])

    const message = await researchTechnology({
      city_id: city.id,
      player_id,
      technology_code: TechnologyCode.METEOROLOGY
    }).then(() => 'resolved', (err: Error) => String(err?.message))
    expect(message).toBe('guild:max-level')
    assert.strictEqual(stockUpdateOne.mock.calls.length, 0)
  })

  it('should enqueue when another technology research is in progress', async () => {
    getPendingTechnologyResearch.mockResolvedValue({
      player_id,
      city_id: city.id,
      technology_id: id(),
      level: 0,
      execute_at: Date.now() + 60_000,
      job_id: 'job'
    })

    await researchTechnology({
      city_id: city.id,
      player_id,
      technology_code: TechnologyCode.ARCHITECTURE
    })

    assert.strictEqual(queueCreate.mock.calls.length, 1)
    const queued = queueCreate.mock.calls[0][0] as TechnologyResearchQueueEntity
    assert.strictEqual(queued.city_id, city.id)
    assert.strictEqual(queued.technology_code, TechnologyCode.ARCHITECTURE)
    assert.strictEqual(scheduleTechnologyResearchFinish.mock.calls.length, 0)
    assert.strictEqual(stockUpdateOne.mock.calls.length, 0)
  })

  it('should reject enqueue when the research queue is full', async () => {
    getPendingTechnologyResearch.mockResolvedValue({
      player_id,
      city_id: city.id,
      technology_id: id(),
      level: 0,
      execute_at: Date.now() + 60_000,
      job_id: 'job'
    })
    queueCountByPlayer.mockResolvedValue(RESEARCH_QUEUE_LIMIT)

    await assert.rejects(
      () => researchTechnology({
        city_id: city.id,
        player_id,
        technology_code: TechnologyCode.ARCHITECTURE
      }),
      new RegExp(TechnologyError.QUEUE_FULL)
    )
  })

  it('should prevent player to research if building requirements are not met', async () => {
    vi.spyOn(RequirementLevelsService, 'getTechnologyRequirementLevels').mockResolvedValue({
      building: {},
      technology: {}
    })

    await assert.rejects(
      () => researchTechnology({
        city_id: city.id,
        player_id,
        technology_code: TechnologyCode.ARCHITECTURE
      }),
      new RegExp(RequirementError.BUILDING_NOT_FULFILLED)
    )

    assert.strictEqual(stockUpdateOne.mock.calls.length, 0)
    assert.strictEqual(scheduleTechnologyResearchFinish.mock.calls.length, 0)
  })

  it('should reject when research lab meets base requirement but not base plus technology level', async () => {
    const technology_at_level_2 = TechnologyEntity.create({
      id: id(),
      code: TechnologyCode.ARCHITECTURE,
      player_id,
      level: 2,
    })
    repository.technology.get = vi.fn().mockResolvedValue(technology_at_level_2)
    vi.spyOn(RequirementLevelsService, 'getTechnologyRequirementLevels').mockResolvedValue({
      building: { [BuildingCode.RESEARCH_LAB]: 2 },
      technology: {}
    })

    await assert.rejects(
      () => researchTechnology({
        city_id: city.id,
        player_id,
        technology_code: TechnologyCode.ARCHITECTURE
      }),
      new RegExp(RequirementError.BUILDING_NOT_FULFILLED)
    )

    assert.strictEqual(stockUpdateOne.mock.calls.length, 0)
    assert.strictEqual(scheduleTechnologyResearchFinish.mock.calls.length, 0)
  })

  it('should allow research when research lab meets base plus technology level', async () => {
    const technology_at_level_2 = TechnologyEntity.create({
      id: id(),
      code: TechnologyCode.ARCHITECTURE,
      player_id,
      level: 2,
    })
    repository.technology.get = vi.fn().mockResolvedValue(technology_at_level_2)
    vi.spyOn(RequirementLevelsService, 'getTechnologyRequirementLevels').mockResolvedValue({
      building: { [BuildingCode.RESEARCH_LAB]: 3 },
      technology: {}
    })

    await researchTechnology({
      city_id: city.id,
      player_id,
      technology_code: TechnologyCode.ARCHITECTURE
    })

    assert.strictEqual(stockUpdateOne.mock.calls.length, 1)
    assert.strictEqual(scheduleTechnologyResearchFinish.mock.calls.length, 1)
  })

  it('should purchase the research', async () => {
    await researchTechnology({
      city_id: city.id,
      player_id,
      technology_code: TechnologyCode.ARCHITECTURE
    })

    assert.strictEqual(stockUpdateOne.mock.calls.length, 1)
    const updated_stock = stockUpdateOne.mock.calls[0][0]
    assert.ok(updated_stock.plastic < stock.plastic)
    assert.ok(updated_stock.mushroom < stock.mushroom)
  })

  describe('with a plasma-priced level', () => {
    const plasma_cost = {
      code: TechnologyCode.ARCHITECTURE,
      level: 1,
      resource: {
        plastic: 100,
        mushroom: 100,
        plasma: 40
      },
      duration: 60
    }

    function stockWithPlasma(plasma: number): ReturnType<typeof testResourceStock> {
      return testResourceStock({
        cell_id: city_cell.id,
        plastic: 100000,
        mushroom: 100000,
        plasma
      })
    }

    it('should reject the research when plasma is short', async () => {
      vi.spyOn(PricingService, 'getTechnologyLevelCost').mockReturnValue(plasma_cost)
      repository.resource_stock.getByCellId = vi.fn().mockResolvedValue(stockWithPlasma(39))

      await assert.rejects(
        () => researchTechnology({
          city_id: city.id,
          player_id,
          technology_code: TechnologyCode.ARCHITECTURE
        }),
        new RegExp(CityError.NOT_ENOUGH_RESOURCES)
      )
      assert.strictEqual(stockUpdateOne.mock.calls.length, 0)
      assert.strictEqual(scheduleTechnologyResearchFinish.mock.calls.length, 0)
    })

    it('should debit plasma with plastic and mushroom', async () => {
      vi.spyOn(PricingService, 'getTechnologyLevelCost').mockReturnValue(plasma_cost)
      repository.resource_stock.getByCellId = vi.fn().mockResolvedValue(stockWithPlasma(100))

      await researchTechnology({
        city_id: city.id,
        player_id,
        technology_code: TechnologyCode.ARCHITECTURE
      })

      const updated_stock = stockUpdateOne.mock.calls[0][0]
      assert.strictEqual(updated_stock.plastic, 99900)
      assert.strictEqual(updated_stock.mushroom, 99900)
      assert.strictEqual(updated_stock.plasma, 60)
    })

    it('should drop a queued research when plasma is short at dequeue', async () => {
      const emit = vi.fn()
      vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as unknown as AppEventBus)
      vi.spyOn(PricingService, 'getTechnologyLevelCost').mockReturnValueOnce(plasma_cost)
      repository.resource_stock.getByCellId = vi.fn().mockResolvedValue(stockWithPlasma(39))
      const queued = TechnologyResearchQueueEntity.create({
        id: id(),
        player_id,
        city_id: city.id,
        technology_code: TechnologyCode.ARCHITECTURE,
        created_at: Date.now()
      })
      listByPlayer
        .mockResolvedValueOnce([ queued ])
        .mockResolvedValueOnce([])

      await researchTechnology({
        city_id: city.id,
        player_id,
        technology_code: TechnologyCode.ARCHITECTURE
      })

      assert.deepStrictEqual(emit.mock.calls[0], [
        AppEvent.TechnologyQueueItemDropped,
        {
          player_id,
          city_id: city.id,
          technology_code: TechnologyCode.ARCHITECTURE,
          error_code: CityError.NOT_ENOUGH_RESOURCES
        }
      ])
      assert.strictEqual(stockUpdateOne.mock.calls.length, 1)
      assert.strictEqual(stockUpdateOne.mock.calls[0][0].plasma, 39)
    })
  })

  it('should schedule the technology research finish job', async () => {
    await researchTechnology({
      city_id: city.id,
      player_id,
      technology_code: TechnologyCode.ARCHITECTURE
    })

    assert.strictEqual(scheduleTechnologyResearchFinish.mock.calls.length, 1)
    const scheduled = scheduleTechnologyResearchFinish.mock.calls[0][0]
    assert.strictEqual(scheduled.player_id, player_id)
    assert.strictEqual(scheduled.city_id, city.id)
    assert.strictEqual(scheduled.technology_id, technology.id)
    assert.strictEqual(scheduled.level, technology.level)
    assert.ok(scheduled.execute_at > Date.now())
    // The real start is stored with the job: progress bars never rebuild it from a later duration.
    assert.ok(typeof scheduled.started_at === 'number' && scheduled.started_at <= Date.now())
    assert.ok(scheduled.started_at < scheduled.execute_at)
  })
})

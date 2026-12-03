import type { MockInstance } from 'vitest'
import { TechnologyListQuery } from '#app/query/technology/list'
import { TechnologyGetQuery } from '#app/query/technology/get'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { RequirementService } from '#core/requirement/service'
import type { TechnologyListEntry } from '#app/query/technology/list'
import { Factory } from '#adapter/factory'
import { JobQueue } from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { TechnologyEntity } from '#core/technology/entity'
import { TechnologyCode } from '#core/technology/constant/code'
import { BuildingCode } from '#core/building/constant/code'
import { id } from '#shared/identification'

describe('TechnologyListQuery', () => {
  const player_id = id()
  const city_id = id()
  const technology_id_idle = id()
  const technology_id_research = id()
  let t_idle: TechnologyEntity
  let t_research: TechnologyEntity
  let repository: Pick<Repository, 'technology' | 'building' | 'city' | 'technology_research_queue'>
  let getPendingTechnologyResearch: MockInstance

  beforeEach(() => {
    t_idle = TechnologyEntity.create({
      id: technology_id_idle,
      player_id,
      code: TechnologyCode.ARCHITECTURE,
      level: 1
    })
    t_research = TechnologyEntity.create({
      id: technology_id_research,
      player_id,
      code: TechnologyCode.REPLICATION_CATALYST,
      level: 0
    })

    getPendingTechnologyResearch = vi.fn().mockResolvedValue({
      player_id,
      city_id,
      technology_id: technology_id_research,
      level: 0,
      execute_at: 10_000,
      job_id: 'job'
    })

    repository = {
      technology: {
        list: vi.fn().mockResolvedValue([
          t_research,
          t_idle
        ])
      } as unknown as Repository['technology'],
      building: {
        getLevel: vi.fn().mockResolvedValue(1)
      } as unknown as Repository['building'],
      city: {
        get: vi.fn().mockResolvedValue({
          id: city_id,
          name: 'Lab Town'
        })
      } as unknown as Repository['city'],
      technology_research_queue: {
        listByPlayer: vi.fn().mockResolvedValue([])
      } as unknown as Repository['technology_research_queue']
    }
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ getPendingTechnologyResearch } as unknown as JobQueue)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns technologies with research fields when research in progress', async () => {
    const result = await new TechnologyListQuery().run({ player_id })

    expect(result.technologies).toHaveLength(2)
    const researching = result.technologies.find(
      (t): t is Extract<TechnologyListEntry, { research_at: number }> =>
        t.id === t_research.id && 'research_at' in t
    )
    expect(researching).toBeDefined()
    expect(researching!.research_at).toBe(10_000)
    expect(researching!.research_started_at).toBeDefined()
    const idle = result.technologies.find(t => t.id === t_idle.id)
    expect(idle).toBeDefined()
    expect(idle && !('research_at' in idle)).toBe(true)
    expect(repository.building.getLevel).toHaveBeenCalledWith({
      city_id,
      code: BuildingCode.RESEARCH_LAB
    })
  })

  it('returns the stored start, stable when the duration changes afterwards', async () => {
    getPendingTechnologyResearch.mockResolvedValue({
      player_id,
      city_id,
      technology_id: technology_id_research,
      level: 0,
      execute_at: 10_000,
      started_at: 4_000,
      job_id: 'job'
    })
    const pick = (result: Awaited<ReturnType<TechnologyListQuery['run']>>) => {
      const entry = result.technologies.find(t => t.id === t_research.id)
      return entry && 'research_at' in entry ? entry : undefined
    }

    const before = pick(await new TechnologyListQuery().run({ player_id }))
    // A bigger research lab shortens the current duration of the level being researched.
    ;(repository.building.getLevel as unknown as MockInstance).mockResolvedValue(10)
    const after = pick(await new TechnologyListQuery().run({ player_id }))

    expect(before!.research_started_at).toBe(4_000)
    expect(after!.research_started_at).toBe(4_000)
  })

  it('falls back to the current duration for a job without a stored start', async () => {
    const researching = (await new TechnologyListQuery().run({ player_id })).technologies.find(t => t.id === t_research.id)
    expect(researching && 'research_at' in researching && researching.research_started_at).toBeLessThan(10_000)
  })

  it('returns idle technologies when no research pending', async () => {
    getPendingTechnologyResearch.mockResolvedValue(null)

    const result = await new TechnologyListQuery().run({ player_id })

    expect(result.technologies.every(t => !('research_at' in t))).toBe(true)
  })

  describe('requirement and research cost (slice 043)', () => {
    let owned_city: CityEntity

    beforeEach(() => {
      owned_city = CityEntity.initCity({
        name: 'Lab Town',
        player_id,
        cell_id: id()
      })
      ;(repository.city.get as unknown as MockInstance).mockResolvedValue(owned_city)
      ;(repository.building.getLevel as unknown as MockInstance).mockResolvedValue(4)
    })

    it('carries the level-scaled requirement without research_cost when no city is given', async () => {
      getPendingTechnologyResearch.mockResolvedValue(null)

      const result = await new TechnologyListQuery().run({ player_id })

      for (const entry of result.technologies) {
        expect(entry.requirement).toEqual(RequirementService.getTechnologyRequirement({
          technology_code: entry.code,
          technology_level: entry.level
        }))
        expect(entry.research_cost).toBeUndefined()
      }
      expect(repository.building.getLevel).not.toHaveBeenCalled()
    })

    it('prices every entry with the research lab of the given city, like the details query', async () => {
      const result = await new TechnologyListQuery().run({
        player_id,
        city_id: owned_city.id
      })

      expect(repository.building.getLevel).toHaveBeenCalledWith({
        city_id: owned_city.id,
        code: BuildingCode.RESEARCH_LAB
      })
      const listed = [
        t_idle,
        t_research
      ]
      for (const technology of listed) {
        Object.assign(repository.technology, { get: vi.fn().mockResolvedValue(technology) })
        const details = await new TechnologyGetQuery().run({
          player_id,
          city_id: owned_city.id,
          technology_code: technology.code
        })
        const entry = result.technologies.find(t => t.id === technology.id)
        expect(entry?.research_cost).toEqual(details.cost)
        expect(entry?.requirement).toEqual(details.requirement)
      }
    })

    it('refuses a city of another player', async () => {
      const other = CityEntity.initCity({
        name: 'x',
        player_id: id(),
        cell_id: id()
      })
      ;(repository.city.get as unknown as MockInstance).mockResolvedValue(other)

      await expect(new TechnologyListQuery().run({
        player_id,
        city_id: other.id
      })).rejects.toThrow(CityError.NOT_OWNER)
    })
  })
})

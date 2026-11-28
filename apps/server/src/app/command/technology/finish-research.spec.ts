import type { MockInstance } from 'vitest'
import { finishTechnologyResearch } from './finish-research'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyEntity } from '#core/technology/entity'
import { AppEvent } from '#core/events'
import { AppEventBus } from '#app/event-bus'
import assert from 'assert'
import { id } from '#shared/identification'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'

describe('finishTechnologyResearch', () => {
  const player_id = id()
  let technology_to_finish: TechnologyEntity
  let technologyUpdateOne: MockInstance
  let emit: MockInstance
  let listByPlayer: MockInstance
  let repository: Pick<Repository, 'technology' | 'technology_research_queue'>

  beforeEach(() => {
    technology_to_finish = TechnologyEntity.create({
      id: id(),
      code: TechnologyCode.ARCHITECTURE,
      player_id,
      level: 0,
    })

    technologyUpdateOne = vi.fn().mockResolvedValue(undefined)
    emit = vi.fn()

    listByPlayer = vi.fn().mockResolvedValue([])

    repository = {
      technology: {
        getById: vi.fn().mockResolvedValue(technology_to_finish),
        updateOne: technologyUpdateOne
      } as unknown as Repository['technology'],
      technology_research_queue: {
        listByPlayer,
        delete: vi.fn().mockResolvedValue(undefined)
      } as unknown as Repository['technology_research_queue']
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as unknown as AppEventBus)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should not update when technology level does not match the job', async () => {
    await finishTechnologyResearch({
      player_id,
      city_id: id(),
      technology_id: technology_to_finish.id,
      level: 1,
    })

    assert.strictEqual(technologyUpdateOne.mock.calls.length, 0)
    assert.strictEqual(emit.mock.calls.length, 0)
  })

  it('should not update when technology belongs to another player', async () => {
    await finishTechnologyResearch({
      player_id: id(),
      city_id: id(),
      technology_id: technology_to_finish.id,
      level: 0,
    })

    assert.strictEqual(technologyUpdateOne.mock.calls.length, 0)
    assert.strictEqual(emit.mock.calls.length, 0)
  })

  it('should finish the technology research', async () => {
    await finishTechnologyResearch({
      player_id,
      city_id: id(),
      technology_id: technology_to_finish.id,
      level: 0,
    })

    assert.strictEqual(technologyUpdateOne.mock.calls.length, 1)
    const updated_technology = technologyUpdateOne.mock.calls[0][0]
    assert.ok(updated_technology)
    assert.strictEqual(updated_technology.level, 1)
    assert.deepStrictEqual(emit.mock.calls[0], [
      AppEvent.TechnologyResearchFinished,
      { player_id }
    ])
  })

  it('counts research_finished on a finished level only (slice 052)', async () => {
    const recorder = spyObjectiveRecorder()
    await finishTechnologyResearch({
      player_id,
      city_id: id(),
      technology_id: technology_to_finish.id,
      level: 1,
    })
    assert.strictEqual(recorder.count.mock.calls.length, 0)
    await finishTechnologyResearch({
      player_id,
      city_id: id(),
      technology_id: technology_to_finish.id,
      level: 0,
    })
    assert.deepStrictEqual(recorder.count.mock.calls, [
      [
        {
          player_id,
          counter: 'research_finished' 
        } 
      ] 
    ])
  })
})

import type { MockInstance } from 'vitest'
import assert from 'assert'
import { progressDefenseBuild } from '#app/command/defense/progress-build'
import * as start_build from '#app/command/defense/start-build'
import { Factory } from '#app/factory'
import { AppEventBus } from '#app/event-bus'
import { JobQueue } from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { CityEntity } from '#core/city/entity'
import { DefenseCode } from '#core/defense/constant/code'
import { AppEvent } from '#core/events'
import * as time from '#shared/time'
import { id } from '#shared/identification'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'
import { NEUTRAL_GUILD_BONUSES } from '#core/guild/service'
import type { GuildPort } from '#app/port/guild'

describe('progressDefenseBuild', () => {
  const player_id = id()
  let city: CityEntity
  let addCount: MockInstance
  let scheduleDefenseBuildProgress: MockInstance
  let emit: MockInstance
  let processQueue: MockInstance

  beforeEach(() => {
    city = CityEntity.initCity({
      name: 'walled',
      player_id,
      cell_id: id()
    })
    addCount = vi.fn().mockResolvedValue(undefined)
    scheduleDefenseBuildProgress = vi.fn().mockResolvedValue('job-id')
    emit = vi.fn()
    processQueue = vi.spyOn(start_build, 'processDefenseBuildQueue').mockResolvedValue(undefined)

    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      city: { get: vi.fn().mockResolvedValue(city) },
      building: { getLevel: vi.fn().mockResolvedValue(0) },
      defense: { addCount },
    } as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleDefenseBuildProgress } as unknown as JobQueue)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as unknown as AppEventBus)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('adds the units built so far and schedules the rest', async () => {
    vi.spyOn(time, 'now').mockReturnValue(50_000)

    const { built_count } = await progressDefenseBuild({
      player_id,
      city_id: city.id,
      defense_code: DefenseCode.RAMPART,
      remaining_count: 10,
      finish_at: 100_000,
      started_at: 0,
      last_progress: 0,
    })

    assert.strictEqual(built_count, 5)
    assert.deepStrictEqual(addCount.mock.calls[0][0], {
      player_id,
      city_id: city.id,
      code: DefenseCode.RAMPART,
      count: 5
    })
    assert.strictEqual(scheduleDefenseBuildProgress.mock.calls[0][0].remaining_count, 5)
    // The 5 ramparts left would take longer than planned at the current levels: the end stays put.
    assert.strictEqual(scheduleDefenseBuildProgress.mock.calls[0][0].finish_at, 100_000)
    assert.strictEqual(scheduleDefenseBuildProgress.mock.calls[0][0].started_at, 0)
    assert.strictEqual(processQueue.mock.calls.length, 0)
    assert.strictEqual(emit.mock.calls[0][0], AppEvent.DefenseBuildUpdated)
  })

  it('keeps the Gardiens reduction when it recomputes the end', async () => {
    vi.spyOn(time, 'now').mockReturnValue(100_000)
    vi.spyOn(Factory, 'getGuildPort').mockReturnValue({
      bonuses: vi.fn().mockResolvedValue({
        ...NEUTRAL_GUILD_BONUSES,
        defense_duration: 0.75
      })
    } as unknown as GuildPort)

    await progressDefenseBuild({
      player_id,
      city_id: city.id,
      defense_code: DefenseCode.RAMPART,
      remaining_count: 10,
      finish_at: 1_000_000,
      started_at: 0,
      last_progress: 0,
    })

    const scheduled = scheduleDefenseBuildProgress.mock.calls[0][0]
    assert.strictEqual(scheduled.remaining_count, 9)
    // 9 ramparts × 60 s × 0.75
    assert.strictEqual(scheduled.finish_at, 100_000 + 405_000)
  })

  it('finishes the batch and starts the next queued one', async () => {
    vi.spyOn(time, 'now').mockReturnValue(200_000)

    const { built_count } = await progressDefenseBuild({
      player_id,
      city_id: city.id,
      defense_code: DefenseCode.TURRET,
      remaining_count: 3,
      finish_at: 100_000,
      started_at: 0,
      last_progress: 0,
    })

    assert.strictEqual(built_count, 3)
    assert.strictEqual(scheduleDefenseBuildProgress.mock.calls.length, 0)
    assert.strictEqual(processQueue.mock.calls.length, 1)
  })

  it('does nothing once the city changed hands', async () => {
    vi.spyOn(time, 'now').mockReturnValue(200_000)

    const { built_count } = await progressDefenseBuild({
      player_id: id(),
      city_id: city.id,
      defense_code: DefenseCode.TURRET,
      remaining_count: 3,
      finish_at: 100_000,
      started_at: 0,
      last_progress: 0,
    })

    assert.strictEqual(built_count, 0)
    assert.strictEqual(addCount.mock.calls.length, 0)
    assert.strictEqual(processQueue.mock.calls.length, 0)
  })

  describe('one finish event per batch (slice 078)', () => {
    const params = {
      player_id,
      defense_code: DefenseCode.TURRET,
      remaining_count: 12,
      finish_at: 100_000,
      started_at: 0,
      last_progress: 0,
    }

    it('emits no finish event mid-batch, and the rescheduled job keeps total_count', async () => {
      vi.spyOn(time, 'now').mockReturnValue(50_000)

      await progressDefenseBuild({
        ...params,
        city_id: city.id,
        total_count: 12,
      })

      expect(emit.mock.calls.map(([ event ]) => event)).toEqual([ AppEvent.DefenseBuildUpdated ])
      expect(scheduleDefenseBuildProgress.mock.calls[0][0].total_count).toBe(12)
    })

    it('emits one finish event at the last run, after the queue advanced and the refresh event', async () => {
      vi.spyOn(time, 'now').mockReturnValue(200_000)
      const order: string[] = []
      processQueue.mockImplementationOnce(async () => {
        order.push('queue')
      })
      emit.mockImplementation((event: string) => {
        order.push(event)
      })

      await progressDefenseBuild({
        ...params,
        city_id: city.id,
        total_count: 12,
      })

      expect(order).toEqual([
        'queue',
        AppEvent.DefenseBuildUpdated,
        AppEvent.DefenseBuildFinished,
      ])
      expect(emit).toHaveBeenLastCalledWith(AppEvent.DefenseBuildFinished, {
        player_id,
        city_id: city.id,
        city_name: 'walled',
        defense_code: DefenseCode.TURRET,
        count: 12,
        started_at: 0,
      })
    })

    it('sends count null for a job scheduled before the slice', async () => {
      vi.spyOn(time, 'now').mockReturnValue(200_000)

      await progressDefenseBuild({
        ...params,
        city_id: city.id,
      })

      expect(emit).toHaveBeenLastCalledWith(AppEvent.DefenseBuildFinished, expect.objectContaining({ count: null }))
    })

    it('emits nothing on a run frozen by an occupation, and the frozen job keeps total_count', async () => {
      vi.spyOn(time, 'now').mockReturnValue(200_000)
      vi.spyOn(Factory, 'getOccupationPort').mockReturnValue({
        openAt: vi.fn().mockResolvedValue({ id: 'occupation-1' }),
      } as unknown as ReturnType<typeof Factory.getOccupationPort>)

      await progressDefenseBuild({
        ...params,
        city_id: city.id,
        total_count: 12,
      })

      expect(emit).not.toHaveBeenCalled()
      expect(scheduleDefenseBuildProgress.mock.calls[0][0].total_count).toBe(12)
    })

    it('emits nothing once the city changed hands', async () => {
      vi.spyOn(time, 'now').mockReturnValue(200_000)

      await progressDefenseBuild({
        ...params,
        player_id: id(),
        city_id: city.id,
        total_count: 12,
      })

      expect(emit).not.toHaveBeenCalled()
    })
  })

  it('counts the defenses built by the progress (slice 052)', async () => {
    vi.spyOn(time, 'now').mockReturnValue(50_000)
    const recorder = spyObjectiveRecorder()
    await progressDefenseBuild({
      player_id,
      city_id: city.id,
      defense_code: DefenseCode.RAMPART,
      remaining_count: 10,
      finish_at: 100_000,
      started_at: 0,
      last_progress: 0,
    })
    assert.deepStrictEqual(recorder.count.mock.calls, [
      [
        {
          player_id,
          counter: 'defenses_built',
          delta: 5 
        } 
      ] 
    ])
  })
})

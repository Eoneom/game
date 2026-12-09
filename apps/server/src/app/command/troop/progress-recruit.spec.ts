import type { MockInstance } from 'vitest'
import { progressTroopRecruitment } from '#app/command/troop/progress-recruit'
import { Factory } from '#app/factory'
import { JobQueue } from '#app/port/job-queue'
import { TROOP_RECRUIT_PROGRESS_MIN_INTERVAL_MS } from '#app/scheduling/troop-recruit'
import { AppEventBus } from '#app/event-bus'
import { Repository } from '#app/port/repository/generic'
import { AppEvent } from '#core/events'
import { PricingService } from '#core/pricing/service'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { now } from '#shared/time'
import assert from 'assert'
import { id } from '#shared/identification'
import { processTroopRecruitQueue } from '#app/command/troop/start-recruit'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'
import type { GuildPort } from '#app/port/guild'

vi.mock('#app/command/troop/start-recruit', () => ({ processTroopRecruitQueue: vi.fn().mockResolvedValue(undefined) }))

describe('progressTroopRecruitment', () => {
  const player_id = id()
  const other_player_id = id()
  const city_id = id()
  const cell_id = id()
  let troop: TroopEntity
  let troopUpdateOne: MockInstance
  let scheduleTroopRecruitProgress: MockInstance
  let emit: MockInstance
  let buildingGetLevel: MockInstance
  let technologyGetLevel: MockInstance
  let repository: Pick<Repository, 'troop' | 'building' | 'technology' | 'city'>
  let cityGet: MockInstance
  let recruitment_time: number

  beforeEach(() => {
    vi.mocked(processTroopRecruitQueue).mockClear()
    recruitment_time = now()
    troop = TroopEntity.create({
      ...TroopEntity.init({
        player_id,
        cell_id,
        code: TroopCode.EXPLORER,
      })
    })

    troopUpdateOne = vi.fn().mockResolvedValue(undefined)
    scheduleTroopRecruitProgress = vi.fn().mockResolvedValue('job-id')
    emit = vi.fn()
    buildingGetLevel = vi.fn().mockResolvedValue(0)
    technologyGetLevel = vi.fn().mockResolvedValue(0)
    cityGet = vi.fn().mockResolvedValue({
      id: city_id,
      name: 'Ville-Exemple',
    })

    repository = {
      city: { get: cityGet } as unknown as Repository['city'],
      troop: {
        getById: vi.fn().mockResolvedValue(troop),
        updateOne: troopUpdateOne,
      } as unknown as Repository['troop'],
      building: {
        getLevel: buildingGetLevel,
      } as unknown as Repository['building'],
      technology: {
        getLevel: technologyGetLevel,
      } as unknown as Repository['technology'],
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleTroopRecruitProgress
    } as unknown as JobQueue)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as unknown as AppEventBus)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const baseParams = () => ({
    player_id,
    city_id,
    troop_id: troop.id,
    remaining_count: 1000,
    last_progress: recruitment_time,
    finish_at: recruitment_time + 10000,
    started_at: recruitment_time,
  })

  it('should no-op when troop does not belong to player', async () => {
    const result = await progressTroopRecruitment({
      ...baseParams(),
      player_id: other_player_id,
    })

    assert.strictEqual(result.recruit_count, 0)
    assert.strictEqual(troopUpdateOne.mock.calls.length, 0)
    assert.strictEqual(scheduleTroopRecruitProgress.mock.calls.length, 0)
  })

  it('should make recruitment progress and reschedule', async () => {
    await progressTroopRecruitment(baseParams())

    const updated_troop = troopUpdateOne.mock.calls[0][0]
    assert.ok(updated_troop.count >= 0)

    assert.strictEqual(scheduleTroopRecruitProgress.mock.calls.length, 1)
    const scheduled = scheduleTroopRecruitProgress.mock.calls[0][0]
    assert.strictEqual(scheduled.city_id, city_id)
    assert.strictEqual(scheduled.troop_id, troop.id)
    assert.ok(scheduled.execute_at <= scheduled.finish_at)
    assert.ok(
      scheduled.execute_at - recruitment_time >= TROOP_RECRUIT_PROGRESS_MIN_INTERVAL_MS
      || scheduled.execute_at === scheduled.finish_at
      || scheduled.remaining_count < 1000
    )

    assert.strictEqual(emit.mock.calls.length, 1)
    assert.strictEqual(emit.mock.calls[0][0], AppEvent.TroopRecruitmentUpdated)
    assert.deepStrictEqual(emit.mock.calls[0][1], {
      city_id,
      player_id
    })
  })

  it('should finish recruitment without rescheduling when complete', async () => {
    await progressTroopRecruitment({
      ...baseParams(),
      remaining_count: 5,
      last_progress: recruitment_time - 10000,
      finish_at: recruitment_time - 1,
      started_at: recruitment_time - 10000,
    })

    const updated_troop = troopUpdateOne.mock.calls[0][0]
    assert.strictEqual(updated_troop.count, 5)
    assert.strictEqual(scheduleTroopRecruitProgress.mock.calls.length, 0)
    assert.strictEqual(emit.mock.calls[0][0], AppEvent.TroopRecruitmentUpdated)
  })

  it('should start the next queued batch when the batch completes', async () => {
    await progressTroopRecruitment({
      ...baseParams(),
      remaining_count: 5,
      last_progress: recruitment_time - 10000,
      finish_at: recruitment_time - 1,
      started_at: recruitment_time - 10000,
    })

    expect(processTroopRecruitQueue).toHaveBeenCalledTimes(1)
    expect(processTroopRecruitQueue).toHaveBeenCalledWith(expect.objectContaining({
      player_id,
      city_id,
    }))
  })

  it('should not touch the queue while the batch is still running', async () => {
    await progressTroopRecruitment(baseParams())

    expect(processTroopRecruitQueue).not.toHaveBeenCalled()
  })

  it('should recompute finish_at from current levels when units are delivered', async () => {
    // Levels high enough for the recomputed end to land before the original one.
    const cloning_factory_level = 20
    const replication_catalyst_level = 1
    buildingGetLevel.mockResolvedValue(cloning_factory_level)
    technologyGetLevel.mockResolvedValue(replication_catalyst_level)

    const last_progress = recruitment_time - 5000
    const original_finish_at = recruitment_time + 35000
    const remaining_count = 10

    const result = await progressTroopRecruitment({
      ...baseParams(),
      remaining_count,
      last_progress,
      finish_at: original_finish_at,
      started_at: last_progress,
    })

    assert.ok(result.recruit_count > 0)
    assert.strictEqual(scheduleTroopRecruitProgress.mock.calls.length, 1)

    const scheduled = scheduleTroopRecruitProgress.mock.calls[0][0]
    const { duration } = PricingService.getTroopCost({
      code: TroopCode.EXPLORER,
      count: scheduled.remaining_count,
      cloning_factory_level,
      replication_catalyst_level,
    })

    assert.strictEqual(scheduled.finish_at, scheduled.last_progress + duration * 1000)
    assert.notStrictEqual(scheduled.finish_at, original_finish_at)
    assert.strictEqual(buildingGetLevel.mock.calls.length, 1)
    assert.strictEqual(technologyGetLevel.mock.calls.length, 1)
  })

  it('keeps the Caserne d\'élite reduction when it recomputes finish_at', async () => {
    vi.spyOn(Factory, 'getGuildPort').mockReturnValue({
      buildingLevel: vi.fn().mockResolvedValue(10)
    } as unknown as GuildPort)

    const result = await progressTroopRecruitment({
      ...baseParams(),
      remaining_count: 10,
      last_progress: recruitment_time - 30_000,
      finish_at: recruitment_time + 270_000,
      started_at: recruitment_time - 30_000,
    })

    assert.strictEqual(result.recruit_count, 1)
    const scheduled = scheduleTroopRecruitProgress.mock.calls[0][0]
    // 9 explorers × 30 s × (1 − 10 × 3 %)
    assert.strictEqual(scheduled.finish_at, scheduled.last_progress + 189_000)
  })

  it('never moves finish_at later when the recomputed duration is longer', async () => {
    const last_progress = recruitment_time - 5000
    const original_finish_at = recruitment_time + 5000

    const result = await progressTroopRecruitment({
      ...baseParams(),
      remaining_count: 10,
      last_progress,
      finish_at: original_finish_at,
      started_at: last_progress,
    })

    assert.ok(result.recruit_count > 0)
    const scheduled = scheduleTroopRecruitProgress.mock.calls[0][0]
    assert.strictEqual(scheduled.finish_at, original_finish_at)
    assert.strictEqual(scheduled.started_at, last_progress)
  })

  it('should keep finish_at unchanged when no units are delivered', async () => {
    const original_finish_at = recruitment_time + 3000

    const result = await progressTroopRecruitment({
      ...baseParams(),
      remaining_count: 1,
      last_progress: recruitment_time,
      finish_at: original_finish_at,
      started_at: recruitment_time,
    })

    assert.strictEqual(result.recruit_count, 0)
    assert.strictEqual(scheduleTroopRecruitProgress.mock.calls.length, 1)

    const scheduled = scheduleTroopRecruitProgress.mock.calls[0][0]
    assert.strictEqual(scheduled.finish_at, original_finish_at)
    assert.strictEqual(scheduled.remaining_count, 1)
    assert.strictEqual(buildingGetLevel.mock.calls.length, 0)
    assert.strictEqual(technologyGetLevel.mock.calls.length, 0)
  })

  describe('one finish event per batch (slice 078)', () => {
    const lastRun = () => ({
      ...baseParams(),
      remaining_count: 5,
      last_progress: recruitment_time - 10000,
      finish_at: recruitment_time - 1,
      started_at: recruitment_time - 10000,
    })

    it('emits no finish event mid-batch, and the rescheduled job keeps total_count', async () => {
      await progressTroopRecruitment({
        ...baseParams(),
        total_count: 1000,
      })

      expect(emit.mock.calls.map(([ event ]) => event)).toEqual([ AppEvent.TroopRecruitmentUpdated ])
      expect(cityGet).not.toHaveBeenCalled()
      expect(scheduleTroopRecruitProgress.mock.calls[0][0].total_count).toBe(1000)
    })

    it('emits one finish event at the last run, after the queue advanced and the refresh event', async () => {
      const order: string[] = []
      vi.mocked(processTroopRecruitQueue).mockImplementationOnce(async () => {
        order.push('queue')
      })
      emit.mockImplementation((event: string) => {
        order.push(event)
      })

      await progressTroopRecruitment({
        ...lastRun(),
        total_count: 40,
      })

      expect(order).toEqual([
        'queue',
        AppEvent.TroopRecruitmentUpdated,
        AppEvent.TroopRecruitmentFinished,
      ])
      expect(emit).toHaveBeenLastCalledWith(AppEvent.TroopRecruitmentFinished, {
        player_id,
        city_id,
        city_name: 'Ville-Exemple',
        troop_code: TroopCode.EXPLORER,
        count: 40,
        started_at: recruitment_time - 10000,
      })
      expect(cityGet).toHaveBeenCalledWith(city_id)
    })

    it('sends count null for a job scheduled before the slice', async () => {
      await progressTroopRecruitment(lastRun())

      expect(emit).toHaveBeenLastCalledWith(AppEvent.TroopRecruitmentFinished, expect.objectContaining({ count: null }))
    })

    it('emits nothing when the troop is not the player\'s', async () => {
      await progressTroopRecruitment({
        ...lastRun(),
        player_id: other_player_id,
        total_count: 5,
      })

      expect(emit).not.toHaveBeenCalled()
    })
  })

  it('counts the units the progress adds to the stack (slice 052)', async () => {
    const recorder = spyObjectiveRecorder()
    await progressTroopRecruitment({
      ...baseParams(),
      remaining_count: 5,
      last_progress: recruitment_time - 10000,
      finish_at: recruitment_time - 1,
      started_at: recruitment_time - 10000,
    })
    assert.deepStrictEqual(recorder.count.mock.calls, [
      [
        {
          player_id,
          counter: 'troops_recruited',
          delta: 5
        }
      ]
    ])
  })
})

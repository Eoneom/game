import { Factory } from '#adapter/factory'
import {
  adminGrantAchievement,
  adminRecomputeObjectives,
  adminResetTasks
} from '#app/command/objective/admin'
import { evaluatePlayerObjectives } from '#app/command/objective/evaluate'
import { JobQueue } from '#app/port/job-queue'
import {
  ObjectiveWorld,
  PLAYER_ID
} from '#app/test-support/objective-world'
import { ObjectiveError } from '#core/objective/error'
import { PlayerError } from '#core/player/error'

const AT = Date.UTC(2026, 10, 27, 10, 0)

describe('objective admin tools (slice 052)', () => {
  let world: ObjectiveWorld

  beforeEach(() => {
    world = new ObjectiveWorld().install()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('grants an achievement tier by hand, not backfilled, once', async () => {
    expect(await adminGrantAchievement({
      player_name: 'Rivet',
      code: 'trader',
      tier: 'silver',
      at: AT,
    })).toEqual({ granted: true })
    expect(await adminGrantAchievement({
      player_name: 'Rivet',
      code: 'trader',
      tier: 'silver',
      at: AT,
    })).toEqual({ granted: false })
    expect(world.achievements).toEqual([
      {
        player_id: PLAYER_ID,
        code: 'trader',
        tier: 'silver',
        earned_at: AT,
        backfilled: false,
      },
    ])
    await expect(adminGrantAchievement({
      player_name: 'Rivet',
      code: 'guide_complete',
      tier: 'bronze',
      at: AT,
    })).rejects.toThrow(ObjectiveError.NOT_FOUND)
    await expect(adminGrantAchievement({
      player_name: 'Harrow',
      code: 'trader',
      tier: 'gold',
      at: AT,
    })).rejects.toThrow(PlayerError.SYSTEM_CONTROLLED)
  })

  it('draws the current tasks again on reset', async () => {
    await evaluatePlayerObjectives({
      player_id: PLAYER_ID,
      at: AT,
    })
    world.setCounter(PLAYER_ID, 'buildings_finished', 5)
    await adminResetTasks({
      player_name: 'Rivet',
      at: AT,
    })
    expect(world.rows({ kind: 'daily' })).toHaveLength(1)
    expect(world.rows({ kind: 'daily' })[0].baseline).toBe(5)
  })

  it('recomputes one player at once, everyone through the job', async () => {
    world.backfill_sources = {
      ...world.backfill_sources,
      trades_filled: 4,
    }
    expect(await adminRecomputeObjectives({
      player_name: 'Rivet',
      rebuild_counters: true,
      at: AT,
    })).toEqual({
      scheduled: false,
      player_count: 1,
    })
    expect(world.counter(PLAYER_ID, 'trades_filled')).toBe(4)

    const scheduleObjectiveRecompute = vi.fn(async () => 'job-id')
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleObjectiveRecompute } as unknown as JobQueue)
    expect(await adminRecomputeObjectives({
      rebuild_counters: false,
      at: AT,
    })).toEqual({
      scheduled: true,
      player_count: 0,
    })
    expect(scheduleObjectiveRecompute).toHaveBeenCalledWith({
      rebuild_counters: false,
      execute_at: AT,
    })
  })
})

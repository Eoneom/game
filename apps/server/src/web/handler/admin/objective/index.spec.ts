import {
  adminGrantAchievement,
  adminRecomputeObjectives,
  adminResetTasks,
} from '#app/command/objective/admin'
import {
  getAdminObjectivePlayer,
  getAdminObjectiveStats,
} from '#app/query/objective/admin'
import {
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  adminObjectiveGrantAchievementHandler,
  adminObjectivePlayerHandler,
  adminObjectiveRecomputeHandler,
  adminObjectiveResetTasksHandler,
  adminObjectiveStatsHandler,
} from './index'

vi.mock('#app/command/objective/admin')
vi.mock('#app/query/objective/admin')

describe('admin objective handlers (slice 052)', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('answers a player\'s objectives by name and the global stats', async () => {
    vi.mocked(getAdminObjectivePlayer).mockResolvedValue({ player_id: 'p' } as never)
    vi.mocked(getAdminObjectiveStats).mockResolvedValue({ players: 3 } as never)
    expect((await callHandler(adminObjectivePlayerHandler, { query: { name: 'Someone' } })).body).toEqual({
      status: 'ok',
      data: { player_id: 'p' },
    })
    expect(getAdminObjectivePlayer).toHaveBeenCalledWith({ name: 'Someone' })
    expect((await callHandler(adminObjectiveStatsHandler)).body).toEqual({
      status: 'ok',
      data: { players: 3 },
    })
  })

  it('recomputes, rebuilding the counters only when asked with true', async () => {
    vi.mocked(adminRecomputeObjectives).mockResolvedValue({ players: 1 } as never)
    expect((await callHandler(adminObjectiveRecomputeHandler, {
      body: {
        player_name: 'Someone',
        rebuild_counters: true,
      },
    })).body).toEqual({
      status: 'ok',
      data: { players: 1 },
    })
    await callHandler(adminObjectiveRecomputeHandler, { body: { rebuild_counters: 'yes' } })
    expect(vi.mocked(adminRecomputeObjectives).mock.calls.map(([ args ]) => [ args.player_name, args.rebuild_counters ])).toEqual([
      [ 'Someone', true ],
      [ undefined, false ],
    ])
  })

  it('grants an achievement and resets the tasks of a player', async () => {
    vi.mocked(adminGrantAchievement).mockResolvedValue({ granted: true } as never)
    vi.mocked(adminResetTasks).mockResolvedValue({ reset: 2 } as never)
    expect((await callHandler(adminObjectiveGrantAchievementHandler, {
      body: {
        player_name: 'Someone',
        code: 'relic_bearer',
        tier: 'gold',
      },
    })).body).toEqual({
      status: 'ok',
      data: { granted: true },
    })
    expect(adminGrantAchievement).toHaveBeenCalledWith(expect.objectContaining({
      player_name: 'Someone',
      code: 'relic_bearer',
      tier: 'gold',
    }))
    expect((await callHandler(adminObjectiveResetTasksHandler, { body: { player_name: 'Someone' } })).body).toEqual({
      status: 'ok',
      data: { reset: 2 },
    })
    expect(adminResetTasks).toHaveBeenCalledWith(expect.objectContaining({ player_name: 'Someone' }))
  })

  it('passes failures to the error middleware', async () => {
    const error = new Error('player:not-found')
    for (const query of [
      getAdminObjectivePlayer,
      getAdminObjectiveStats,
      adminRecomputeObjectives,
      adminGrantAchievement,
      adminResetTasks,
    ]) {
      vi.mocked(query).mockRejectedValue(error)
    }
    for (const handler of [
      adminObjectivePlayerHandler,
      adminObjectiveStatsHandler,
      adminObjectiveRecomputeHandler,
      adminObjectiveGrantAchievementHandler,
      adminObjectiveResetTasksHandler,
    ]) {
      expect(errorMessage(await callHandler(handler))).toBe('player:not-found')
    }
  })
})

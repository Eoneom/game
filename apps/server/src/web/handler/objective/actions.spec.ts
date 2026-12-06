import {
  claimAllObjectives,
  claimObjective,
} from '#app/command/objective/claim'
import { skipObjective } from '#app/command/objective/skip'
import { rerollTask } from '#app/command/objective/reroll'
import { setPlayerTitle } from '#app/command/objective/set-title'
import { evaluatePlayerObjectives } from '#app/command/objective/evaluate'
import { getObjectiveOverview } from '#app/query/objective/overview'
import { listOwnAchievements } from '#app/query/objective/own-achievements'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
} from '#web/test-support/handler'
import {
  objectiveClaimAllHandler,
  objectiveClaimHandler,
  objectiveOverviewHandler,
  objectiveOwnAchievementsHandler,
  objectiveRerollHandler,
  objectiveSkipHandler,
  playerAchievementsHandler,
  playerSetTitleHandler,
} from './index'

vi.mock('#app/command/objective/claim')
vi.mock('#app/command/objective/skip')
vi.mock('#app/command/objective/reroll')
vi.mock('#app/command/objective/set-title')
vi.mock('#app/command/objective/evaluate')
vi.mock('#app/query/objective/overview')
vi.mock('#app/query/objective/own-achievements')

describe('objective action handlers (slice 052)', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('answers the owner\'s achievements', async () => {
    vi.mocked(listOwnAchievements).mockResolvedValue({ achievements: [] } as never)
    expect((await callHandler(objectiveOwnAchievementsHandler)).body).toEqual({
      status: 'ok',
      data: { achievements: [] },
    })
    expect(listOwnAchievements).toHaveBeenCalledWith({ player_id: HANDLER_PLAYER_ID })
  })

  it('claims one objective and all of them into a city', async () => {
    vi.mocked(claimObjective).mockResolvedValue({ reward: 1 } as never)
    vi.mocked(claimAllObjectives).mockResolvedValue({ claimed: 2 } as never)
    expect((await callHandler(objectiveClaimHandler, {
      body: {
        objective_id: 'o1',
        city_id: SOME_ID,
      },
    })).body).toEqual({
      status: 'ok',
      data: { reward: 1 },
    })
    expect(claimObjective).toHaveBeenCalledWith(expect.objectContaining({
      player_id: HANDLER_PLAYER_ID,
      objective_id: 'o1',
      city_id: SOME_ID,
    }))
    expect((await callHandler(objectiveClaimAllHandler, { body: { city_id: SOME_ID } })).body).toEqual({
      status: 'ok',
      data: { claimed: 2 },
    })
    expect(claimAllObjectives).toHaveBeenCalledWith(expect.objectContaining({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
    }))
  })

  it('skips an objective and rerolls a task', async () => {
    vi.mocked(skipObjective).mockResolvedValue({ skipped: true } as never)
    vi.mocked(rerollTask).mockResolvedValue({ task: 'task_build' } as never)
    expect((await callHandler(objectiveSkipHandler, { body: { objective_id: 'o1' } })).body).toEqual({
      status: 'ok',
      data: { skipped: true },
    })
    expect((await callHandler(objectiveRerollHandler, { body: { objective_id: 'o2' } })).body).toEqual({
      status: 'ok',
      data: { task: 'task_build' },
    })
    expect(vi.mocked(skipObjective).mock.calls[0][0].objective_id).toBe('o1')
    expect(vi.mocked(rerollTask).mock.calls[0][0].objective_id).toBe('o2')
  })

  it('sets a title, or clears it when none is given', async () => {
    vi.mocked(setPlayerTitle).mockResolvedValue({ title_code: null } as never)
    await callHandler(playerSetTitleHandler, { body: { achievement_code: 'relic_bearer' } })
    const call = await callHandler(playerSetTitleHandler, { body: undefined })
    expect(vi.mocked(setPlayerTitle).mock.calls.map(([ args ]) => args)).toEqual([
      {
        player_id: HANDLER_PLAYER_ID,
        achievement_code: 'relic_bearer',
      },
      {
        player_id: HANDLER_PLAYER_ID,
        achievement_code: null,
      },
    ])
    expect(call.body).toEqual({
      status: 'ok',
      data: { title_code: null },
    })
  })

  it('passes failures on to the error middleware', async () => {
    const error = new Error('objective:not-found')
    vi.mocked(evaluatePlayerObjectives).mockRejectedValue(error)
    expect((await callHandler(objectiveOverviewHandler)).error).toBe(error)
    expect(getObjectiveOverview).not.toHaveBeenCalled()
    for (const handler of [
      objectiveOwnAchievementsHandler,
      objectiveClaimHandler,
      objectiveClaimAllHandler,
      objectiveSkipHandler,
      objectiveRerollHandler,
      playerSetTitleHandler,
      playerAchievementsHandler,
    ]) {
      expect((await callHandler(handler, { params: { player_id: SOME_ID } }, {})).error).toBeInstanceOf(Error)
    }
  })
})

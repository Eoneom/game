import { TroopReinforcementListQuery } from '#query/troop/reinforcement/list'
import { TroopReinforcementAbroadQuery } from '#query/troop/reinforcement/abroad'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
} from '#web/test-support/handler'
import {
  troopReinforcementAbroadHandler,
  troopReinforcementListHandler,
} from './list'

describe('reinforcement handlers (slice 033)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists the reinforcements stationed in a city', async () => {
    const run = vi.spyOn(TroopReinforcementListQuery.prototype, 'run').mockResolvedValue([ { id: 'r1' } ] as never)
    expect((await callHandler(troopReinforcementListHandler, { query: { city_id: SOME_ID } })).body).toEqual({
      status: 'ok',
      data: { reinforcements: [ { id: 'r1' } ] },
    })
    await callHandler(troopReinforcementListHandler, { query: { city_id: [ SOME_ID ] } })
    expect(run.mock.calls.map(([ args ]) => args)).toEqual([
      {
        player_id: HANDLER_PLAYER_ID,
        city_id: SOME_ID,
      },
      {
        player_id: HANDLER_PLAYER_ID,
        city_id: '',
      },
    ])
  })

  it('lists the player\'s reinforcements abroad', async () => {
    const run = vi.spyOn(TroopReinforcementAbroadQuery.prototype, 'run').mockResolvedValue([] as never)
    expect((await callHandler(troopReinforcementAbroadHandler)).body).toEqual({
      status: 'ok',
      data: { reinforcements: [] },
    })
    expect(run).toHaveBeenCalledWith({ player_id: HANDLER_PLAYER_ID })
    expect((await callHandler(troopReinforcementAbroadHandler, {}, {})).error).toBeInstanceOf(Error)
    expect((await callHandler(troopReinforcementListHandler, {}, {})).error).toBeInstanceOf(Error)
  })
})

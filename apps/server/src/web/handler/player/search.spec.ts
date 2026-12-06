import { PlayerSearchQuery } from '#query/player/search'
import { FactionCode } from '#core/faction/constant/code'
import { callHandler } from '#web/test-support/handler'
import { playerSearchHandler } from './search'

describe('playerSearchHandler', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('searches by the query text and answers the public fields only', async () => {
    const run = vi.spyOn(PlayerSearchQuery.prototype, 'run').mockResolvedValue([
      {
        id: 'p2',
        name: 'Someone',
        faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
        system_controlled: false,
        alliance_left_at: 4,
      },
    ] as never)
    const call = await callHandler(playerSearchHandler, { query: { q: 'some' } })
    await callHandler(playerSearchHandler, { query: {} })
    expect(run.mock.calls.map(([ args ]) => args.q)).toEqual([ 'some', '' ])
    expect(call.body).toEqual({
      status: 'ok',
      data: {
        players: [
          {
            id: 'p2',
            name: 'Someone',
            faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
          },
        ],
      },
    })
    expect((await callHandler(playerSearchHandler, {}, {})).error).toBeInstanceOf(Error)
  })
})

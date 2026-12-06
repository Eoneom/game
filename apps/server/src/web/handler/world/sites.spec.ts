import { WorldSitesQuery } from '#query/world/sites'
import {
  HANDLER_PLAYER_ID,
  callHandler,
} from '#web/test-support/handler'
import { worldSitesHandler } from './sites'

describe('worldSitesHandler (slice 049)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('answers the sites visible to the viewer', async () => {
    const run = vi.spyOn(WorldSitesQuery.prototype, 'run').mockResolvedValue({ sites: [] } as never)
    expect((await callHandler(worldSitesHandler)).body).toEqual({
      status: 'ok',
      data: { sites: [] },
    })
    expect(run).toHaveBeenCalledWith({ player_id: HANDLER_PLAYER_ID })
    expect((await callHandler(worldSitesHandler, {}, {})).error).toBeInstanceOf(Error)
  })
})

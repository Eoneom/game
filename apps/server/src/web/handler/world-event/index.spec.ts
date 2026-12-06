import {
  getHordeDetail,
  getWorldEvent,
  listWorldEvents,
} from '#app/query/world-event/overview'
import { WorldEventError } from '#core/world-event/error'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  worldEventGetHandler,
  worldEventHordeHandler,
  worldEventListHandler,
} from './index'

vi.mock('#app/query/world-event/overview')

describe('world event handlers (slice 053)', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('answers the calendar, one event and a horde', async () => {
    vi.mocked(listWorldEvents).mockResolvedValue({ events: [] } as never)
    vi.mocked(getWorldEvent).mockResolvedValue({ id: SOME_ID } as never)
    vi.mocked(getHordeDetail).mockResolvedValue({ troops: [] } as never)
    const params = { world_event_id: SOME_ID }
    expect((await callHandler(worldEventListHandler)).body).toEqual({
      status: 'ok',
      data: { events: [] },
    })
    expect((await callHandler(worldEventGetHandler, { params })).body).toEqual({
      status: 'ok',
      data: { id: SOME_ID },
    })
    expect((await callHandler(worldEventHordeHandler, { params })).body).toEqual({
      status: 'ok',
      data: { troops: [] },
    })
    expect(getWorldEvent).toHaveBeenCalledWith(expect.objectContaining({
      player_id: HANDLER_PLAYER_ID,
      world_event_id: SOME_ID,
    }))
    expect(getHordeDetail).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      world_event_id: SOME_ID,
    })
  })

  it('refuses a malformed event id and a missing player', async () => {
    for (const handler of [ worldEventGetHandler, worldEventHordeHandler ]) {
      expect(errorMessage(await callHandler(handler, { params: { world_event_id: 'x' } }))).toBe(WorldEventError.NOT_FOUND)
      expect(errorMessage(await callHandler(handler))).toBe(WorldEventError.NOT_FOUND)
    }
    expect((await callHandler(worldEventListHandler, {}, {})).error).toBeInstanceOf(Error)
  })
})

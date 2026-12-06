import { resolveSiteEvent } from '#app/command/expedition/resolve'
import {
  buildExpeditionEventView,
  getExpeditionEvent,
  listPendingExpeditionEvents,
} from '#app/query/expedition/view'
import { ExpeditionError } from '#core/expedition/error'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  expeditionEventChooseHandler,
  expeditionEventGetHandler,
  expeditionEventListHandler,
} from './index'

vi.mock('#app/command/expedition/resolve')
vi.mock('#app/query/expedition/view')

describe('expedition event handlers (slice 049)', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('lists the pending events of the player', async () => {
    vi.mocked(listPendingExpeditionEvents).mockResolvedValue([ { id: SOME_ID } ] as never)
    expect((await callHandler(expeditionEventListHandler)).body).toEqual({
      status: 'ok',
      data: { events: [ { id: SOME_ID } ] },
    })
    expect(listPendingExpeditionEvents).toHaveBeenCalledWith({ player_id: HANDLER_PLAYER_ID })
    expect((await callHandler(expeditionEventListHandler, {}, {})).error).toBeInstanceOf(Error)
  })

  it('answers one event and refuses a malformed id', async () => {
    vi.mocked(getExpeditionEvent).mockResolvedValue({ id: SOME_ID } as never)
    expect((await callHandler(expeditionEventGetHandler, { params: { site_event_id: SOME_ID } })).body).toEqual({
      status: 'ok',
      data: { id: SOME_ID },
    })
    expect(getExpeditionEvent).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      site_event_id: SOME_ID,
    })
    expect(errorMessage(await callHandler(expeditionEventGetHandler, { params: { site_event_id: 'x' } }))).toBe(ExpeditionError.EVENT_NOT_FOUND)
    expect(errorMessage(await callHandler(expeditionEventGetHandler))).toBe(ExpeditionError.EVENT_NOT_FOUND)
  })

  it('resolves with the player\'s choice and answers the resolved event', async () => {
    vi.mocked(resolveSiteEvent).mockResolvedValue({ site_event: { id: SOME_ID } } as never)
    vi.mocked(buildExpeditionEventView).mockResolvedValue({
      id: SOME_ID,
      resolved: true,
    } as never)
    const call = await callHandler(expeditionEventChooseHandler, {
      params: { site_event_id: SOME_ID },
      body: { choice_id: 'search' },
    })
    expect(resolveSiteEvent).toHaveBeenCalledWith(expect.objectContaining({
      site_event_id: SOME_ID,
      player_id: HANDLER_PLAYER_ID,
      choice_id: 'search',
      by: 'player',
    }))
    expect(buildExpeditionEventView).toHaveBeenCalledWith({ id: SOME_ID })
    expect(call.body).toEqual({
      status: 'ok',
      data: {
        id: SOME_ID,
        resolved: true,
      },
    })
  })

  it('refuses a missing or empty choice', async () => {
    for (const body of [ {}, { choice_id: '' }, { choice_id: 3 }, undefined ]) {
      expect(errorMessage(await callHandler(expeditionEventChooseHandler, {
        params: { site_event_id: SOME_ID },
        body,
      }))).toBe(ExpeditionError.INVALID_CHOICE)
    }
    expect(resolveSiteEvent).not.toHaveBeenCalled()
  })
})

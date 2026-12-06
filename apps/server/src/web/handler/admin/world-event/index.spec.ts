import {
  adminCancelWorldEvent,
  adminCreateWorldEvent,
  adminEndWorldEventNow,
  adminSetWorldEventScheduler,
  adminStartWorldEventNow,
} from '#app/command/world-event/admin'
import {
  adminWorldEventView,
  listAdminWorldEvents,
  previewHorde,
} from '#app/query/world-event/admin'
import { WorldEventError } from '#core/world-event/error'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  adminWorldEventCancelHandler,
  adminWorldEventCreateHandler,
  adminWorldEventEndNowHandler,
  adminWorldEventHordePreviewHandler,
  adminWorldEventSchedulerHandler,
  adminWorldEventStartNowHandler,
  adminWorldEventsListHandler,
} from './index'

vi.mock('#app/command/world-event/admin')
vi.mock('#app/query/world-event/admin')

const RECORD = { id: SOME_ID }
const VIEW = {
  id: SOME_ID,
  code: 'ash_night',
}

describe('admin world event handlers (slice 053)', () => {
  beforeEach(() => {
    vi.mocked(adminWorldEventView).mockResolvedValue(VIEW as never)
    for (const command of [
      adminCreateWorldEvent,
      adminStartWorldEventNow,
      adminEndWorldEventNow,
      adminCancelWorldEvent,
    ]) {
      vi.mocked(command).mockResolvedValue(RECORD as never)
    }
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  const okEvent = {
    status: 'ok',
    data: { event: VIEW },
  }

  it('lists the events', async () => {
    vi.mocked(listAdminWorldEvents).mockResolvedValue({ events: [] } as never)
    expect((await callHandler(adminWorldEventsListHandler)).body).toEqual({
      status: 'ok',
      data: { events: [] },
    })
    vi.mocked(listAdminWorldEvents).mockRejectedValue(new Error('down'))
    expect(errorMessage(await callHandler(adminWorldEventsListHandler))).toBe('down')
  })

  it('creates an event in the admin\'s name and refuses one without code', async () => {
    const body = {
      code: 'ash_night',
      force: true,
    }
    expect((await callHandler(adminWorldEventCreateHandler, { body })).body).toEqual(okEvent)
    expect(adminCreateWorldEvent).toHaveBeenCalledWith(expect.objectContaining({
      input: body,
      admin_player_id: HANDLER_PLAYER_ID,
    }))
    expect(adminWorldEventView).toHaveBeenCalledWith(RECORD)
    expect(errorMessage(await callHandler(adminWorldEventCreateHandler, { body: undefined }))).toBe(WorldEventError.INVALID_SCHEDULE)
  })

  it('starts, ends and cancels an event by id', async () => {
    const params = { world_event_id: SOME_ID }
    for (const [ handler, command ] of [
      [ adminWorldEventStartNowHandler, adminStartWorldEventNow ],
      [ adminWorldEventEndNowHandler, adminEndWorldEventNow ],
      [ adminWorldEventCancelHandler, adminCancelWorldEvent ],
    ] as const) {
      expect((await callHandler(handler, { params })).body).toEqual(okEvent)
      expect(command).toHaveBeenCalledWith(expect.objectContaining({ world_event_id: SOME_ID }))
      expect(errorMessage(await callHandler(handler, { params: { world_event_id: 'x' } }))).toBe(WorldEventError.NOT_FOUND)
    }
    expect(errorMessage(await callHandler(adminWorldEventCancelHandler))).toBe(WorldEventError.NOT_FOUND)
  })

  it('switches the scheduler with a boolean only', async () => {
    expect((await callHandler(adminWorldEventSchedulerHandler, { body: { enabled: false } })).body).toEqual({
      status: 'ok',
      data: { enabled: false },
    })
    expect(adminSetWorldEventScheduler).toHaveBeenCalledWith({ enabled: false })
    expect(errorMessage(await callHandler(adminWorldEventSchedulerHandler, { body: { enabled: 'yes' } }))).toBe(WorldEventError.INVALID_SCHEDULE)
    expect(errorMessage(await callHandler(adminWorldEventSchedulerHandler, { body: undefined }))).toBe(WorldEventError.INVALID_SCHEDULE)
  })

  it('previews a horde at difficulty 1 by default and refuses one out of bounds', async () => {
    vi.mocked(previewHorde).mockResolvedValue({ troops: [] } as never)
    expect((await callHandler(adminWorldEventHordePreviewHandler)).body).toEqual({
      status: 'ok',
      data: { troops: [] },
    })
    await callHandler(adminWorldEventHordePreviewHandler, { query: { difficulty: '2.5' } })
    expect(vi.mocked(previewHorde).mock.calls.map(([ args ]) => args.difficulty)).toEqual([ 1, 2.5 ])
    for (const difficulty of [ '0.1', '4', 'hard' ]) {
      expect(errorMessage(await callHandler(adminWorldEventHordePreviewHandler, { query: { difficulty } }))).toBe(WorldEventError.INVALID_SCHEDULE)
    }
  })
})

import {
  adminAssignRelic,
  adminAwakenRelic,
  adminReleaseRelic,
  adminResetRelic,
} from '#app/command/relic/admin'
import {
  buildAdminRelicCopy,
  listAdminRelics,
} from '#app/query/relic/admin'
import { RelicError } from '#core/relic/error'
import {
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  adminRelicAssignHandler,
  adminRelicAwakenHandler,
  adminRelicReleaseHandler,
  adminRelicResetHandler,
  adminRelicsListHandler,
} from './index'

vi.mock('#app/command/relic/admin')
vi.mock('#app/query/relic/admin')

const RECORD = { id: SOME_ID }
const COPY = {
  id: SOME_ID,
  holder: null,
}

describe('admin relic handlers (slice 050)', () => {
  beforeEach(() => {
    vi.mocked(buildAdminRelicCopy).mockResolvedValue(COPY as never)
    for (const command of [
      adminAssignRelic,
      adminAwakenRelic,
      adminReleaseRelic,
      adminResetRelic,
    ]) {
      vi.mocked(command).mockResolvedValue(RECORD as never)
    }
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  const okCopy = {
    status: 'ok',
    data: { copy: COPY },
  }

  it('lists every copy', async () => {
    vi.mocked(listAdminRelics).mockResolvedValue([ COPY ] as never)
    expect((await callHandler(adminRelicsListHandler)).body).toEqual({
      status: 'ok',
      data: { copies: [ COPY ] },
    })
    vi.mocked(listAdminRelics).mockRejectedValue(new Error('db'))
    expect(errorMessage(await callHandler(adminRelicsListHandler))).toBe('db')
  })

  it('releases, resets and awakens a copy by id', async () => {
    const params = { copy_id: SOME_ID }
    for (const [ handler, command ] of [
      [ adminRelicReleaseHandler, adminReleaseRelic ],
      [ adminRelicResetHandler, adminResetRelic ],
      [ adminRelicAwakenHandler, adminAwakenRelic ],
    ] as const) {
      expect((await callHandler(handler, { params })).body).toEqual(okCopy)
      expect(command).toHaveBeenCalledWith(expect.objectContaining({ copy_id: SOME_ID }))
      expect(errorMessage(await callHandler(handler, { params: { copy_id: 'x' } }))).toBe(RelicError.NOT_FOUND)
    }
    expect(buildAdminRelicCopy).toHaveBeenCalledWith(RECORD, expect.any(Number))
  })

  it('assigns a copy to a valid city only', async () => {
    const params = { copy_id: SOME_ID }
    expect((await callHandler(adminRelicAssignHandler, {
      params,
      body: { city_id: SOME_ID },
    })).body).toEqual(okCopy)
    expect(adminAssignRelic).toHaveBeenCalledWith(expect.objectContaining({
      copy_id: SOME_ID,
      city_id: SOME_ID,
    }))
    expect(errorMessage(await callHandler(adminRelicAssignHandler, {
      params,
      body: { city_id: 'x' },
    }))).toBe(RelicError.INVALID_TRANSFER_TARGET)
    expect(errorMessage(await callHandler(adminRelicAssignHandler, {
      params: {},
      body: { city_id: SOME_ID },
    }))).toBe(RelicError.NOT_FOUND)
  })
})

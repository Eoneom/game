import { RequestError } from '@eoneom/api-client'
import { abandonOutpost } from '#app/command/outpost/abandon'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
} from '#web/test-support/handler'
import { outpostAbandonHandler } from './abandon'

vi.mock('#app/command/outpost/abandon')

describe('outpostAbandonHandler (slice 058)', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('answers 400 without an outpost id', async () => {
    const call = await callHandler(outpostAbandonHandler as never)
    expect(call.status).toBe(400)
    expect(call.body).toEqual({
      status: 'nok',
      error_code: RequestError.OUTPOST_ID_NOT_FOUND,
    })
    expect(abandonOutpost).not.toHaveBeenCalled()
  })

  it('abandons the outpost and answers the result', async () => {
    vi.mocked(abandonOutpost).mockResolvedValue({ movement_id: 'm1' } as never)
    const call = await callHandler(outpostAbandonHandler as never, { params: { outpost_id: SOME_ID } })
    expect(abandonOutpost).toHaveBeenCalledWith({
      outpost_id: SOME_ID,
      player_id: HANDLER_PLAYER_ID,
    })
    expect(call.status).toBe(200)
    expect(call.body).toEqual({
      status: 'ok',
      data: { movement_id: 'm1' },
    })
    const error = new Error('outpost:not-found')
    vi.mocked(abandonOutpost).mockRejectedValue(error)
    expect((await callHandler(outpostAbandonHandler as never, { params: { outpost_id: SOME_ID } })).error).toBe(error)
  })
})

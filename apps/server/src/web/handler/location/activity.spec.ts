import { RequestError } from '@eoneom/api-client'
import { LocationActivityQuery } from '#query/location/activity'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
} from '#web/test-support/handler'
import {
  cityActivityHandler,
  outpostActivityHandler,
} from './activity'

const ACTIVITY = {
  building: null,
  building_queue_depth: 1,
  research: null,
  research_queue_depth: 0,
  recruitment: null,
  recruitment_queue_depth: 2,
  fortification: null,
  fortification_queue_depth: 0,
  fortification_available: true,
  movements: [],
}

describe('location activity handlers', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('answers the activity of a city and of an outpost', async () => {
    const run = vi.spyOn(LocationActivityQuery.prototype, 'run').mockResolvedValue({
      ...ACTIVITY,
      internal: 'dropped',
    } as never)
    const city = await callHandler(cityActivityHandler, { params: { city_id: SOME_ID } })
    const outpost = await callHandler(outpostActivityHandler, { params: { outpost_id: SOME_ID } })
    expect(run.mock.calls.map(([ args ]) => args)).toEqual([
      {
        player_id: HANDLER_PLAYER_ID,
        location: {
          type: 'city',
          city_id: SOME_ID,
        },
      },
      {
        player_id: HANDLER_PLAYER_ID,
        location: {
          type: 'outpost',
          outpost_id: SOME_ID,
        },
      },
    ])
    for (const call of [ city, outpost ]) {
      expect(call.body).toEqual({
        status: 'ok',
        data: ACTIVITY,
      })
    }
  })

  it('answers 400 without a location id', async () => {
    const city = await callHandler(cityActivityHandler)
    expect(city.status).toBe(400)
    expect(city.body).toEqual({
      status: 'nok',
      error_code: RequestError.CITY_ID_NOT_FOUND,
    })
    const outpost = await callHandler(outpostActivityHandler, { params: { outpost_id: [ 'a', 'b' ] } })
    expect(outpost.status).toBe(400)
    expect(outpost.body).toEqual({
      status: 'nok',
      error_code: RequestError.OUTPOST_ID_NOT_FOUND,
    })
  })

  it('passes query failures on', async () => {
    const error = new Error('city:not-found')
    vi.spyOn(LocationActivityQuery.prototype, 'run').mockRejectedValue(error)
    expect((await callHandler(cityActivityHandler, { params: { city_id: SOME_ID } })).error).toBe(error)
    expect((await callHandler(outpostActivityHandler, { params: { outpost_id: SOME_ID } })).error).toBe(error)
  })
})

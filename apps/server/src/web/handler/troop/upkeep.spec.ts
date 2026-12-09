import { RequestError } from '@eoneom/api-client'
import type {
  NextFunction,
  Request,
  Response,
} from 'express'
import {
  troopDisbandHandler,
  troopUpkeepHandler,
} from './upkeep'
import * as disband from '#app/command/troop/disband'
import * as query from '#app/query/troop/upkeep'
import type { UpkeepView } from '#core/troop/view'

/** Slice 077 §8: `GET /troop/upkeep` and `POST /troop/disband`. */
describe('troop upkeep handlers', () => {
  const res = () => {
    const response = {
      locals: { player_id: 'p1' },
      status: vi.fn(),
      json: vi.fn(),
    }
    response.status.mockReturnValue(response)
    response.json.mockReturnValue(response)
    return response
  }
  const next = vi.fn()

  afterEach(() => {
    vi.restoreAllMocks()
    next.mockReset()
  })

  it('sends the upkeep view', async () => {
    const view = { status: 'fed' } as UpkeepView
    vi.spyOn(query, 'getUpkeepView').mockResolvedValue(view)
    const response = res()
    await troopUpkeepHandler({} as Request, response as unknown as Response, next as NextFunction)
    expect(query.getUpkeepView).toHaveBeenCalledWith({ player_id: 'p1' })
    expect(response.json).toHaveBeenCalledWith({
      status: 'ok',
      data: view,
    })
  })

  it('passes a failed read on', async () => {
    const error = new Error('boom')
    vi.spyOn(query, 'getUpkeepView').mockRejectedValue(error)
    await troopUpkeepHandler({} as Request, res() as unknown as Response, next as NextFunction)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('disbands free units', async () => {
    vi.spyOn(disband, 'disbandTroops').mockResolvedValue({ disbanded: 3 })
    const response = res()
    await troopDisbandHandler({
      body: {
        location: {
          kind: 'outpost',
          id: 'o1',
        },
        code: 'legionnaire',
        count: '3',
      },
    } as Request, response as unknown as Response, next as NextFunction)
    expect(disband.disbandTroops).toHaveBeenCalledWith({
      player_id: 'p1',
      location: {
        kind: 'outpost',
        id: 'o1',
      },
      code: 'legionnaire',
      count: 3,
    })
    expect(response.json).toHaveBeenCalledWith({
      status: 'ok',
      data: { disbanded: 3 },
    })
  })

  it('refuses a body without a place or a code', async () => {
    const no_place = res()
    await troopDisbandHandler({ body: {} } as Request, no_place as unknown as Response, next as NextFunction)
    expect(no_place.status).toHaveBeenCalledWith(400)
    expect(no_place.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.CITY_ID_NOT_FOUND,
    })

    const no_outpost = res()
    await troopDisbandHandler({ body: { location: { kind: 'outpost' } } } as Request, no_outpost as unknown as Response, next as NextFunction)
    expect(no_outpost.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.OUTPOST_ID_NOT_FOUND,
    })

    const no_code = res()
    await troopDisbandHandler({
      body: {
        location: {
          kind: 'city',
          id: 'c1',
        },
      },
    } as Request, no_code as unknown as Response, next as NextFunction)
    expect(no_code.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.TROOP_CODE_NOT_FOUND,
    })
  })

  it('passes a refused disband on', async () => {
    const error = new Error('troop:disband-not-allowed')
    vi.spyOn(disband, 'disbandTroops').mockRejectedValue(error)
    await troopDisbandHandler({
      body: {
        location: {
          kind: 'city',
          id: 'c1',
        },
        code: 'legionnaire',
        count: 1,
      },
    } as Request, res() as unknown as Response, next as NextFunction)
    expect(next).toHaveBeenCalledWith(error)
  })
})

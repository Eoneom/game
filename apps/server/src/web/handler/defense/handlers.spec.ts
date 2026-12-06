import { RequestError } from '@eoneom/api-client'
import { buildDefense } from '#app/command/defense/build'
import { cancelDefenseBuild } from '#app/command/defense/cancel'
import { cancelQueuedDefenseBuild } from '#command/defense/cancel-queued'
import { reorderDefenseBuildQueue } from '#command/defense/reorder-queue'
import { reorderTroopRecruitQueue } from '#command/troop/reorder-queue'
import { DefenseListQuery } from '#query/defense/list'
import { DefenseCode } from '#core/defense/constant/code'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
} from '#web/test-support/handler'
import { defenseBuildHandler } from './build'
import { defenseCancelHandler } from './cancel'
import { defenseCancelQueuedHandler } from './cancel-queued'
import { defenseListHandler } from './list'
import { defenseReorderQueueHandler } from './reorder-queue'
import { troopReorderQueueHandler } from '../troop/reorder-queue'

vi.mock('#app/command/defense/build')
vi.mock('#app/command/defense/cancel')
vi.mock('#command/defense/cancel-queued')
vi.mock('#command/defense/reorder-queue')
vi.mock('#command/troop/reorder-queue')

const nok = (error_code: string) => ({
  status: 'nok',
  error_code,
})

describe('defense and queue handlers', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetAllMocks()
  })

  it('builds defenses after checking the city, the count and the code', async () => {
    const build = (body: Record<string, unknown>) => callHandler(defenseBuildHandler as never, { body })
    const refusals = [
      [ {}, RequestError.CITY_ID_NOT_FOUND ],
      [ {
        city_id: SOME_ID,
        count: 0,
      }, RequestError.COUNT_NOT_FOUND ],
      [ {
        city_id: SOME_ID,
        count: 1.5,
      }, RequestError.COUNT_NOT_FOUND ],
      [ {
        city_id: SOME_ID,
        count: '2',
      }, RequestError.COUNT_NOT_FOUND ],
      [ {
        city_id: SOME_ID,
        count: 2,
        defense_code: 'moat',
      }, RequestError.DEFENSE_CODE_NOT_FOUND ],
      [ {
        city_id: SOME_ID,
        count: 2,
      }, RequestError.DEFENSE_CODE_NOT_FOUND ],
    ] as const
    for (const [ body, error_code ] of refusals) {
      const call = await build(body)
      expect(call.status).toBe(400)
      expect(call.body).toEqual(nok(error_code))
    }
    expect(buildDefense).not.toHaveBeenCalled()

    const call = await build({
      city_id: SOME_ID,
      count: 3,
      defense_code: DefenseCode.TURRET,
    })
    expect(buildDefense).toHaveBeenCalledWith({
      city_id: SOME_ID,
      count: 3,
      player_id: HANDLER_PLAYER_ID,
      defense_code: DefenseCode.TURRET,
    })
    expect(call.status).toBe(200)
    expect(call.body).toEqual({ status: 'ok' })

    const error = new Error('defense:not-enough-capacity')
    vi.mocked(buildDefense).mockRejectedValue(error)
    expect((await build({
      city_id: SOME_ID,
      count: 3,
      defense_code: DefenseCode.TURRET,
    })).error).toBe(error)
  })

  it('cancels the running batch of a city', async () => {
    const missing = await callHandler(defenseCancelHandler as never, { body: {} })
    expect(missing.status).toBe(400)
    expect(missing.body).toEqual(nok(RequestError.CITY_ID_NOT_FOUND))
    const call = await callHandler(defenseCancelHandler as never, { body: { city_id: SOME_ID } })
    expect(cancelDefenseBuild).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
    })
    expect(call.body).toEqual({ status: 'ok' })
    expect((await callHandler(defenseCancelHandler as never, { body: { city_id: SOME_ID } }, {})).error).toBeInstanceOf(Error)
  })

  it('cancels a queued batch', async () => {
    expect((await callHandler(defenseCancelQueuedHandler, { body: {} })).body).toEqual(nok(RequestError.CITY_ID_NOT_FOUND))
    expect((await callHandler(defenseCancelQueuedHandler, { body: { city_id: SOME_ID } })).body).toEqual(nok(RequestError.QUEUE_ITEM_ID_NOT_FOUND))
    const call = await callHandler(defenseCancelQueuedHandler, {
      body: {
        city_id: SOME_ID,
        queue_item_id: 'q1',
      },
    })
    expect(cancelQueuedDefenseBuild).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
      queue_item_id: 'q1',
    })
    expect(call.body).toEqual({ status: 'ok' })
    expect((await callHandler(defenseCancelQueuedHandler, {
      body: {
        city_id: SOME_ID,
        queue_item_id: 'q1',
      },
    }, {})).error).toBeInstanceOf(Error)
  })

  it.each([
    [ 'defense', defenseReorderQueueHandler, reorderDefenseBuildQueue ],
    [ 'troop', troopReorderQueueHandler, reorderTroopRecruitQueue ],
  ] as const)('reorders the %s queue with a list of ids only', async (_name, handler, command) => {
    expect((await callHandler(handler, { body: { queue_item_ids: [] } })).body).toEqual(nok(RequestError.CITY_ID_NOT_FOUND))
    expect((await callHandler(handler, {
      body: {
        city_id: SOME_ID,
        queue_item_ids: [ 1 ],
      },
    })).body).toEqual(nok(RequestError.QUEUE_ITEM_IDS_NOT_FOUND))
    expect(command).not.toHaveBeenCalled()
    const call = await callHandler(handler, {
      body: {
        city_id: SOME_ID,
        queue_item_ids: [ 'b', 'a' ],
      },
    })
    expect(command).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
      queue_item_ids: [ 'b', 'a' ],
    })
    expect(call.body).toEqual({ status: 'ok' })
    expect((await callHandler(handler, {
      body: {
        city_id: SOME_ID,
        queue_item_ids: [],
      },
    }, {})).error).toBeInstanceOf(Error)
  })

  it('lists the defenses of a city, and answers 400 without a city', async () => {
    const missing = await callHandler(defenseListHandler)
    expect(missing.status).toBe(400)
    expect(missing.body).toEqual(nok(RequestError.CITY_ID_NOT_FOUND))

    const run = vi.spyOn(DefenseListQuery.prototype, 'run').mockResolvedValue({
      defenses: [],
      costs: {},
      requirements: {},
      city_wall_level: 1,
      capacity: {
        total: 10,
        used: 0,
        queued: 0,
      },
      pending_build: null,
      build_queue: [],
      build_queue_limit: 3,
    } as never)
    const call = await callHandler(defenseListHandler, { params: { city_id: SOME_ID } })
    expect(run).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      city_id: SOME_ID,
    })
    expect(call.body).toMatchObject({
      status: 'ok',
      data: {
        city_wall_level: 1,
        defenses: [],
        build_queue_limit: 3,
      },
    })
    run.mockRejectedValue(new Error('city:not-found'))
    expect((await callHandler(defenseListHandler, { params: { city_id: SOME_ID } })).error).toBeInstanceOf(Error)
  })
})

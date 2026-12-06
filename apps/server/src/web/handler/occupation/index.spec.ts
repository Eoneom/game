import {
  haulTribute,
  launchRevolt,
  setOccupationPolicy,
  setOccupationStrategy,
  withdrawOccupation,
} from '#app/command/occupation/actions'
import { listOccupationViews } from '#app/query/occupation/list'
import { getOccupationView } from '#app/query/occupation/view'
import { OccupationError } from '#core/occupation/error'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  occupationGetHandler,
  occupationHaulHandler,
  occupationListHandler,
  occupationPolicyHandler,
  occupationRevoltHandler,
  occupationStrategyHandler,
  occupationWithdrawHandler,
} from './index'

vi.mock('#app/command/occupation/actions')
vi.mock('#app/query/occupation/list')
vi.mock('#app/query/occupation/view')

const VIEW = { id: SOME_ID }
const params = { occupation_id: SOME_ID }

describe('occupation handlers (slice 070)', () => {
  beforeEach(() => {
    vi.mocked(getOccupationView).mockResolvedValue(VIEW as never)
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  it('lists the player\'s occupations', async () => {
    vi.mocked(listOccupationViews).mockResolvedValue([ VIEW ] as never)
    const call = await callHandler(occupationListHandler)
    expect(listOccupationViews).toHaveBeenCalledWith(expect.objectContaining({ player_id: HANDLER_PLAYER_ID }))
    expect(call.body).toEqual({
      status: 'ok',
      data: { occupations: [ VIEW ] },
    })
  })

  it('answers one occupation and refuses a malformed id', async () => {
    const call = await callHandler(occupationGetHandler, { params })
    expect(call.body).toEqual({
      status: 'ok',
      data: { occupation: VIEW },
    })
    expect(errorMessage(await callHandler(occupationGetHandler, { params: { occupation_id: 'x' } }))).toBe(OccupationError.NOT_FOUND)
    expect(errorMessage(await callHandler(occupationGetHandler))).toBe(OccupationError.NOT_FOUND)
  })

  it('sets the policy and the strategy, then answers the updated occupation', async () => {
    const policy = await callHandler(occupationPolicyHandler, {
      params,
      body: { policy: 'tribute' },
    })
    expect(setOccupationPolicy).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      occupation_id: SOME_ID,
      policy: 'tribute',
    })
    expect(policy.body).toEqual({
      status: 'ok',
      data: { occupation: VIEW },
    })

    const strategy = await callHandler(occupationStrategyHandler, {
      params,
      body: undefined,
    })
    expect(setOccupationStrategy).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      occupation_id: SOME_ID,
      combat_strategy: undefined,
    })
    expect(strategy.body).toEqual({
      status: 'ok',
      data: { occupation: VIEW },
    })
  })

  it('haul validates the destination and the troops before hauling', async () => {
    const haul = (body: unknown) => callHandler(occupationHaulHandler, {
      params,
      body,
    })
    const destination = {
      x: 3,
      y: 4,
    }
    expect(errorMessage(await haul({ troops: [] }))).toBe(OccupationError.INVALID_HAUL)
    expect(errorMessage(await haul({
      destination: 'home',
      troops: [],
    }))).toBe(OccupationError.INVALID_HAUL)
    expect(errorMessage(await haul({
      destination: {
        x: 1.5,
        y: 4,
      },
      troops: [],
    }))).toBe(OccupationError.INVALID_HAUL)
    expect(errorMessage(await haul({
      destination,
      troops: 'all',
    }))).toBe(OccupationError.INVALID_HAUL)
    expect(errorMessage(await haul({
      destination,
      troops: [
        {
          code: 'hauler',
          count: -1,
        },
      ],
    }))).toBe(OccupationError.INVALID_HAUL)
    expect(errorMessage(await haul({
      destination,
      troops: [ null ],
    }))).toBe(OccupationError.INVALID_HAUL)
    expect(haulTribute).not.toHaveBeenCalled()

    vi.mocked(haulTribute).mockResolvedValue({ movement_id: 'm1' } as never)
    const call = await haul({
      destination,
      troops: [
        {
          code: 'hauler',
          count: 4,
        },
      ],
    })
    expect(haulTribute).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      occupation_id: SOME_ID,
      troops: [
        {
          code: 'hauler',
          count: 4,
        },
      ],
      destination,
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: { movement_id: 'm1' },
    })
  })

  it('withdraws toward an optional destination', async () => {
    const call = await callHandler(occupationWithdrawHandler, {
      params,
      body: {
        destination: {
          x: 7,
          y: 8,
        },
      },
    })
    await callHandler(occupationWithdrawHandler, { params })
    expect(vi.mocked(withdrawOccupation).mock.calls.map(([ args ]) => args.destination)).toEqual([
      {
        x: 7,
        y: 8,
      },
      null,
    ])
    expect(call.body).toEqual({
      status: 'ok',
      data: { withdrawn: true },
    })
  })

  it('launches a revolt with the chosen strategy', async () => {
    vi.mocked(launchRevolt).mockResolvedValue({ battle_id: 'b1' } as never)
    const call = await callHandler(occupationRevoltHandler, {
      params,
      body: { combat_strategy: 'aggressive' },
    })
    expect(launchRevolt).toHaveBeenCalledWith({
      player_id: HANDLER_PLAYER_ID,
      occupation_id: SOME_ID,
      combat_strategy: 'aggressive',
    })
    expect(call.body).toEqual({
      status: 'ok',
      data: { battle_id: 'b1' },
    })
  })
})

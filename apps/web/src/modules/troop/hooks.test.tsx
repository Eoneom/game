import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MovementAction, TroopCode, TroopError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import {
  troopKeys,
  useCancelQueuedTroopRecruitment,
  useCancelTroop,
  useCityRecruitQueue,
  useCreateMovement,
  useGetMovement,
  useGetTroop,
  useListIncomingMovements,
  useListMovements,
  useListTroops,
  useMovementCapacity,
  useRecruitTroop,
} from './hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

const cityTroops = {
  troops: [ { id: 't1', code: TroopCode.EXPLORER, count: 3 } ],
  recruit_queue: [ { id: 'q1' } ],
  recruit_queue_limit: 2,
}

describe('troop hooks', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  it('reads the city troops and the recruitment queue from one request', async () => {
    const listCity = vi.spyOn(client.troop, 'listCity').mockResolvedValue(ok(cityTroops) as never)
    const { wrapper } = createQueryWrapper()

    const troops = renderHook(() => useListTroops({ cityId: 'c1' }), { wrapper })
    const queue = renderHook(() => useCityRecruitQueue('c1'), { wrapper })

    await waitFor(() => expect(troops.result.current.data).toEqual(cityTroops.troops))
    await waitFor(() => expect(queue.result.current.data).toEqual({ queue: cityTroops.recruit_queue, limit: 2 }))
    expect(listCity).toHaveBeenCalledWith('tok', { city_id: 'c1' })
  })

  it('reads the outpost troops when the scope is an outpost', async () => {
    const listCity = vi.spyOn(client.troop, 'listCity')
    const listOutpost = vi.spyOn(client.troop, 'listOutpost').mockResolvedValue(ok({ troops: [ { id: 'o1' } ] }) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useListTroops({ outpostId: 'p1' }), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual([ { id: 'o1' } ]))
    expect(listOutpost).toHaveBeenCalledWith('tok', { outpost_id: 'p1' })
    expect(listCity).not.toHaveBeenCalled()
  })

  it('turns an API refusal into a query error carrying the error code', async () => {
    vi.spyOn(client.troop, 'get').mockResolvedValue(nok(TroopError.NOT_FOUND) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useGetTroop('t1'), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.message).toBe(TroopError.NOT_FOUND)
  })

  it('does not ask for a troop or a movement without an id', () => {
    const get = vi.spyOn(client.troop, 'get')
    const getMovement = vi.spyOn(client.troop, 'getMovement')
    const { wrapper } = createQueryWrapper()

    const troop = renderHook(() => useGetTroop(null), { wrapper })
    const movement = renderHook(() => useGetMovement(undefined), { wrapper })

    expect(troop.result.current.fetchStatus).toBe('idle')
    expect(movement.result.current.fetchStatus).toBe('idle')
    expect(get).not.toHaveBeenCalled()
    expect(getMovement).not.toHaveBeenCalled()
  })

  it('reads movements, incoming movements, one movement and the movement capacity', async () => {
    vi.spyOn(client.troop, 'listMovement').mockResolvedValue(ok({ movements: [ { id: 'm1' } ] }) as never)
    vi.spyOn(client.troop, 'listIncomingMovement').mockResolvedValue(ok({ movements: [ { id: 'i1' } ] }) as never)
    const getMovement = vi.spyOn(client.troop, 'getMovement').mockResolvedValue(ok({ id: 'm1' }) as never)
    vi.spyOn(client.troop, 'getMovementCapacity').mockResolvedValue(ok({ used: 1, limit: 3 }) as never)
    const { wrapper } = createQueryWrapper()

    const list = renderHook(() => useListMovements(), { wrapper })
    const incoming = renderHook(() => useListIncomingMovements(), { wrapper })
    const one = renderHook(() => useGetMovement('m1'), { wrapper })
    const capacity = renderHook(() => useMovementCapacity(), { wrapper })

    await waitFor(() => expect(list.result.current.data).toEqual([ { id: 'm1' } ]))
    await waitFor(() => expect(incoming.result.current.data).toEqual([ { id: 'i1' } ]))
    await waitFor(() => expect(one.result.current.data).toEqual({ id: 'm1' }))
    await waitFor(() => expect(capacity.result.current.data).toEqual({ used: 1, limit: 3 }))
    expect(getMovement).toHaveBeenCalledWith('tok', { movement_id: 'm1' })
  })

  it('fails a list read that answers without data', async () => {
    vi.spyOn(client.troop, 'listMovement').mockResolvedValue(ok() as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useListMovements(), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.message).toBe('no data')
  })

  it('recruits with the city, the unit code and the count, then refreshes the city troops', async () => {
    const recruit = vi.spyOn(client.troop, 'recruit').mockResolvedValue(ok() as never)
    const burst = vi.fn()
    window.addEventListener('eoneom:fx-burst', burst)
    const { wrapper, queryClient } = createQueryWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useRecruitTroop('c1'), { wrapper })
    await act(() => result.current.mutateAsync({ code: TroopCode.EXPLORER, count: 5 }))

    expect(recruit).toHaveBeenCalledWith('tok', { city_id: 'c1', troop_code: TroopCode.EXPLORER, count: 5 })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: troopKeys.cityList('c1') })
    expect(burst).toHaveBeenCalled()
    window.removeEventListener('eoneom:fx-burst', burst)
  })

  it('shows the French reason when the recruitment is refused', async () => {
    vi.spyOn(client.troop, 'recruit').mockResolvedValue(nok(TroopError.QUEUE_FULL) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useRecruitTroop('c1'), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ code: TroopCode.EXPLORER, count: 1 }).catch(() => undefined)
    })

    expect(radioError).toHaveBeenCalledWith('La file de recrutement est pleine')
  })

  it('cancels the current recruitment and a queued batch', async () => {
    const cancel = vi.spyOn(client.troop, 'cancel').mockResolvedValue(ok() as never)
    const cancelQueued = vi.spyOn(client.troop, 'cancelQueued').mockResolvedValue(nok(TroopError.QUEUE_ITEM_NOT_FOUND) as never)
    const { wrapper } = createQueryWrapper()

    const current = renderHook(() => useCancelTroop('c1'), { wrapper })
    const queued = renderHook(() => useCancelQueuedTroopRecruitment('c1'), { wrapper })
    await act(() => current.result.current.mutateAsync())
    await act(async () => {
      await queued.result.current.mutateAsync('q1').catch(() => undefined)
    })

    expect(cancel).toHaveBeenCalledWith('tok', { city_id: 'c1' })
    expect(cancelQueued).toHaveBeenCalledWith('tok', { city_id: 'c1', queue_item_id: 'q1' })
    expect(radioError).toHaveBeenCalledWith('Élément de file de recrutement introuvable')
  })

  it('refuses to recruit or cancel without a city', async () => {
    const recruit = vi.spyOn(client.troop, 'recruit')
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useRecruitTroop(''), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ code: TroopCode.EXPLORER, count: 1 }).catch(() => undefined)
    })

    expect(recruit).not.toHaveBeenCalled()
    expect(radioError).toHaveBeenCalledWith('Une erreur est survenue')
  })

  it('sends a movement with its payload and announces the troops are on their way', async () => {
    const createMovement = vi.spyOn(client.troop, 'createMovement').mockResolvedValue(ok({ movement_id: 'm9' }) as never)
    const { wrapper } = createQueryWrapper()
    const params = {
      action: MovementAction.ATTACK,
      origin: { x: 1, y: 2 },
      destination: { x: 3, y: 4 },
      troops: [ { code: TroopCode.EXPLORER, count: 2 } ],
    }

    const { result } = renderHook(() => useCreateMovement(), { wrapper })
    let data: unknown
    await act(async () => {
      data = await result.current.mutateAsync(params)
    })

    expect(createMovement).toHaveBeenCalledWith('tok', params)
    expect(data).toEqual({ movement_id: 'm9' })
    expect(radioInfo).toHaveBeenCalledWith('Les troupes sont en route')
  })

  it('explains a refused movement in French', async () => {
    vi.spyOn(client.troop, 'createMovement').mockResolvedValue(nok(TroopError.MOVEMENT_LIMIT_REACHED) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useCreateMovement(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({
        action: MovementAction.ATTACK,
        origin: { x: 1, y: 2 },
        troops: [],
      }).catch(() => undefined)
    })

    expect(radioInfo).not.toHaveBeenCalled()
    expect(radioError).toHaveBeenCalledWith('Limite de mouvements simultanés atteinte : construisez un centre de commandement')
  })
})

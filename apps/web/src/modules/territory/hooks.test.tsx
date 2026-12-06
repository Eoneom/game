import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TerritoryError } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ token: 'tok' as string | null }))

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: mocks.token }) }))

import { client } from '#helpers/api'
import type { ViewportBounds } from '#map/viewport'
import { resetPassageGone, territoryKeyIntersects, useShowPassage, useWorldTerritory, usePassageGone } from '#territory/hooks'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'

const range = (min_x: number, min_y: number, size = 10): ViewportBounds => ({ min_x, max_x: min_x + size - 1, min_y, max_y: min_y + size - 1 })

describe('territory hooks (slice 065)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    mocks.token = 'tok'
    resetPassageGone()
  })

  it('reads the claimed cells around the drawn range, padded by half', async () => {
    const territory = vi.spyOn(client.world, 'territory').mockResolvedValue(ok({ cells: [] }) as never)
    const { result } = renderHook(() => useWorldTerritory(range(100, 100)), { wrapper: createQueryWrapper().wrapper })

    await waitFor(() => expect(result.current.data).toEqual({ cells: [] }))
    expect(territory).toHaveBeenCalledWith('tok', { min_x: 95, max_x: 114, min_y: 95, max_y: 114 })
  })

  it('keeps the fetched bounds while the range stays inside, and refetches 150 ms after it leaves them', async () => {
    const territory = vi.spyOn(client.world, 'territory').mockResolvedValue(ok({ cells: [] }) as never)
    const { result, rerender } = renderHook(({ view }) => useWorldTerritory(view), {
      wrapper: createQueryWrapper().wrapper,
      initialProps: { view: range(100, 100) },
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    rerender({ view: range(102, 102) })
    await new Promise(resolve => setTimeout(resolve, 200))
    expect(territory).toHaveBeenCalledTimes(1)

    rerender({ view: range(140, 140) })
    expect(territory).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(territory).toHaveBeenCalledTimes(2))
    expect(territory).toHaveBeenLastCalledWith('tok', { min_x: 135, max_x: 154, min_y: 135, max_y: 154 })
  })

  it('reads nothing without a range or a session', async () => {
    const territory = vi.spyOn(client.world, 'territory')
    const none = renderHook(() => useWorldTerritory(null), { wrapper: createQueryWrapper().wrapper })
    mocks.token = null
    const anonymous = renderHook(() => useWorldTerritory(range(1, 1)), { wrapper: createQueryWrapper().wrapper })
    await act(async () => undefined)

    expect(none.result.current.fetchStatus).toBe('idle')
    expect(anonymous.result.current.fetchStatus).toBe('idle')
    expect(territory).not.toHaveBeenCalled()
  })

  it.each([
    [ 'a refusal', nok('request:invalid'), 'request:invalid' ],
    [ 'an empty answer', ok(), 'no data' ],
  ])('surfaces %s as an error', async (_, answer, message) => {
    vi.spyOn(client.world, 'territory').mockResolvedValue(answer as never)
    const { result } = renderHook(() => useWorldTerritory(range(1, 1)), { wrapper: createQueryWrapper().wrapper })

    await waitFor(() => expect(result.current.error?.message).toBe(message))
  })

  it('tells whether a territory query key meets the changed bounds', () => {
    const changed = { min_x: 10, max_x: 20, min_y: 10, max_y: 20 }
    expect(territoryKeyIntersects([ 'world', 'territory', 1, 15, 1, 15 ], changed)).toBe(true)
    expect(territoryKeyIntersects([ 'world', 'territory', 30, 40, 30, 40 ], changed)).toBe(false)
    expect(territoryKeyIntersects([ 'world', 'territory' ], changed)).toBe(true)
    expect(territoryKeyIntersects([ 'world', 'sites' ], changed)).toBe(false)
  })

  it('centres the map on a passage still on the viewer\'s land', async () => {
    vi.spyOn(client.world, 'territoryPassage').mockResolvedValue(ok({ coordinates: { x: 4, y: 5 } }) as never)
    const showOnMap = vi.fn()
    const { result } = renderHook(() => useShowPassage(showOnMap))

    await act(() => result.current('m1'))

    expect(showOnMap).toHaveBeenCalledWith({ x: 4, y: 5 })
  })

  it('marks a passage gone once it left the viewer\'s land', async () => {
    vi.spyOn(client.world, 'territoryPassage').mockResolvedValue(nok(TerritoryError.PASSAGE_NOT_VISIBLE) as never)
    const showOnMap = vi.fn()
    const gone = renderHook(() => usePassageGone('m2'))
    const { result } = renderHook(() => useShowPassage(showOnMap))

    await act(() => result.current('m2'))
    await act(() => result.current('m2'))

    expect(showOnMap).not.toHaveBeenCalled()
    expect(gone.result.current).toBe(true)
  })

  it('throws other passage errors, and does nothing without a session or a position', async () => {
    const passage = vi.spyOn(client.world, 'territoryPassage').mockResolvedValueOnce(nok('request:invalid') as never).mockResolvedValueOnce(ok({}) as never)
    const showOnMap = vi.fn()
    const { result } = renderHook(() => useShowPassage(showOnMap))

    await expect(result.current('m3')).rejects.toThrow('request:invalid')
    await act(() => result.current('m3'))
    expect(showOnMap).not.toHaveBeenCalled()

    mocks.token = null
    const anonymous = renderHook(() => useShowPassage(showOnMap))
    await act(() => anonymous.result.current('m3'))
    expect(passage).toHaveBeenCalledTimes(2)
  })
})

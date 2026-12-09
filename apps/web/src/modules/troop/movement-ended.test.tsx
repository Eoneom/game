import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { AppEvent, TroopCode, TroopError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { queryClient } from '#helpers/query-client'
import { radioError } from '#ui/radio/store'
import { registerTroopWsListeners } from '#troop/ws-listener'
import { troopKeys, useGetMovement } from '#troop/hooks'
import { useMovementEstimate } from '#movement/api/estimate'
import { nok, ok } from '../../test-utils/query'

/**
 * A movement that ends while it is shown (arrival, halt, battle over): the server answers `troop:movement:not-found`
 * to the refetch that follows `troop:movement-finished`. That answer means « ended », not an error.
 */

const handlers = vi.hoisted(() => new Map<string, (payload: unknown) => void>())

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => handlers.set(event, handler) } }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
}))

const emit = (event: AppEvent) => act(() => handlers.get(event)?.({}))

const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
)

describe('a movement that ends while it is shown', () => {
  beforeAll(() => registerTroopWsListeners())

  afterEach(() => {
    queryClient.clear()
    vi.mocked(radioError).mockClear()
    vi.restoreAllMocks()
  })

  it('turns the not-found refetch after the arrival into « ended », without an error toast or a second request', async () => {
    const getMovement = vi.spyOn(client.troop, 'getMovement')
      .mockResolvedValueOnce(ok({ action: 'explore' }) as never)
      .mockResolvedValue(nok(TroopError.MOVEMENT_NOT_FOUND) as never)

    const { result } = renderHook(() => useGetMovement('m1'), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual({ action: 'explore' }))

    emit(AppEvent.TroopMovementFinished)
    await waitFor(() => expect(result.current.data).toBeNull())
    expect(result.current.isError).toBe(false)
    expect(radioError).not.toHaveBeenCalled()
    expect(getMovement).toHaveBeenCalledTimes(2)

    // Another arrival or a battle end does not ask for the ended movement again.
    emit(AppEvent.TroopMovementFinished)
    emit(AppEvent.BattleFinished)
    await act(async () => { await queryClient.refetchQueries({ type: 'active', stale: true }) })
    expect(getMovement).toHaveBeenCalledTimes(2)
    expect(radioError).not.toHaveBeenCalled()
  })

  it('still refreshes a movement under way when another one arrives', async () => {
    const getMovement = vi.spyOn(client.troop, 'getMovement').mockResolvedValue(ok({ action: 'transport' }) as never)

    renderHook(() => useGetMovement('m2'), { wrapper })
    await waitFor(() => expect(getMovement).toHaveBeenCalledTimes(1))

    emit(AppEvent.TroopMovementFinished)
    await waitFor(() => expect(getMovement).toHaveBeenCalledTimes(2))
  })

  it('keeps other refusals visible', async () => {
    vi.spyOn(client.troop, 'getMovement').mockResolvedValue(nok(TroopError.MOVEMENT_NOT_OWNER) as never)

    const { result } = renderHook(() => useGetMovement('m3'), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(radioError).toHaveBeenCalledWith('Vous n\'êtes pas propriétaire de ce mouvement')
  })

  it('ends the « Modifier » wizard quietly when its estimate meets the arrival first', async () => {
    const getMovement = vi.spyOn(client.troop, 'getMovement').mockResolvedValue(ok({ action: 'explore' }) as never)
    vi.spyOn(client.troop, 'estimateMovement').mockResolvedValue(nok(TroopError.MOVEMENT_NOT_FOUND) as never)
    const order = { origin: { x: 0, y: 0 }, troops: [ { code: TroopCode.EXPLORER, count: 2 } ], movement_id: 'm5' }

    // The wizard shows the movement, then the player picks a new destination as it arrives.
    const { result, rerender } = renderHook(({ destination }: { destination: { x: number, y: number } | null }) => ({
      movement: useGetMovement('m5'),
      estimate: useMovementEstimate(destination ? { ...order, destination } : null),
    }), { wrapper, initialProps: { destination: null as { x: number, y: number } | null } })
    await waitFor(() => expect(result.current.movement.data).toEqual({ action: 'explore' }))
    rerender({ destination: { x: 4, y: 4 } })

    await waitFor(() => expect(result.current.movement.data).toBeNull())
    expect(result.current.estimate.isError).toBe(false)
    expect(radioError).not.toHaveBeenCalled()
    expect(getMovement).toHaveBeenCalledTimes(1)
  })

  it('does not read the movement again on a remount once it has ended', async () => {
    const getMovement = vi.spyOn(client.troop, 'getMovement').mockResolvedValue(nok(TroopError.MOVEMENT_NOT_FOUND) as never)

    const first = renderHook(() => useGetMovement('m4'), { wrapper })
    await waitFor(() => expect(first.result.current.data).toBeNull())
    first.unmount()

    const second = renderHook(() => useGetMovement('m4'), { wrapper })
    expect(second.result.current.data).toBeNull()
    await act(async () => { await Promise.resolve() })
    expect(getMovement).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(troopKeys.movement('m4'))).toBeNull()
  })
})

import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useQueueReorderMutation } from '#hook/queue-reorder'
import { applyOrder } from '#ui/queue-reorder'

const radioError = vi.fn()

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'token' }) }))
vi.mock('#ui/radio/store', () => ({ radioError: (text: string) => radioError(text) }))

interface Data {
  queue: { id: string }[]
}

const KEY = [ 'queue-test' ]

describe('useQueueReorderMutation', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    queryClient.setQueryData<Data>(KEY, { queue: [ { id: 'a' }, { id: 'b' } ] })
    radioError.mockClear()
  })

  afterEach(() => {
    queryClient.clear()
  })

  const renderReorder = (send: (token: string, ids: string[]) => Promise<{ status: 'ok' } | { status: 'nok', error_code: string }>) =>
    renderHook(() => useQueueReorderMutation<Data>({
      queryKey: KEY,
      scope: 'test',
      send,
      apply: (data, ids) => ({ queue: applyOrder(data.queue, ids) }),
    }), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    })

  it('shows the new order at once', async () => {
    let resolve: (value: { status: 'ok' }) => void = () => undefined
    const send = vi.fn(() => new Promise<{ status: 'ok' }>(done => {
      resolve = done
    }))
    const { result } = renderReorder(send)

    act(() => result.current.mutate([ 'b', 'a' ]))
    await waitFor(() => expect(queryClient.getQueryData<Data>(KEY)?.queue.map(row => row.id)).toEqual([ 'b', 'a' ]))
    expect(send).toHaveBeenCalledWith('token', [ 'b', 'a' ])

    await act(async () => resolve({ status: 'ok' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(radioError).not.toHaveBeenCalled()
  })

  it('goes back to the previous order and reports the refusal', async () => {
    const { result } = renderReorder(async () => ({ status: 'nok', error_code: 'building:queue-order-invalid' }))

    act(() => result.current.mutate([ 'b', 'a' ]))
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(queryClient.getQueryData<Data>(KEY)?.queue.map(row => row.id)).toEqual([ 'a', 'b' ])
    expect(radioError).toHaveBeenCalledWith('Les niveaux d’un même bâtiment gardent leur ordre dans la file')
  })
})

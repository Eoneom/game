import React from 'react'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { FactionCode, Terrain } from '@eoneom/api-client'

import { useDestinationInfo } from '#movement/api/destination'

const api = vi.hoisted(() => ({ getCells: vi.fn() }))

vi.mock('#helpers/api', () => ({ client: { world: { getCells: api.getCells } } }))
vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'token' }) }))
vi.mock('#alliance/hooks', () => ({ useMyAlliance: () => ({ data: undefined, isPending: false }) }))

const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
)

describe('destination read of the send wizard', () => {
  it('reads the cell in full detail, so an explored empty cell offers « Établir un avant-poste »', async () => {
    api.getCells.mockResolvedValue({
      status: 'ok',
      data: {
        viewer: { player_id: 'me', faction_code: FactionCode.THE_CONFEDERATION },
        cells: [ { coordinates: { x: 4, y: 7 }, terrain: Terrain.PLAIN, altitude: 100, features: 0, explored: true } ],
        settlements: { cities: [], outposts: [] },
        sites: [],
      },
    })

    const { result } = renderHook(() => useDestinationInfo({ x: 4, y: 7 }), { wrapper })

    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(api.getCells).toHaveBeenCalledWith('token', expect.objectContaining({ detail: 'full' }))
    expect(result.current.data?.kind).toBe('empty')
  })
})

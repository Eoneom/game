import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TechnologyCode } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { cityKeys } from '#city/hooks'
import { technologyKeys } from '#technology/hooks'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { useClearingOptions, useLaunchClearing, useMeteorologyLevel, worldEventKeys } from './hooks'

const radio = vi.hoisted(() => ({ error: vi.fn() }))

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: radio.error,
}))

describe('seeding hooks (slice 076)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    radio.error.mockClear()
  })

  it('reads the options of an event from a city, and waits for both', async () => {
    const options = { radius: 1, max_duration_ms: 8 * 3_600_000, remaining: 3, targets: [] }
    const get = vi.spyOn(client.worldEvent, 'clearingOptions').mockResolvedValue(ok(options) as never)
    const { wrapper } = createQueryWrapper()

    const idle = renderHook(() => useClearingOptions('storm', null), { wrapper })
    expect(idle.result.current.fetchStatus).toBe('idle')
    const { result } = renderHook(() => useClearingOptions('storm', 'c1'), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual(options))
    expect(get).toHaveBeenCalledWith('tok', { world_event_id: 'storm', city_id: 'c1' })
  })

  it('launches, refreshes the events and the launching city; says why on the radio when refused', async () => {
    const launch = vi.spyOn(client.worldEvent, 'launchClearing').mockResolvedValue(ok({ clearing: {}, cost: {} }) as never)
    const { queryClient, wrapper } = createQueryWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useLaunchClearing('storm'), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({ city_id: 'c1', target: { kind: 'city', id: 'c2' } })
    })
    expect(launch).toHaveBeenCalledWith('tok', { world_event_id: 'storm', city_id: 'c1', target: { kind: 'city', id: 'c2' } })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: worldEventKeys.all })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: cityKeys.detail('c1') })

    launch.mockResolvedValue(nok('world-event:clearing-limit') as never)
    await act(async () => {
      await result.current.mutateAsync({ city_id: 'c1', target: { kind: 'city', id: 'c2' } }).catch(() => undefined)
    })
    expect(radio.error).toHaveBeenCalledWith('Limite atteinte : 3 ensemencements par événement.')
  })

  it('reads the Météorologie level, 0 until known', () => {
    const { queryClient, wrapper } = createQueryWrapper()
    const before = renderHook(() => useMeteorologyLevel(), { wrapper })
    expect(before.result.current).toBe(0)
    queryClient.setQueryData(technologyKeys.list(), { technologies: [ { code: TechnologyCode.METEOROLOGY, level: 2 } ], research_queue: [] })
    const after = renderHook(() => useMeteorologyLevel(), { wrapper })
    expect(after.result.current).toBe(2)
  })
})

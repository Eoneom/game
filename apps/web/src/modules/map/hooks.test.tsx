import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WORLD_SIZE } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import {
  cellKey,
  useCellIntel,
  useMinimapMarkers,
  useWorldExploration,
  useWorldFog,
  useWorldMarkers,
  useWorldSightings,
  useWorldTargets,
  useWorldTerrain,
} from './hooks'
import type { ViewportBounds } from './viewport'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))

const exploration = {
  cells: [
    [ 3, 4, 1.2, 0.8, 1, null, null ],
    [ 5, 6, 1, 1, 1.1, 0.9, [ 0.1, 0, 0.2, 0 ] ],
  ],
  vision_sources: [ { x: 3, y: 4, radius: 2 } ],
  mapped_count: 12,
  land_count: 400,
  fog_notice: true,
}

describe('map hooks', () => {
  afterEach(() => vi.restoreAllMocks())

  it('keys cells by `x:y`', () => {
    expect(cellKey({ x: 12, y: -3 })).toBe('12:-3')
  })

  it('reads the explored cells with their coefficients, water defaulting to 1 and terraforming bonuses', async () => {
    const getExploration = vi.spyOn(client.world, 'getExploration').mockResolvedValue(ok(exploration) as never)
    const { wrapper } = createQueryWrapper()

    const cells = renderHook(() => useWorldExploration(), { wrapper })
    const fog = renderHook(() => useWorldFog(), { wrapper })

    await waitFor(() => expect(cells.result.current.data?.size).toBe(2))
    expect(cells.result.current.data?.get('3:4')).toEqual({ plastic: 1.2, mushroom: 0.8, solar: 1, water: 1 })
    expect(cells.result.current.data?.get('5:6')).toEqual({
      plastic: 1,
      mushroom: 1,
      solar: 1.1,
      water: 0.9,
      improvement: { plastic: 0.1, mushroom: 0, solar: 0.2, water: 0 },
    })
    await waitFor(() => expect(fog.result.current.data).toEqual({
      vision_sources: exploration.vision_sources,
      mapped_count: 12,
      land_count: 400,
      fog_notice: true,
    }))
    expect(getExploration).toHaveBeenCalledTimes(1)
  })

  it('refuses an outdated terrain download', async () => {
    vi.spyOn(client.world, 'getTerrain').mockResolvedValue(ok({ size: 10, terrain: [ 1, 2 ] }) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useWorldTerrain(), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
  })

  it('reads sightings, targets and the intel of a cell', async () => {
    vi.spyOn(client.world, 'getSightings').mockResolvedValue(ok({ sightings: [] }) as never)
    const getTargets = vi.spyOn(client.world, 'getTargets').mockResolvedValue(ok({ targets: [] }) as never)
    const getIntel = vi.spyOn(client.world, 'getIntel').mockResolvedValue(ok({ intel: { troops: 3 } }) as never)
    const { wrapper } = createQueryWrapper()

    const sightings = renderHook(() => useWorldSightings(), { wrapper })
    const targetsOff = renderHook(() => useWorldTargets(false), { wrapper })
    const intel = renderHook(() => useCellIntel({ x: 8, y: 9 }), { wrapper })
    const noIntel = renderHook(() => useCellIntel(null), { wrapper })

    await waitFor(() => expect(sightings.result.current.data).toEqual({ sightings: [] }))
    await waitFor(() => expect(intel.result.current.data).toEqual({ troops: 3 }))
    expect(getIntel).toHaveBeenCalledWith('tok', { x: 8, y: 9 })
    expect(getIntel).toHaveBeenCalledTimes(1)
    expect(noIntel.result.current.fetchStatus).toBe('idle')
    expect(targetsOff.result.current.fetchStatus).toBe('idle')
    expect(getTargets).not.toHaveBeenCalled()

    const targetsOn = renderHook(() => useWorldTargets(true), { wrapper })
    await waitFor(() => expect(targetsOn.result.current.data).toEqual({ targets: [] }))
  })

  it('surfaces a refused read as an error', async () => {
    vi.spyOn(client.world, 'getSightings').mockResolvedValue(nok('world:forbidden') as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useWorldSightings(), { wrapper })

    await waitFor(() => expect(result.current.error?.message).toBe('world:forbidden'))
  })

  it('reads the whole world for the minimap', async () => {
    const getMarkers = vi.spyOn(client.world, 'getMarkers').mockResolvedValue(ok({ cities: [] }) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useMinimapMarkers(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual({ cities: [] }))
    expect(getMarkers).toHaveBeenCalledWith('tok', { min_x: 1, max_x: WORLD_SIZE, min_y: 1, max_y: WORLD_SIZE })
  })

  describe('markers around the view', () => {
    it('waits for a range, then reads it padded by half its size', async () => {
      const getMarkers = vi.spyOn(client.world, 'getMarkers').mockResolvedValue(ok({ cities: [] }) as never)
      const { wrapper } = createQueryWrapper()

      const { result, rerender } = renderHook(({ range }) => useWorldMarkers(range), {
        wrapper,
        initialProps: { range: null as ViewportBounds | null },
      })
      expect(getMarkers).not.toHaveBeenCalled()

      rerender({ range: { min_x: 101, max_x: 120, min_y: 201, max_y: 210 } })
      await waitFor(() => expect(result.current.data).toEqual({ cities: [] }))
      expect(getMarkers).toHaveBeenCalledWith('tok', { min_x: 91, max_x: 130, min_y: 196, max_y: 215 })
    })

    it('keeps the fetched bounds while the view stays inside, then refetches after the debounce', async () => {
      const getMarkers = vi.spyOn(client.world, 'getMarkers').mockResolvedValue(ok({ cities: [] }) as never)
      const { wrapper } = createQueryWrapper()

      const { rerender } = renderHook(({ range }) => useWorldMarkers(range), {
        wrapper,
        initialProps: { range: { min_x: 101, max_x: 120, min_y: 201, max_y: 210 } as ViewportBounds | null },
      })
      await waitFor(() => expect(getMarkers).toHaveBeenCalledTimes(1))

      rerender({ range: { min_x: 105, max_x: 125, min_y: 200, max_y: 212 } })
      await new Promise(resolve => setTimeout(resolve, 200))
      expect(getMarkers).toHaveBeenCalledTimes(1)

      rerender({ range: { min_x: 301, max_x: 320, min_y: 201, max_y: 210 } })
      await waitFor(() => expect(getMarkers).toHaveBeenCalledTimes(2))
      expect(getMarkers).toHaveBeenLastCalledWith('tok', { min_x: 291, max_x: 330, min_y: 196, max_y: 215 })
    })
  })
})

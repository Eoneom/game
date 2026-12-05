import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CityError, CombatStrategy, RankingCategory, RankingKind } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError } from '#ui/radio/store'
import { LocationProvider, useLocation, useOptionalLocation } from '#location/context'
import { useLocationActivity } from '#location/activity-hooks'
import { readStoredLocation } from '#location/storage'
import { useGetCity, useListCities, useSetCityCombatStrategy, useSettleCity } from '#city/hooks'
import { usePlayerProfile } from '#player/hooks'
import { useRankingList, useRankingMe } from '#ranking/hooks'
import { activeEvents, caravanAt, useHordeDetail, useWorldEvents } from '#world-event/hooks'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { settle } from '../../test-utils/radio-mock'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
}))

/** Query wrapper with a real location provider. */
const createLocationWrapper = () => {
  const { wrapper: QueryWrapper, queryClient } = createQueryWrapper()
  const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <QueryWrapper><LocationProvider>{children}</LocationProvider></QueryWrapper>
  )
  return { wrapper, queryClient }
}

describe('location, city, player, ranking and world event reads', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    window.localStorage.clear()
  })
  afterEach(() => vi.restoreAllMocks())

  describe('location', () => {
    it('switches between a city and an outpost, remembers the choice and clears it', () => {
      const { wrapper } = createLocationWrapper()
      const { result } = renderHook(() => useLocation(), { wrapper })

      act(() => result.current.setCity('c1'))
      expect(result.current).toMatchObject({ cityId: 'c1', outpostId: null })
      expect(readStoredLocation()).toEqual({ kind: 'city', id: 'c1' })

      act(() => result.current.setOutpost('p1'))
      expect(result.current).toMatchObject({ cityId: null, outpostId: 'p1' })
      expect(readStoredLocation()).toEqual({ kind: 'outpost', id: 'p1' })

      act(() => result.current.clearLocation())
      expect(result.current).toMatchObject({ cityId: null, outpostId: null })
    })

    it('requires a provider, except for the optional read', () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      expect(() => renderHook(() => useLocation())).toThrow('useLocation must be used inside LocationProvider')
      expect(renderHook(() => useOptionalLocation()).result.current).toBeNull()
    })

    it('reads the activity of the current city, then of the current outpost', async () => {
      const cityActivity = vi.spyOn(client.location, 'cityActivity').mockResolvedValue(ok({ kind: 'city' }) as never)
      const outpostActivity = vi.spyOn(client.location, 'outpostActivity').mockResolvedValue(ok({ kind: 'outpost' }) as never)
      const { wrapper } = createLocationWrapper()

      const { result } = renderHook(() => ({ location: useLocation(), activity: useLocationActivity() }), { wrapper })
      expect(result.current.activity.fetchStatus).toBe('idle')

      act(() => result.current.location.setCity('c1'))
      await waitFor(() => expect(result.current.activity.data).toEqual({ kind: 'city' }))
      act(() => result.current.location.setOutpost('p1'))
      await waitFor(() => expect(result.current.activity.data).toEqual({ kind: 'outpost' }))

      expect(cityActivity).toHaveBeenCalledWith('tok', 'c1')
      expect(outpostActivity).toHaveBeenCalledWith('tok', 'p1')
    })

    it('fails the activity read on refusal', async () => {
      vi.spyOn(client.location, 'outpostActivity').mockResolvedValue(nok('outpost:not-found') as never)
      const { wrapper } = createLocationWrapper()

      const { result } = renderHook(() => ({ location: useLocation(), activity: useLocationActivity() }), { wrapper })
      act(() => result.current.location.setOutpost('p1'))

      await waitFor(() => expect(result.current.activity.error?.message).toBe('outpost:not-found'))
    })
  })

  describe('cities', () => {
    it('lists the cities with their limit and reads one city', async () => {
      vi.spyOn(client.city, 'list').mockResolvedValue(ok({ cities: [ { id: 'c1' } ], count_limit: 2 }) as never)
      vi.spyOn(client.city, 'get').mockResolvedValue(ok({ id: 'c1' }) as never)
      const { wrapper } = createQueryWrapper()

      const list = renderHook(() => useListCities(), { wrapper })
      const one = renderHook(() => useGetCity('c1'), { wrapper })

      await waitFor(() => expect(list.result.current.data).toEqual({ cities: [ { id: 'c1' } ], count_limit: 2 }))
      await waitFor(() => expect(one.result.current.data).toEqual({ id: 'c1' }))
    })

    it('fails the city list when the player has no city', async () => {
      vi.spyOn(client.city, 'list').mockResolvedValue(ok({ cities: [], count_limit: 2 }) as never)
      vi.spyOn(client.city, 'get').mockResolvedValue(ok() as never)
      const { wrapper } = createQueryWrapper()

      const list = renderHook(() => useListCities(), { wrapper })
      const one = renderHook(() => useGetCity('c1'), { wrapper })

      await waitFor(() => expect(list.result.current.isError).toBe(true))
      await waitFor(() => expect(one.result.current.error?.message).toBe('Ville non trouvée'))
    })

    it('settles a city on the current outpost', async () => {
      const settleCity = vi.spyOn(client.city, 'settle').mockResolvedValue(ok({ city_id: 'c9' }) as never)
      const { wrapper } = createLocationWrapper()

      const { result } = renderHook(() => ({ location: useLocation(), settle: useSettleCity() }), { wrapper })
      act(() => result.current.location.setOutpost('p1'))
      let cityId: unknown
      await act(async () => {
        cityId = await result.current.settle.mutateAsync('Nouvelle Aube')
      })

      expect(settleCity).toHaveBeenCalledWith('tok', { city_name: 'Nouvelle Aube', outpost_id: 'p1' })
      expect(cityId).toBe('c9')
    })

    it('refuses to settle without an outpost and translates a refusal', async () => {
      const settleCity = vi.spyOn(client.city, 'settle').mockResolvedValue(nok(CityError.NO_SETTLER_AVAILABLE) as never)
      const { wrapper } = createLocationWrapper()

      const { result } = renderHook(() => ({ location: useLocation(), settle: useSettleCity() }), { wrapper })
      await settle(() => result.current.settle.mutateAsync('Nouvelle Aube'))
      expect(settleCity).not.toHaveBeenCalled()

      act(() => result.current.location.setOutpost('p1'))
      await settle(() => result.current.settle.mutateAsync('Nouvelle Aube'))
      expect(radioError).toHaveBeenLastCalledWith('Aucune unité de colonisation disponible')
    })

    it('sets the city combat strategy', async () => {
      const setStrategy = vi.spyOn(client.city, 'setCombatStrategy')
        .mockResolvedValueOnce(ok() as never)
        .mockResolvedValueOnce(nok(CityError.NOT_OWNER) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => useSetCityCombatStrategy('c1'), { wrapper })
      await act(() => result.current.mutateAsync(CombatStrategy.OPENING_STRIKE))
      await settle(() => result.current.mutateAsync(CombatStrategy.OPENING_STRIKE))

      expect(setStrategy).toHaveBeenCalledWith('tok', { city_id: 'c1', combat_strategy: CombatStrategy.OPENING_STRIKE })
      expect(radioError).toHaveBeenCalledWith('Vous n\'êtes pas propriétaire de cette ville')
    })
  })

  describe('profiles and rankings', () => {
    it('reads a player profile', async () => {
      const getProfile = vi.spyOn(client.player, 'getProfile').mockResolvedValue(ok({ name: 'Commandant' }) as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => usePlayerProfile('p1'), { wrapper })

      await waitFor(() => expect(result.current.data).toEqual({ name: 'Commandant' }))
      expect(getProfile).toHaveBeenCalledWith('tok', { player_id: 'p1' })
    })

    it('fails a profile read on refusal', async () => {
      vi.spyOn(client.player, 'getProfile').mockResolvedValue(nok('player:not-found') as never)
      const { wrapper } = createQueryWrapper()

      const { result } = renderHook(() => usePlayerProfile('p1'), { wrapper })

      await waitFor(() => expect(result.current.error?.message).toBe('player:not-found'))
    })

    it('reads a ranking page and the own positions', async () => {
      const list = vi.spyOn(client.ranking, 'list').mockResolvedValue(ok({ entries: [] }) as never)
      vi.spyOn(client.ranking, 'me').mockResolvedValue(ok({ player: null }) as never)
      const { wrapper } = createQueryWrapper()

      const page = renderHook(() => useRankingList(RankingCategory.MILITARY, RankingKind.ALLIANCE, 3), { wrapper })
      const me = renderHook(() => useRankingMe(), { wrapper })

      await waitFor(() => expect(page.result.current.data).toEqual({ entries: [] }))
      await waitFor(() => expect(me.result.current.data).toEqual({ player: null }))
      expect(list).toHaveBeenCalledWith('tok', { category: RankingCategory.MILITARY, kind: RankingKind.ALLIANCE, page: 3 })
    })

    it('fails ranking reads without data', async () => {
      vi.spyOn(client.ranking, 'list').mockResolvedValue(ok() as never)
      vi.spyOn(client.ranking, 'me').mockResolvedValue(nok('ranking:none') as never)
      const { wrapper } = createQueryWrapper()

      const page = renderHook(() => useRankingList(RankingCategory.GLOBAL, RankingKind.PLAYER, 1), { wrapper })
      const me = renderHook(() => useRankingMe(), { wrapper })

      await waitFor(() => expect(page.result.current.error?.message).toBe('no data'))
      await waitFor(() => expect(me.result.current.error?.message).toBe('ranking:none'))
    })
  })

  describe('world events', () => {
    it('reads the events and the horde detail of one event', async () => {
      vi.spyOn(client.worldEvent, 'list').mockResolvedValue(ok({ events: [] }) as never)
      const horde = vi.spyOn(client.worldEvent, 'horde').mockResolvedValue(ok({ cities: [] }) as never)
      const { wrapper } = createQueryWrapper()

      const events = renderHook(() => useWorldEvents(), { wrapper })
      const none = renderHook(() => useHordeDetail(null), { wrapper })
      const detail = renderHook(() => useHordeDetail('w1'), { wrapper })

      await waitFor(() => expect(events.result.current.data).toEqual({ events: [] }))
      await waitFor(() => expect(detail.result.current.data).toEqual({ cities: [] }))
      expect(none.result.current.fetchStatus).toBe('idle')
      expect(horde).toHaveBeenCalledWith('tok', { world_event_id: 'w1' })
    })

    it('finds the active caravan standing on a cell', () => {
      const events = [
        { id: 'a', code: 'merchant_caravan', status: 'announced', point: { x: 1, y: 1 } },
        { id: 'b', code: 'merchant_caravan', status: 'active', point: { x: 1, y: 1 } },
        { id: 'c', code: 'horde', status: 'active', point: { x: 2, y: 2 } },
      ] as never

      expect(activeEvents(events).map(event => event.id)).toEqual([ 'b', 'c' ])
      expect(activeEvents(undefined)).toEqual([])
      expect(caravanAt(events, { x: 1, y: 1 })?.id).toBe('b')
      expect(caravanAt(events, { x: 2, y: 2 })).toBeUndefined()
      expect(caravanAt(events, null)).toBeUndefined()
    })
  })
})

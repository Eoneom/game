import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ObjectiveError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { settle } from '../../test-utils/radio-mock'
import {
  useClaimAllObjectives,
  useClaimObjective,
  useObjectiveOverview,
  useOwnAchievements,
  useRerollTask,
  useSetTitle,
  useSkipObjective,
} from './hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

describe('objective hooks', () => {
  beforeEach(() => vi.mocked(radioError).mockClear())
  afterEach(() => vi.restoreAllMocks())

  it('reads the overview and the own achievements', async () => {
    vi.spyOn(client.objective, 'overview').mockResolvedValue(ok({ tasks: [] }) as never)
    vi.spyOn(client.objective, 'ownAchievements').mockResolvedValue(ok({ achievements: [] }) as never)
    const { wrapper } = createQueryWrapper()

    const overview = renderHook(() => useObjectiveOverview(), { wrapper })
    const achievements = renderHook(() => useOwnAchievements(), { wrapper })

    await waitFor(() => expect(overview.result.current.data).toEqual({ tasks: [] }))
    await waitFor(() => expect(achievements.result.current.data).toEqual({ achievements: [] }))
  })

  it('claims one reward or all of them into a city and refreshes the cities and the dock', async () => {
    const claim = vi.spyOn(client.objective, 'claim').mockResolvedValue(ok({}) as never)
    const claimAll = vi.spyOn(client.objective, 'claimAll').mockResolvedValue(ok({}) as never)
    const { wrapper, queryClient } = createQueryWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const one = renderHook(() => useClaimObjective(), { wrapper })
    const all = renderHook(() => useClaimAllObjectives(), { wrapper })
    await act(() => one.result.current.mutateAsync({ objective_id: 'o1', city_id: 'c1' }))
    await act(() => all.result.current.mutateAsync({ city_id: 'c1' }))

    expect(claim).toHaveBeenCalledWith('tok', { objective_id: 'o1', city_id: 'c1' })
    expect(claimAll).toHaveBeenCalledWith('tok', { city_id: 'c1' })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'onboarding' ] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'city' ] })
  })

  it('skips, rerolls and sets a title', async () => {
    const skip = vi.spyOn(client.objective, 'skip').mockResolvedValue(ok({}) as never)
    const reroll = vi.spyOn(client.objective, 'reroll').mockResolvedValue(ok({}) as never)
    const setTitle = vi.spyOn(client.objective, 'setTitle').mockResolvedValue(ok({}) as never)
    const { wrapper, queryClient } = createQueryWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const hooks = renderHook(() => ({ skip: useSkipObjective(), reroll: useRerollTask(), title: useSetTitle() }), { wrapper })
    await act(() => hooks.result.current.skip.mutateAsync('o2'))
    await act(() => hooks.result.current.reroll.mutateAsync('o3'))
    await act(() => hooks.result.current.title.mutateAsync(null))

    expect(skip).toHaveBeenCalledWith('tok', { objective_id: 'o2' })
    expect(reroll).toHaveBeenCalledWith('tok', { objective_id: 'o3' })
    expect(setTitle).toHaveBeenCalledWith('tok', { achievement_code: null })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'player', 'profile' ] })
  })

  it('translates refusals', async () => {
    vi.spyOn(client.objective, 'claim').mockResolvedValue(nok(ObjectiveError.NOT_CLAIMABLE) as never)
    vi.spyOn(client.objective, 'setTitle').mockResolvedValue(nok(ObjectiveError.TITLE_LOCKED) as never)
    const { wrapper } = createQueryWrapper()

    const hooks = renderHook(() => ({ claim: useClaimObjective(), title: useSetTitle() }), { wrapper })
    await settle(() => hooks.result.current.claim.mutateAsync({ objective_id: 'o1', city_id: 'c1' }))
    await settle(() => hooks.result.current.title.mutateAsync(null))

    expect(radioError).toHaveBeenCalledWith('Cette récompense ne peut pas être récupérée')
    expect(radioError).toHaveBeenCalledWith('Ce titre n\'est pas encore débloqué')
  })
})

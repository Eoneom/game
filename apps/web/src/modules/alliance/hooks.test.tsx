import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AllianceError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import {
  allianceKeys,
  useAllianceAction,
  useAllianceApplications,
  useAllianceDetails,
  useAllianceInvitations,
  useAllianceSearch,
  useCityReinforcements,
  useMyAlliance,
  useReinforcementsAbroad,
} from './hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

describe('alliance hooks', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  it('reads the player alliance and a public alliance', async () => {
    vi.spyOn(client.alliance, 'mine').mockResolvedValue(ok({ alliance: null, cooldown_until: null }) as never)
    const get = vi.spyOn(client.alliance, 'get').mockResolvedValue(ok({ id: 'a1', name: 'Les Rouilles' }) as never)
    const { wrapper } = createQueryWrapper()

    const mine = renderHook(() => useMyAlliance(), { wrapper })
    const details = renderHook(() => useAllianceDetails('a1'), { wrapper })

    await waitFor(() => expect(mine.result.current.data).toEqual({ alliance: null, cooldown_until: null }))
    await waitFor(() => expect(details.result.current.data).toEqual({ id: 'a1', name: 'Les Rouilles' }))
    expect(get).toHaveBeenCalledWith('tok', { alliance_id: 'a1' })
  })

  it('fails the alliance reads on refusal or empty answer', async () => {
    vi.spyOn(client.alliance, 'mine').mockResolvedValue(ok() as never)
    vi.spyOn(client.alliance, 'get').mockResolvedValue(nok(AllianceError.NOT_FOUND) as never)
    const { wrapper } = createQueryWrapper()

    const mine = renderHook(() => useMyAlliance(), { wrapper })
    const details = renderHook(() => useAllianceDetails('gone'), { wrapper })

    await waitFor(() => expect(mine.result.current.error?.message).toBe('no data'))
    await waitFor(() => expect(details.result.current.error?.message).toBe(AllianceError.NOT_FOUND))
  })

  it('searches with the trimmed text only once enabled', async () => {
    const search = vi.spyOn(client.alliance, 'search').mockResolvedValue(ok({ alliances: [ { id: 'a1' } ] }) as never)
    const { wrapper } = createQueryWrapper()

    const { result, rerender } = renderHook(({ enabled }) => useAllianceSearch('  rouil ', enabled), {
      wrapper,
      initialProps: { enabled: false },
    })
    expect(search).not.toHaveBeenCalled()

    rerender({ enabled: true })
    await waitFor(() => expect(result.current.data).toEqual([ { id: 'a1' } ]))
    expect(search).toHaveBeenCalledWith('tok', { q: 'rouil' })
  })

  it('falls back to empty lists when the answer carries no data', async () => {
    vi.spyOn(client.alliance, 'search').mockResolvedValue(ok() as never)
    vi.spyOn(client.alliance, 'listInvitations').mockResolvedValue(ok() as never)
    vi.spyOn(client.alliance, 'listApplications').mockResolvedValue(ok() as never)
    vi.spyOn(client.troop, 'listReinforcement').mockResolvedValue(ok() as never)
    vi.spyOn(client.troop, 'listReinforcementAbroad').mockResolvedValue(ok() as never)
    const { wrapper } = createQueryWrapper()

    const search = renderHook(() => useAllianceSearch('x', true), { wrapper })
    const invitations = renderHook(() => useAllianceInvitations(), { wrapper })
    const applications = renderHook(() => useAllianceApplications(), { wrapper })
    const reinforcements = renderHook(() => useCityReinforcements('c1'), { wrapper })
    const abroad = renderHook(() => useReinforcementsAbroad(), { wrapper })

    await waitFor(() => expect(search.result.current.data).toEqual([]))
    await waitFor(() => expect(invitations.result.current.data).toEqual([]))
    await waitFor(() => expect(applications.result.current.data).toEqual({ received: [], sent: [] }))
    await waitFor(() => expect(reinforcements.result.current.data).toEqual([]))
    await waitFor(() => expect(abroad.result.current.data).toEqual([]))
  })

  it('returns the listed invitations, applications and reinforcements', async () => {
    vi.spyOn(client.alliance, 'listInvitations').mockResolvedValue(ok({ invitations: [ { id: 'i1' } ] }) as never)
    vi.spyOn(client.alliance, 'listApplications').mockResolvedValue(ok({ received: [ { id: 'r1' } ], sent: [] }) as never)
    const listReinforcement = vi.spyOn(client.troop, 'listReinforcement').mockResolvedValue(ok({ reinforcements: [ { id: 'x' } ] }) as never)
    vi.spyOn(client.troop, 'listReinforcementAbroad').mockResolvedValue(ok({ reinforcements: [ { id: 'y' } ] }) as never)
    const { wrapper } = createQueryWrapper()

    const invitations = renderHook(() => useAllianceInvitations(), { wrapper })
    const applications = renderHook(() => useAllianceApplications(), { wrapper })
    const reinforcements = renderHook(() => useCityReinforcements('c1'), { wrapper })
    const abroad = renderHook(() => useReinforcementsAbroad(), { wrapper })

    await waitFor(() => expect(invitations.result.current.data).toEqual([ { id: 'i1' } ]))
    await waitFor(() => expect(applications.result.current.data).toEqual({ received: [ { id: 'r1' } ], sent: [] }))
    await waitFor(() => expect(reinforcements.result.current.data).toEqual([ { id: 'x' } ]))
    await waitFor(() => expect(abroad.result.current.data).toEqual([ { id: 'y' } ]))
    expect(listReinforcement).toHaveBeenCalledWith('tok', { city_id: 'c1' })
  })

  it('runs an alliance action, shows its success message and refreshes the alliance and chat', async () => {
    const action = vi.fn().mockResolvedValue(ok())
    const onSuccess = vi.fn()
    const { wrapper, queryClient } = createQueryWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useAllianceAction(action, { success: 'Invitation envoyée', onSuccess }), { wrapper })
    await act(() => result.current.mutateAsync({ player_id: 'p2' }))

    expect(action).toHaveBeenCalledWith('tok', { player_id: 'p2' })
    expect(radioInfo).toHaveBeenCalledWith('Invitation envoyée')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: allianceKeys.all })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'chat' ] })
    expect(onSuccess).toHaveBeenCalled()
  })

  it('stays silent on success without a message and translates a refusal', async () => {
    const action = vi.fn()
      .mockResolvedValueOnce(ok())
      .mockResolvedValueOnce(nok(AllianceError.COOLDOWN))
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useAllianceAction(action), { wrapper })
    await act(() => result.current.mutateAsync(undefined))
    expect(radioInfo).not.toHaveBeenCalled()

    await act(async () => {
      await result.current.mutateAsync(undefined).catch(() => undefined)
    })
    expect(radioError).toHaveBeenCalledWith('Vous devez attendre 24 h après avoir quitté une alliance')
  })
})

import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactionCode, TroopCode } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ token: 'tok' as string | null }))

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: mocks.token }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
}))

import { client } from '#helpers/api'
import { radioError } from '#ui/radio/store'
import { defaultCombatSimulatorStack, useCombatSimulator } from './hooks'
import { createQueryWrapper, nok, ok } from '../../../test-utils/query'
import { settle } from '../../../test-utils/radio-mock'

const body = {} as never

describe('combat simulator hook', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.mocked(radioError).mockClear()
    mocks.token = 'tok'
  })

  it('starts a faction with ten of its first combat troop', () => {
    expect(defaultCombatSimulatorStack(FactionCode.THE_BASTION_ORDER)).toEqual({ troop_code: TroopCode.GRENADIER, count: 10 })
  })

  it('returns the simulated battle of an admin', async () => {
    const simulate = vi.spyOn(client.admin, 'simulateCombat').mockResolvedValue(ok({ rounds: [] }) as never)
    const { result } = renderHook(() => useCombatSimulator(true), { wrapper: createQueryWrapper().wrapper })

    let data: unknown
    await act(async () => {
      data = await result.current.mutateAsync(body)
    })

    expect(simulate).toHaveBeenCalledWith('tok', body)
    expect(data).toEqual({ rounds: [] })
  })

  it.each([
    [ 'a player who is not admin', false, 'tok' ],
    [ 'a missing session', true, null ],
  ])('refuses %s before calling the server', async (_, isAdmin, token) => {
    mocks.token = token
    const simulate = vi.spyOn(client.admin, 'simulateCombat')
    const { result } = renderHook(() => useCombatSimulator(isAdmin), { wrapper: createQueryWrapper().wrapper })

    await settle(() => result.current.mutateAsync(body))

    expect(simulate).not.toHaveBeenCalled()
    expect(radioError).toHaveBeenCalledTimes(1)
  })

  it('shows a refused simulation on the radio', async () => {
    vi.spyOn(client.admin, 'simulateCombat').mockResolvedValue(nok('admin:forbidden') as never)
    const { result } = renderHook(() => useCombatSimulator(true), { wrapper: createQueryWrapper().wrapper })

    await settle(() => result.current.mutateAsync(body))

    expect(radioError).toHaveBeenCalledTimes(1)
  })
})

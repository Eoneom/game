import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CombatStrategy, OccupationError, TroopCode } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { settle, textsOf } from '../../test-utils/radio-mock'
import {
  useHaulTribute,
  useLaunchRevolt,
  useOccupations,
  useSetOccupationPolicy,
  useSetOccupationStrategy,
  useWithdrawOccupation,
} from './hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

describe('occupation hooks', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  it('lists the occupations', async () => {
    vi.spyOn(client.occupation, 'list').mockResolvedValue(ok({ occupations: [ { id: 'o1' } ] }) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useOccupations(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual([ { id: 'o1' } ]))
  })

  it('sends each occupation order with its payload and confirms it', async () => {
    const policy = vi.spyOn(client.occupation, 'setPolicy').mockResolvedValue(ok({}) as never)
    const strategy = vi.spyOn(client.occupation, 'setStrategy').mockResolvedValue(ok({}) as never)
    const haul = vi.spyOn(client.occupation, 'haul').mockResolvedValue(ok({}) as never)
    const withdraw = vi.spyOn(client.occupation, 'withdraw').mockResolvedValue(ok({}) as never)
    const revolt = vi.spyOn(client.occupation, 'revolt').mockResolvedValue(ok({}) as never)
    const { wrapper } = createQueryWrapper()
    const hooks = renderHook(() => ({
      policy: useSetOccupationPolicy(),
      strategy: useSetOccupationStrategy(),
      haul: useHaulTribute(),
      withdraw: useWithdrawOccupation(),
      revolt: useLaunchRevolt(),
    }), { wrapper })
    const h = () => hooks.result.current
    const haulInput = { occupation_id: 'o1', troops: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 3 } ], destination: { x: 4, y: 4 } }

    await act(() => h().policy.mutateAsync({ occupation_id: 'o1', policy: 'heavy' }))
    await act(() => h().strategy.mutateAsync({ occupation_id: 'o1', combat_strategy: CombatStrategy.HOLD_THE_LINE }))
    await act(() => h().haul.mutateAsync(haulInput))
    await act(() => h().withdraw.mutateAsync({ occupation_id: 'o1' }))
    await act(() => h().revolt.mutateAsync({ occupation_id: 'o2', combat_strategy: CombatStrategy.BALANCED }))

    expect(policy).toHaveBeenCalledWith('tok', { occupation_id: 'o1', policy: 'heavy' })
    expect(strategy).toHaveBeenCalledWith('tok', { occupation_id: 'o1', combat_strategy: CombatStrategy.HOLD_THE_LINE })
    expect(haul).toHaveBeenCalledWith('tok', haulInput)
    expect(withdraw).toHaveBeenCalledWith('tok', { occupation_id: 'o1' })
    expect(revolt).toHaveBeenCalledWith('tok', { occupation_id: 'o2', combat_strategy: CombatStrategy.BALANCED })
    expect(textsOf(vi.mocked(radioInfo))).toEqual([
      'Politique de tribut modifiée',
      'Stratégie de la garnison modifiée',
      'Convoi de tribut en route',
      'Occupation levée : la garnison rentre',
      'La population se soulève',
    ])
  })

  it('shows a refusal on the INFO channel', async () => {
    vi.spyOn(client.occupation, 'withdraw').mockResolvedValue(nok(OccupationError.NOT_FOUND) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useWithdrawOccupation(), { wrapper })
    await settle(() => result.current.mutateAsync({ occupation_id: 'o1' }))

    expect(radioError).toHaveBeenCalledWith('Occupation introuvable ou terminée', 'info')
  })
})

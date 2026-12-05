import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RelicError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { settle, textsOf } from '../../test-utils/radio-mock'
import {
  useActivateRelic,
  useCancelRelicRebuild,
  useCancelRelicStudy,
  useRebuildRelic,
  useRelics,
  useStudyRelic,
  useTransferRelic,
} from './hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

describe('relic hooks', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  it('reads the relic overview', async () => {
    vi.spyOn(client.relic, 'overview').mockResolvedValue(ok({ copies: [] }) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useRelics(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual({ copies: [] }))
  })

  it('sends the rebuild, study, transfer and cancel orders with their payload, silently', async () => {
    const rebuild = vi.spyOn(client.relic, 'rebuild').mockResolvedValue(ok() as never)
    const cancelRebuild = vi.spyOn(client.relic, 'cancelRebuild').mockResolvedValue(ok() as never)
    const study = vi.spyOn(client.relic, 'study').mockResolvedValue(ok() as never)
    const cancelStudy = vi.spyOn(client.relic, 'cancelStudy').mockResolvedValue(ok() as never)
    const transfer = vi.spyOn(client.relic, 'transfer').mockResolvedValue(ok() as never)
    const { wrapper, queryClient } = createQueryWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const hooks = renderHook(() => ({
      rebuild: useRebuildRelic(),
      cancelRebuild: useCancelRelicRebuild(),
      study: useStudyRelic(),
      cancelStudy: useCancelRelicStudy(),
      transfer: useTransferRelic(),
    }), { wrapper })
    const h = () => hooks.result.current

    await act(() => h().rebuild.mutateAsync({ city_id: 'c1', relic_code: 'mother_compass' }))
    await act(() => h().cancelRebuild.mutateAsync({ city_id: 'c1' }))
    await act(() => h().study.mutateAsync({ copy_id: 'k1', kind: 'awaken' }))
    await act(() => h().cancelStudy.mutateAsync({ copy_id: 'k1' }))
    await act(() => h().transfer.mutateAsync({ copy_id: 'k1', city_id: 'c2' }))

    expect(rebuild).toHaveBeenCalledWith('tok', { city_id: 'c1', relic_code: 'mother_compass' })
    expect(cancelRebuild).toHaveBeenCalledWith('tok', { city_id: 'c1' })
    expect(study).toHaveBeenCalledWith('tok', { copy_id: 'k1', kind: 'awaken' })
    expect(cancelStudy).toHaveBeenCalledWith('tok', { copy_id: 'k1' })
    expect(transfer).toHaveBeenCalledWith('tok', { copy_id: 'k1', city_id: 'c2' })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'relic' ] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'world', 'sites' ] })
    expect(radioInfo).not.toHaveBeenCalled()
  })

  it('announces an activated power, a revealed one, and nothing without an outcome', async () => {
    const activate = vi.spyOn(client.relic, 'activate')
      .mockResolvedValueOnce(ok({ outcome: { revealed: false } }) as never)
      .mockResolvedValueOnce(ok({ outcome: { revealed: true } }) as never)
      .mockResolvedValueOnce(ok({}) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useActivateRelic(), { wrapper })
    const input = { copy_id: 'k1', power_id: 'pw1', target: { x: 1, y: 2 } }
    await act(() => result.current.mutateAsync(input))
    await act(() => result.current.mutateAsync(input))
    await act(() => result.current.mutateAsync(input))

    expect(activate).toHaveBeenCalledWith('tok', input)
    expect(textsOf(vi.mocked(radioInfo))).toEqual([ 'Pouvoir activé.', 'Le pouvoir se révèle en agissant.' ])
  })

  it('translates a refused power', async () => {
    vi.spyOn(client.relic, 'activate').mockResolvedValue(nok(RelicError.ON_COOLDOWN) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useActivateRelic(), { wrapper })
    await settle(() => result.current.mutateAsync({ copy_id: 'k1', power_id: 'pw1' }))

    expect(radioError).toHaveBeenCalledWith('Ce pouvoir se recharge encore')
  })
})

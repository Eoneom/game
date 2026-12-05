import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TerraformError } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { settle, textsOf } from '../../test-utils/radio-mock'
import {
  useCancelCityTerraform,
  useCancelOutpostTerraform,
  useCityTerraform,
  useOrderOutpostTerraform,
  useOutpostTerraform,
  useResumeOutpostTerraform,
  useStartCityTerraform,
} from './hooks'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

describe('terraform hooks', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  it('reads the city and the outpost terraforming', async () => {
    const getCity = vi.spyOn(client.terraform, 'getCity').mockResolvedValue(ok({ tracks: [] }) as never)
    const getOutpost = vi.spyOn(client.terraform, 'getOutpost').mockResolvedValue(ok({ tiers: [] }) as never)
    const { wrapper } = createQueryWrapper()

    const city = renderHook(() => useCityTerraform('c1'), { wrapper })
    const outpost = renderHook(() => useOutpostTerraform('p1'), { wrapper })

    await waitFor(() => expect(city.result.current.data).toEqual({ tracks: [] }))
    await waitFor(() => expect(outpost.result.current.data).toEqual({ tiers: [] }))
    expect(getCity).toHaveBeenCalledWith('tok', { city_id: 'c1' })
    expect(getOutpost).toHaveBeenCalledWith('tok', { outpost_id: 'p1' })
  })

  it('sends each terraforming order and confirms it in French', async () => {
    const start = vi.spyOn(client.terraform, 'startCity').mockResolvedValue(ok({}) as never)
    const cancelCity = vi.spyOn(client.terraform, 'cancelCity').mockResolvedValue(ok({}) as never)
    const order = vi.spyOn(client.terraform, 'orderOutpost').mockResolvedValue(ok({}) as never)
    const cancelOutpost = vi.spyOn(client.terraform, 'cancelOutpost').mockResolvedValue(ok({}) as never)
    const resume = vi.spyOn(client.terraform, 'resumeOutpost').mockResolvedValue(ok({}) as never)
    const { wrapper } = createQueryWrapper()
    const hooks = renderHook(() => ({
      start: useStartCityTerraform(),
      cancelCity: useCancelCityTerraform(),
      order: useOrderOutpostTerraform(),
      cancelOutpost: useCancelOutpostTerraform(),
      resume: useResumeOutpostTerraform(),
    }), { wrapper })
    const h = () => hooks.result.current
    const startInput = { city_id: 'c1', track: 'plastic', tier: 'small' } as never
    const orderInput = { outpost_id: 'p1', track: 'water' } as never

    await act(() => h().start.mutateAsync(startInput))
    await act(() => h().cancelCity.mutateAsync('c1'))
    await act(() => h().order.mutateAsync(orderInput))
    await act(() => h().cancelOutpost.mutateAsync('p1'))
    await act(() => h().resume.mutateAsync('p1'))

    expect(start).toHaveBeenCalledWith('tok', startInput)
    expect(cancelCity).toHaveBeenCalledWith('tok', { city_id: 'c1' })
    expect(order).toHaveBeenCalledWith('tok', orderInput)
    expect(cancelOutpost).toHaveBeenCalledWith('tok', { outpost_id: 'p1' })
    expect(resume).toHaveBeenCalledWith('tok', { outpost_id: 'p1' })
    expect(textsOf(vi.mocked(radioInfo))).toEqual([
      'Chantier de terraformation lancé',
      'Chantier annulé : 80 % du coût remboursé',
      'Convoi d’aménagement parti',
      'Aménagement annulé',
      'Aménagement repris',
    ])
  })

  it('shows a refusal on the INFO channel', async () => {
    vi.spyOn(client.terraform, 'cancelOutpost').mockResolvedValue(nok(TerraformError.CONVOY_UNDER_WAY) as never)
    const { wrapper } = createQueryWrapper()

    const { result } = renderHook(() => useCancelOutpostTerraform(), { wrapper })
    await settle(() => result.current.mutateAsync('p1'))

    expect(radioInfo).not.toHaveBeenCalled()
    expect(radioError).toHaveBeenCalledWith('Le convoi est en route : les travaux pourront être annulés à son arrivée', 'info')
  })
})

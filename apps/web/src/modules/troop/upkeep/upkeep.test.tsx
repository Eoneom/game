import React from 'react'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TroopCode, TroopError, type UpkeepView } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../../test-utils/query'
import { upkeepKeys, useDisbandTroops, useUpkeep } from '#troop/upkeep/hooks'
import {
  fieldRationsEffectLine,
  formatUpkeepShare,
  rationingEffectLine,
  refectoryEffectLine,
  upkeepBadgeLabel,
} from '#troop/upkeep/format'
import { UpkeepCard } from '#troop/upkeep/card'
import { TroopDisband } from '#troop/upkeep/disband'

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: { children: React.ReactNode, to: string, className?: string }) => <a href={to} className={className}>{children}</a>,
}))
vi.mock('#location/context', () => ({ useOptionalLocation: () => null }))

const view = (overrides: Partial<UpkeepView> = {}): UpkeepView => ({
  status: 'fed',
  charge_from: 0,
  rate_per_hour: 41_000,
  raw_rate_per_hour: 60_000,
  en_ville_per_hour: 30_000,
  en_campagne_per_hour: 11_000,
  mushroom_production_per_hour: 93_000,
  share: 0.44,
  reserves_hours: null,
  shortage_since: null,
  desertion_from: null,
  desertion_rate_per_hour: null,
  reductions: { rationing_level: 3, field_rations_level: 0 },
  cities: [ { city_id: 'c1', name: 'Rouille-Mère', coordinates: { x: 4, y: 7 }, share_per_hour: 41_000, refectory_level: 5 } ],
  ...overrides,
})

describe('upkeep format (slice 077)', () => {
  it('words the reduction now and at the next level', () => {
    expect(refectoryEffectLine(10)).toBe('Entretien des troupes en ville ici : −44 % (niv. 10) → −47 % (niv. 11)')
    expect(rationingEffectLine(2)).toBe('Entretien de toutes les troupes : −9 % (niv. 2) → −13 % (niv. 3)')
    expect(fieldRationsEffectLine(0)).toBe('Entretien des troupes en campagne : aucune → −5 % (niv. 1)')
  })

  it('labels the HUD badge in deficit, shortage and desertion only', () => {
    expect(upkeepBadgeLabel({ status: 'fed', reserves_hours: null })).toBeNull()
    expect(upkeepBadgeLabel({ status: 'free', reserves_hours: null })).toBeNull()
    expect(upkeepBadgeLabel({ status: 'deficit', reserves_hours: 9.8 })).toBe('Réserves 9 h')
    expect(upkeepBadgeLabel({ status: 'deficit', reserves_hours: null })).toBe('Réserves')
    expect(upkeepBadgeLabel({ status: 'shortage', reserves_hours: null })).toBe('Pénurie')
    expect(upkeepBadgeLabel({ status: 'desertion', reserves_hours: null })).toBe('Désertions')
  })

  it('words the share, or the lack of production', () => {
    expect(formatUpkeepShare(0.44)).toBe('44 % de la production de champignons de vos villes')
    expect(formatUpkeepShare(null)).toBe('vos villes ne produisent pas de champignons')
  })
})

describe('upkeep hooks (slice 077)', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  it('reads the upkeep view', async () => {
    vi.spyOn(client.troop, 'upkeep').mockResolvedValue(ok(view()) as never)
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useUpkeep(), { wrapper })
    await waitFor(() => expect(result.current.data?.rate_per_hour).toBe(41_000))
  })

  it('throws the error code of a failed read', async () => {
    vi.spyOn(client.troop, 'upkeep').mockResolvedValue(nok('auth:unauthorized') as never)
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useUpkeep(), { wrapper })
    await waitFor(() => expect(result.current.error?.message).toBe('auth:unauthorized'))
  })

  it('disbands, refreshes the troops and confirms on the radio', async () => {
    const disband = vi.spyOn(client.troop, 'disband').mockResolvedValue(ok({ disbanded: 5 }) as never)
    const { queryClient, wrapper } = createQueryWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useDisbandTroops({ kind: 'city', id: 'c1' }), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ code: TroopCode.LEGIONNAIRE, count: 5 })
    })
    expect(disband).toHaveBeenCalledWith('tok', { location: { kind: 'city', id: 'c1' }, code: TroopCode.LEGIONNAIRE, count: 5 })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'troops' ] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [ 'city', 'c1' ] })
    expect(radioInfo).toHaveBeenCalledWith('5 unités démobilisées')
    expect(upkeepKeys.view[0]).toBe('troops')
  })

  it('shows a refused disband on the radio', async () => {
    vi.spyOn(client.troop, 'disband').mockResolvedValue(nok(TroopError.DISBAND_NOT_ALLOWED) as never)
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(() => useDisbandTroops({ kind: 'outpost', id: 'o1' }), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ code: TroopCode.LEGIONNAIRE, count: 1 }).catch(() => undefined)
    })
    expect(radioError).toHaveBeenCalledWith(expect.stringContaining('Démobilisation impossible'))
  })
})

describe('« Entretien de l\'armée » card (slice 077)', () => {
  afterEach(() => vi.restoreAllMocks())

  const renderCard = async (value: UpkeepView) => {
    vi.spyOn(client.troop, 'upkeep').mockResolvedValue(ok(value) as never)
    const { wrapper } = createQueryWrapper()
    render(<UpkeepCard cityId="c1" />, { wrapper })
    await screen.findByRole('heading', { name: 'Entretien de l\'armée' })
  }

  it('shows the total, the split, the city shares and the levers', async () => {
    await renderCard(view())
    expect(screen.getByText(/Troupes nourries/)).toBeInTheDocument()
    expect(screen.getByText('En ville').nextElementSibling).toHaveTextContent(/−30\sk\/h/u)
    expect(screen.getByText('En campagne').nextElementSibling).toHaveTextContent(/−11\sk\/h/u)
    expect(screen.getByText(/Réfectoire niv\. 5/)).toBeInTheDocument()
    expect(screen.getByText(/\(niv\. 3\) : toutes les troupes/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Bourse' })).toHaveAttribute('href', '/exchange')
  })

  it('tells the reserves left in deficit and the first desertion in shortage', async () => {
    await renderCard(view({ status: 'deficit', reserves_hours: 7.5 }))
    expect(screen.getByText(/Vos réserves tiendront encore 7 h/)).toBeInTheDocument()
  })

  it('tells the desertion rate while units desert', async () => {
    await renderCard(view({ status: 'desertion', shortage_since: 0, desertion_rate_per_hour: 0.04 }))
    expect(screen.getByText(/Environ 4 % des unités stationnées/)).toBeInTheDocument()
  })

  it('dates the first desertion of a shortage', async () => {
    await renderCard(view({ status: 'shortage', shortage_since: 0, desertion_from: Date.now() + 3_600_000 }))
    expect(screen.getByText(/Premières désertions/)).toBeInTheDocument()
  })
})

describe('« Démobiliser » (slice 077)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('asks for a confirmation that names the loss, then disbands the chosen count', async () => {
    const disband = vi.spyOn(client.troop, 'disband').mockResolvedValue(ok({ disbanded: 3 }) as never)
    const { wrapper } = createQueryWrapper()
    render(<TroopDisband location={{ kind: 'city', id: 'c1' }} code={TroopCode.LEGIONNAIRE} free={10} upkeepPerUnit={25} />, { wrapper })
    fireEvent.change(screen.getByLabelText('Unités à démobiliser'), { target: { value: '3' } })
    expect(screen.getByText(/Économie d'entretien : 75\/h/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Démobiliser' }))
    expect(screen.getByText('Ces unités seront perdues sans remboursement.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Confirmer/ }))
    await waitFor(() => expect(disband).toHaveBeenCalledWith('tok', { location: { kind: 'city', id: 'c1' }, code: TroopCode.LEGIONNAIRE, count: 3 }))
  })

  it('caps the count at the free units and hides without any', () => {
    const { wrapper } = createQueryWrapper()
    const { rerender } = render(<TroopDisband location={{ kind: 'city', id: 'c1' }} code={TroopCode.LEGIONNAIRE} free={4} />, { wrapper })
    fireEvent.change(screen.getByLabelText('Unités à démobiliser'), { target: { value: '40' } })
    expect(screen.getByLabelText('Unités à démobiliser')).toHaveValue(4)
    rerender(<TroopDisband location={{ kind: 'city', id: 'c1' }} code={TroopCode.LEGIONNAIRE} free={0} />)
    expect(screen.queryByLabelText('Unités à démobiliser')).not.toBeInTheDocument()
  })
})

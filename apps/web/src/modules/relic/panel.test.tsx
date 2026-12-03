import React from 'react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { prismCopy, relicData } from '#relic/fixtures'
import type { RelicDataResponse } from '@eoneom/api-client'

const activate = vi.fn()
const study = vi.fn()
let data: RelicDataResponse = relicData()

vi.mock('#city/hooks', () => ({ useGetCity: () => ({ data: undefined }) }))
vi.mock('#hook/now', () => ({ useNow: () => 1_000_000 }))
vi.mock('#relic/hooks', () => ({
  useRelics: () => ({ data, isPending: false, isError: false }),
  useActivateRelic: () => ({ mutate: activate, isPending: false }),
  useStudyRelic: () => ({ mutate: study, isPending: false }),
  useCancelRelicStudy: () => ({ mutate: vi.fn(), isPending: false }),
  useCancelRelicRebuild: () => ({ mutate: vi.fn(), isPending: false }),
  useTransferRelic: () => ({ mutate: vi.fn(), isPending: false }),
  useRebuildRelic: () => ({ mutate: vi.fn(), isPending: false }),
}))

import { RelicPanel } from '#relic/panel'

describe('RelicPanel (slice 050)', () => {
  beforeEach(() => {
    activate.mockReset()
    study.mockReset()
    data = relicData()
  })

  it('shows the Reliquaire, the held copy, its powers and « ??? » with the hint', () => {
    render(<RelicPanel cityId="city-1" />)
    expect(screen.getByRole('heading', { name: 'Reliquaire niv. 3' })).toBeInTheDocument()
    expect(screen.getByText('−24 %')).toBeInTheDocument()
    expect(screen.getByText('Le Prisme Ostrel')).toBeInTheDocument()
    expect(screen.getByText('Exemplaire 2/3')).toBeInTheDocument()
    expect(screen.getByText('+25 % plasma dans la ville')).toBeInTheDocument()
    expect(screen.getByText('Coût : +10 % consommation d\'énergie de la ville')).toBeInTheDocument()
    expect(screen.getByText('Effet inconnu')).toBeInTheDocument()
    expect(screen.getByText(/Si le prisme chante/)).toBeInTheDocument()
  })

  it('activates a power with its cost, and the hidden world power too', async () => {
    render(<RelicPanel cityId="city-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Activer · 300 eau pure' }))
    expect(activate).toHaveBeenCalledWith({ copy_id: 'copy-1', power_id: 'prism.overload' })
    await userEvent.click(screen.getByRole('button', { name: 'Activer' }))
    expect(activate).toHaveBeenLastCalledWith({ copy_id: 'copy-1', power_id: 'prism.resonance' })
  })

  it('shows the cooldown, the dormant state and the study button', async () => {
    data = relicData({ copies: [ prismCopy({ cooldowns: { 'prism.overload': 1_000_000 + 2 * 3_600_000 }, dormant: true }) ] })
    render(<RelicPanel cityId="city-1" />)
    expect(screen.getByText('En sommeil : aucun pouvoir n\'agit.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Activer · 300 eau pure' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /^Étudier · 5.000 plasma, 500 eau pure/ }))
    expect(study).toHaveBeenCalledWith({ copy_id: 'copy-1', kind: 'study' })
    expect(screen.getByRole('button', { name: 'Éveiller · Reliquaire niv. 5' })).toBeDisabled()
  })

  it('shows a transfer countdown and a rebuild in progress', () => {
    data = relicData({
      copies: [
        prismCopy({ state: 'in_transit', transit: { from_city_id: 'city-2', to_city_id: 'city-1', arrive_at: 1_000_000 + 600_000 } }),
      ],
    })
    const { unmount } = render(<RelicPanel cityId="city-1" />)
    expect(screen.getByText('En transfert : arrivée dans 10 min')).toBeInTheDocument()
    unmount()
    data = relicData({ copies: [ prismCopy({ state: 'reserved', rebuild_finishes_at: 1_000_000 + 3 * 3_600_000 }) ] })
    render(<RelicPanel cityId="city-1" />)
    expect(screen.getByText('Reconstitution : encore 3 h 00')).toBeInTheDocument()
  })

  it('offers a cell target for « Relevé »-like powers', async () => {
    data = relicData({
      copies: [ prismCopy({
        powers: [ {
          id: 'compass.survey',
          kind: 'active',
          revealed: false,
          name: null,
          description: null,
          hint: 'Orée écrit que l\'aiguille « sent le métal mort ».',
          effects_text: [],
          drawbacks_text: [],
          active: { cost: { water: 500 }, duration_s: null, cooldown_s: 43_200, target: 'cell' },
          world: null,
        } ],
      }) ],
    })
    render(<RelicPanel cityId="city-1" />)
    expect(screen.getByText('Pouvoir actif inconnu')).toBeInTheDocument()
    const [ x, y ] = screen.getAllByRole('spinbutton')
    await userEvent.clear(x)
    await userEvent.type(x, '40')
    await userEvent.clear(y)
    await userEvent.type(y, '41')
    await userEvent.click(screen.getByRole('button', { name: 'Activer · 500 eau pure' }))
    expect(activate).toHaveBeenCalledWith({ copy_id: 'copy-1', power_id: 'compass.survey', target: { x: 40, y: 41 } })
  })
})

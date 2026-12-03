import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TroopCode, type TerraformCityData, type TerraformOutpostData } from '@eoneom/api-client'

import { TerraformStationPanel } from '#terraform/city-panel'
import { OutpostTerraformCard } from '#terraform/outpost-card'

/** Slice 060: the Station de terraformation's panel and the outpost « Aménagements » card. */

const start = vi.fn()
const cancel = vi.fn()
const order = vi.fn()
const resume = vi.fn()
let cityData: TerraformCityData
let outpostData: TerraformOutpostData

vi.mock('#terraform/hooks', () => ({
  useCityTerraform: () => ({ data: cityData, isPending: false, isError: false }),
  useOutpostTerraform: () => ({ data: outpostData, isPending: false, isError: false, refetch: vi.fn() }),
  useStartCityTerraform: () => ({ mutate: start, isPending: false }),
  useCancelCityTerraform: () => ({ mutate: cancel, isPending: false }),
  useOrderOutpostTerraform: () => ({ mutate: order, isPending: false }),
  useCancelOutpostTerraform: () => ({ mutate: cancel, isPending: false }),
  useResumeOutpostTerraform: () => ({ mutate: resume, isPending: false }),
  invalidateTerraform: vi.fn(),
}))
vi.mock('@tanstack/react-query', async () => ({
  ...(await vi.importActual<typeof import('@tanstack/react-query')>('@tanstack/react-query')),
  useQueryClient: () => ({}),
}))
vi.mock('#city/hooks', () => ({
  useGetCity: () => ({ data: { plastic: 1_000_000, mushroom: 1_000_000, plasma: 1_000_000, water: 1_000_000 } }),
}))

const DAY = 86_400_000
const SMALL = { plastic: 30_000, mushroom: 30_000, plasma: 15_000, water: 0 }
const STANDARD = { plastic: 120_000, mushroom: 120_000, plasma: 60_000, water: 0 }
const LARGE = { plastic: 480_000, mushroom: 480_000, plasma: 240_000, water: 0 }

const cityTiers = (station_level: number, room: number) => ([
  [ 'small', 0.05, SMALL, 1 ],
  [ 'standard', 0.1, STANDARD, 4 ],
  [ 'large', 0.2, LARGE, 8 ],
] as const).map(([ tier, gain, cost, level ]) => ({
  tier,
  gain,
  applied_gain: Math.min(gain, room),
  cost,
  station_level: level,
  unlocked: station_level >= level,
  duration_ms: DAY,
}))

const city = (overrides: Partial<TerraformCityData> = {}): TerraformCityData => ({
  city_id: 'c1',
  station_level: 4,
  station_max_level: 10,
  cap: 3.5,
  cancel_refund: 0.8,
  tracks: [
    { track: 'soil', resource: 'mushroom', base: 0.57, bonus: 0, effective: 0.57, cap_reached: false, tiers: cityTiers(4, 2.93) },
    { track: 'aquifer', resource: 'water', base: 1, bonus: 0, effective: 1, cap_reached: false, tiers: cityTiers(4, 2.5) },
    { track: 'deep_salvage', resource: 'plastic', base: 1.2, bonus: 0.3, effective: 1.5, cap_reached: false, tiers: cityTiers(4, 2) },
    { track: 'mirrors', resource: 'solar', base: 1.5, bonus: 2, effective: 3.5, cap_reached: true, tiers: cityTiers(4, 0) },
  ],
  project: null,
  ...overrides,
})

const outpost = (overrides: Partial<TerraformOutpostData> = {}): TerraformOutpostData => ({
  outpost_id: 'o1',
  permanent: true,
  cap: 3.5,
  types: [
    { type: 'mycelium_beds', resource: 'mushroom', base: 1.2, bonus: 0, effective: 1.2, cap_reached: false, tiers: cityTiers(9, 2.3) },
    { type: 'deep_drill', resource: 'plastic', base: 0.8, bonus: 0.05, effective: 0.85, cap_reached: false, tiers: cityTiers(9, 2.65) },
  ],
  work: null,
  sources: [
    {
      city_id: 'c1',
      name: 'Cendrelune',
      coordinates: { x: 10, y: 10 },
      station_level: 1,
      duration_ms: DAY,
      engineer_duration_ms: DAY / 2,
      engineers: 1,
      stock: { plastic: 1_000_000, mushroom: 1_000_000, plasma: 1_000_000, water: 0 },
      tiers: {
        small: { carriers: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 156 } ], travel_ms: 3_600_000 },
        standard: { carriers: null, travel_ms: null },
        large: { carriers: null, travel_ms: null },
      },
    },
  ],
  ...overrides,
})

beforeEach(() => {
  start.mockReset()
  cancel.mockReset()
  order.mockReset()
  resume.mockReset()
})

describe('Station de terraformation panel', () => {
  it('lists the four tracks with base and bonus, and the three tiers with effect, cost and requirement', () => {
    cityData = city()
    render(<TerraformStationPanel cityId="c1" />)
    const soil = screen.getByRole('article', { name: 'Régénération des sols' })
    expect(soil).toHaveTextContent('Champignon : terrain ×0,57 → ×0,57')
    expect(soil).toHaveTextContent('Champignon ×0,57 → ×0,67')
    expect(within(soil).getByText('Station niv. 8 requise')).toBeInTheDocument()
    const salvage = screen.getByRole('article', { name: 'Fouilles profondes' })
    expect(salvage).toHaveTextContent('aménagé +0,3 → ×1,50')
    const mirrors = screen.getByRole('article', { name: 'Champs de miroirs' })
    expect(mirrors).toHaveTextContent('plafond atteint')
    for (const button of within(mirrors).getAllByRole('button', { name: 'Lancer' })) expect(button).toBeDisabled()
  })

  it('starts a tier of a track', async () => {
    cityData = city()
    render(<TerraformStationPanel cityId="c1" />)
    const soil = screen.getByRole('article', { name: 'Régénération des sols' })
    await userEvent.click(within(soil).getAllByRole('button', { name: 'Lancer' })[1])
    expect(start).toHaveBeenCalledWith({ city_id: 'c1', track: 'soil', tier: 'standard' })
  })

  it('shows the running project with a cancel button and locks the other tiers', async () => {
    cityData = city({
      project: { track: 'aquifer', tier: 'small', resource: 'water', started_at: Date.now(), finish_at: Date.now() + DAY, refund: { ...SMALL, water: 6_000 } },
    })
    render(<TerraformStationPanel cityId="c1" />)
    expect(screen.getByLabelText('Chantier en cours')).toHaveTextContent('Recharge de la nappe · Petit chantier')
    await userEvent.click(screen.getByRole('button', { name: 'Annuler (rembourse 80 %)' }))
    expect(cancel).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer ?' }))
    expect(cancel).toHaveBeenCalledWith('c1')
    expect(screen.getAllByText('Un chantier est déjà en cours').length).toBeGreaterThan(0)
  })
})

describe('outpost « Aménagements » card', () => {
  it('shows plastic and mushroom of the cell and sends a convoy from the chosen city', async () => {
    outpostData = outpost()
    render(<OutpostTerraformCard outpostId="o1" />)
    expect(screen.getByText(/Plastique : terrain ×0,80/).closest('li')).toHaveTextContent('aménagé +0,05 → ×0,85')
    const form = screen.getByRole('form', { name: 'Envoyer un convoi d’aménagement' })
    expect(form).toHaveTextContent('156 transporteurs')
    expect(form).toHaveTextContent('trajet ≈ 1 h 00')
    expect(form).toHaveTextContent('travaux 1 j 00 h')
    await userEvent.click(within(form).getByRole('checkbox'))
    expect(form).toHaveTextContent('travaux 12 h 00')
    await userEvent.selectOptions(within(form).getAllByRole('combobox')[0], 'deep_drill')
    await userEvent.click(within(form).getByRole('button', { name: 'Envoyer le convoi' }))
    expect(order).toHaveBeenCalledWith({ outpost_id: 'o1', type: 'deep_drill', tier: 'small', city_id: 'c1', engineer: true })
  })

  it('greys a tier above the source city station', async () => {
    outpostData = outpost()
    render(<OutpostTerraformCard outpostId="o1" />)
    const form = screen.getByRole('form', { name: 'Envoyer un convoi d’aménagement' })
    await userEvent.selectOptions(within(form).getAllByRole('combobox')[1], 'standard')
    expect(form).toHaveTextContent('Station niv. 4 requise dans Cendrelune')
    expect(within(form).getByRole('button', { name: 'Envoyer le convoi' })).toBeDisabled()
  })

  it('offers to resume a paused work and asks a temporary outpost to become permanent', async () => {
    outpostData = outpost({
      work: {
        type: 'deep_drill', tier: 'small', resource: 'plastic', status: 'paused', source_city_id: 'c1', movement_id: null,
        arrive_at: null, started_at: null, finish_at: null, remaining_ms: 3_600_000, duration_ms: DAY,
      },
    })
    const { unmount } = render(<OutpostTerraformCard outpostId="o1" />)
    expect(screen.getByLabelText('Aménagement en cours')).toHaveTextContent('reste 1 h 00 de travaux')
    await userEvent.click(screen.getByRole('button', { name: 'Reprendre' }))
    expect(resume).toHaveBeenCalledWith('o1')
    unmount()

    outpostData = outpost({ permanent: false })
    render(<OutpostTerraformCard outpostId="o1" />)
    expect(screen.getByText('Rendez l’avant-poste permanent pour l’aménager.')).toBeInTheDocument()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
  })
})

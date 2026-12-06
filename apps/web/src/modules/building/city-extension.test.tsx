import React from 'react'
import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BuildingCode, CombatStrategy, TechnologyCode } from '@eoneom/api-client'

import { buildingKeys } from '#building/hooks'
import { BuildingPage } from '#building/page'
import { buildingImageSrc } from '#building/image'
import { BuildingTranslations } from '#building/translations'
import { cityKeys } from '#city/hooks'
import { technologyKeys } from '#technology/hooks'
import type { BuildingItem, City } from '#types'

/** Slice 074: the « Ville » family, the Agrandissement card and details, and the « Agrandir la ville » link. */

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: null }) }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search }: { children: React.ReactNode, to: string, search?: Record<string, string> }) => (
    <a href={`${to}?detail=${search?.detail ?? ''}`}>{children}</a>
  ),
}))

const noRequirement = { buildings: [], technologies: [] }
const architecture8 = { buildings: [], technologies: [ { code: TechnologyCode.ARCHITECTURE, level: 8 } ] }
const cost = (plastic: number) => ({ plastic, mushroom: plastic, plasma: 0, duration: 43_200 })

const cityAt = (used: number, maximum: number) => ({
  id: 'c1',
  name: 'Ville (12, 40)',
  default_combat_strategy: CombatStrategy.BALANCED,
  plastic: 50_000_000,
  mushroom: 50_000_000,
  plasma: 0,
  water: 0,
  maximum_building_levels: maximum,
  building_levels_used: used,
  earnings_per_second: { plastic: 1, mushroom: 1, plasma: 0, water: 0 },
  warehouses_capacity: { plastic: 100_000_000, mushroom: 100_000_000 },
}) as unknown as City

const extension = (level: number): BuildingItem => ({
  id: 'b-ext',
  code: BuildingCode.CITY_EXTENSION,
  level,
  upgrade_cost: cost(5_000_000 * 3 ** level),
  requirement: architecture8,
})

const recycling: BuildingItem = { id: 'b1', code: BuildingCode.RECYCLING_PLANT, level: 30, upgrade_cost: cost(100), requirement: noRequirement }

let queryClient: QueryClient

const renderPage = ({
  level,
  used,
  maximum,
  selectedCode = null,
}: {
  level: number
  used: number
  maximum: number
  selectedCode?: BuildingCode | null
}) => {
  queryClient.setQueryData(cityKeys.detail('c1'), cityAt(used, maximum))
  queryClient.setQueryData(buildingKeys.list('c1'), { buildings: [ recycling, extension(level) ], upgrade_queue: [] })
  queryClient.setQueryData(technologyKeys.list('c1'), {
    technologies: [ { id: 't1', code: TechnologyCode.ARCHITECTURE, level: 9, requirement: noRequirement, research_cost: cost(100) } ],
    research_queue: [],
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <BuildingPage cityId="c1" selectedCode={selectedCode} onSelect={() => undefined} />
    </QueryClientProvider>
  )
}

const extensionDetail = (level: number) => ({
  code: BuildingCode.CITY_EXTENSION,
  level,
  upgrade_cost: cost(5_000_000 * 3 ** level),
  requirement: architecture8,
  metadata: {
    max_level: 6,
    current_maximum_building_levels: 150 + 50 * level,
    next_maximum_building_levels: 200 + 50 * level,
  },
})

describe('Agrandissement (slice 074)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', undefined)
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('has a name, a description and a picture', () => {
    expect(BuildingTranslations[BuildingCode.CITY_EXTENSION].name).toBe('Agrandissement')
    expect(BuildingTranslations[BuildingCode.CITY_EXTENSION].description.length).toBeGreaterThan(100)
    expect(buildingImageSrc(BuildingCode.CITY_EXTENSION)).toBe('/buildings/city_extension.webp')
  })

  it('shows the « Ville » family first with the Agrandissement card alone, never capped in a full city', () => {
    renderPage({ level: 1, used: 200, maximum: 200 })

    const groups = screen.getAllByRole('listbox').map(listbox => listbox.getAttribute('aria-label'))
    expect(groups[0]).toBe('Ville')
    const city = screen.getByRole('listbox', { name: 'Ville' })
    expect(within(city).getAllByRole('option').map(option => option.dataset.code)).toEqual([ BuildingCode.CITY_EXTENSION ])
    const card = screen.getByRole('option', { name: 'Agrandissement' })
    expect(card).toHaveTextContent('Plafond : 200 → 250 niveaux')
    expect(card).not.toHaveTextContent('Plafond de niveaux atteint')
    expect(screen.getByRole('option', { name: 'Centre de recyclage' })).toHaveTextContent('Plafond de niveaux atteint')
  })

  it('shows the cap alone and no cost or badge at level 6', () => {
    renderPage({ level: 6, used: 300, maximum: 450 })

    const card = screen.getByRole('option', { name: 'Agrandissement' })
    expect(card).toHaveTextContent('Plafond : 450 niveaux')
    expect(card).not.toHaveTextContent('→')
    expect(card).not.toHaveTextContent('▸ niv. 7')
  })

  it('shows the cap effect in the details', () => {
    queryClient.setQueryData(buildingKeys.detail('c1', BuildingCode.CITY_EXTENSION), extensionDetail(0))
    renderPage({ level: 0, used: 150, maximum: 150, selectedCode: BuildingCode.CITY_EXTENSION })

    expect(screen.getByText(/Plafond de niveaux de la ville/)).toHaveTextContent('Plafond de niveaux de la ville : 150 (niv. 0) → 200 (niv. 1)')
    const action = screen.getByRole('region', { name: 'Action' })
    // Outside the cap: no level line, no « Agrandir la ville » link, and it can start in a full city.
    expect(within(action).queryByText(/Niveaux de bâtiments/)).not.toBeInTheDocument()
    expect(within(action).getByRole('button', { name: 'Construire' })).toBeEnabled()
  })

  it('shows level 6 as the maximum in the details', () => {
    queryClient.setQueryData(buildingKeys.detail('c1', BuildingCode.CITY_EXTENSION), extensionDetail(6))
    renderPage({ level: 6, used: 300, maximum: 450, selectedCode: BuildingCode.CITY_EXTENSION })

    expect(screen.getByText(/Plafond de niveaux de la ville/)).toHaveTextContent('Plafond de niveaux de la ville : 450 (niv. 6)Niveau maximum atteint')
    expect(screen.getByRole('button', { name: 'Niveau maximum' })).toBeDisabled()
  })

  it('links a capped building to the Agrandissement only while the cap is reached', () => {
    queryClient.setQueryData(buildingKeys.detail('c1', BuildingCode.RECYCLING_PLANT), {
      ...recycling,
      metadata: { current_production: 1, next_production: 2, current_consumption: 1, next_consumption: 2, energy_upgrade_warning: false },
    })
    const { unmount } = renderPage({ level: 0, used: 150, maximum: 150, selectedCode: BuildingCode.RECYCLING_PLANT })

    const action = screen.getByRole('region', { name: 'Action' })
    expect(within(action).getByText(/Niveaux de bâtiments \(ville\) 150 \/ 150/)).toBeInTheDocument()
    expect(within(action).getByRole('link', { name: 'Agrandir la ville' }))
      .toHaveAttribute('href', '/city/$cityId/base/building?detail=building:city_extension')
    unmount()

    renderPage({ level: 1, used: 150, maximum: 200, selectedCode: BuildingCode.RECYCLING_PLANT })
    expect(screen.queryByRole('link', { name: 'Agrandir la ville' })).not.toBeInTheDocument()
  })
})

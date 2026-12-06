import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { ReportType, type ReportBattleWreckage } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ location: null as { cityId?: string, outpostId?: string } | null }))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search }: { children: React.ReactNode, to: string, search?: Record<string, unknown> }) => (
    <a href={search ? `${to}?${new URLSearchParams(search as Record<string, string>)}` : to}>{children}</a>
  ),
  useNavigate: () => vi.fn(),
  useRouterState: () => '/',
}))
vi.mock('#location/context', () => ({ useOptionalLocation: () => mocks.location }))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Ville Mère', coordinates: { x: 1, y: 1 } } ] } }) }))
vi.mock('#outpost/hooks', () => ({ useListOutposts: () => ({ data: { outposts: [] } }) }))
vi.mock('#alliance/hooks', () => ({ useMyAlliance: () => ({ data: undefined }) }))

import { BattleWreckageSection } from '#communication/report/wreckage'
import type { Report } from '#types'

const NONE = { plastic: 0, mushroom: 0, plasma: 0 }

const report = {
  id: 'r1',
  type: ReportType.BATTLE,
  recorded_at: 0,
  origin: { x: 1, y: 1 },
  destination: { x: 4, y: 5 },
} as unknown as Report

const wreckage = (overrides: Partial<ReportBattleWreckage> = {}): ReportBattleWreckage => ({
  created: { plastic: 300, mushroom: 0, plasma: 0 },
  hauled: { plastic: 100, mushroom: 0, plasma: 0 },
  hauled_to: 'return_trip',
  returned_overflow: NONE,
  left: { plastic: 200, mushroom: 0, plasma: 0 },
  ...overrides,
})

const section = () => screen.getByRole('region', { name: 'Épaves' })

afterEach(() => {
  cleanup()
  mocks.location = null
})

describe('battle report « Épaves » section (slice 048)', () => {
  it('links the return trip and « Récupérer » from the current city', () => {
    mocks.location = { cityId: 'c1' }
    render(<BattleWreckageSection wreckage={wreckage({ return_movement_id: 'm7' })} report={report} />)

    expect(within(section()).getByRole('link', { name: 'En route' })).toHaveAttribute('href', '/city/c1/world/movement/m7')
    expect(section()).toHaveTextContent('En route vers Ville Mère (1, 1)')
    expect(within(section()).getByRole('link', { name: 'Récupérer' })).toHaveAttribute('href', '/city/c1/world/movement/send?action=collect&x=4&y=5')
  })

  it('names the return without a link outside a location, and offers no « Récupérer »', () => {
    render(<BattleWreckageSection wreckage={wreckage({ return_movement_id: 'm7' })} report={report} />)

    expect(within(section()).queryByRole('link', { name: 'En route' })).toBeNull()
    expect(section()).toHaveTextContent('En route vers Ville Mère (1, 1)')
    expect(within(section()).queryByRole('link', { name: 'Récupérer' })).toBeNull()
  })

  it('acts from an outpost too', () => {
    mocks.location = { outpostId: 'o1' }
    render(<BattleWreckageSection wreckage={wreckage({ return_movement_id: 'm7' })} report={report} />)

    expect(within(section()).getByRole('link', { name: 'En route' })).toHaveAttribute('href', '/outpost/o1/world/movement/m7')
  })

  it('says where the haul was delivered, and what the full warehouses left behind', () => {
    render(<BattleWreckageSection wreckage={wreckage({ hauled_to: 'location', returned_overflow: { plastic: 50, mushroom: 0, plasma: 0 } })} report={report} />)

    expect(section()).toHaveTextContent('Livré à (4, 5)')
    expect(section()).toHaveTextContent(/Entrepôts pleins : 50 plastique laissés sur place/)
  })

  it('only says what the battle left when nothing was hauled', () => {
    render(<BattleWreckageSection wreckage={wreckage({ hauled: NONE, hauled_to: null, left: NONE })} report={report} />)

    expect(section()).not.toHaveTextContent('transporteurs')
    expect(section()).toHaveTextContent('Plus aucune épave sur la case.')
  })
})

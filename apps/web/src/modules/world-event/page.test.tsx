import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import type { WorldEventView } from '@eoneom/api-client'

import { worldEventView } from '#world-event/fixtures'

const navigate = vi.fn()
let data: { current: WorldEventView[], recent: WorldEventView[] } | undefined

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate, useRouterState: () => '/world/event', Link: () => null }))
vi.mock('#location/context', () => ({ useLocation: () => ({ cityId: 'c1', outpostId: null }) }))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Aube', coordinates: { x: 40, y: 55 } } ] } }) }))
vi.mock('#outpost/hooks', () => ({ useListOutposts: () => ({ data: { outposts: [ { id: 'o1', coordinates: { x: 90, y: 90 } } ] } }) }))
vi.mock('#map/hooks', () => ({
  cellKey: ({ x, y }: { x: number, y: number }) => `${x}:${y}`,
  useWorldExploration: () => ({ data: new Map([ [ '20:20', {} ] ]) }),
}))
vi.mock('#world-event/hooks', async importOriginal => ({
  ...await importOriginal<typeof import('#world-event/hooks')>(),
  useWorldEvents: () => ({ data, isError: false, refetch: vi.fn() }),
  useHordeDetail: () => ({ data: undefined }),
}))

import { WorldEventsPage } from '#world-event/page'

describe('world events page (slice 053)', () => {
  let store: Record<string, string>

  beforeEach(() => {
    navigate.mockClear()
    store = {}
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => { store[key] = value },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists current events with their effects and actions, and story texts in « Chroniques »', () => {
    data = {
      current: [
        worldEventView(),
        worldEventView({
          id: 'caravan',
          kind: 'opportunity',
          code: 'merchant_caravan',
          region: null,
          effects: null,
          point: { x: 48, y: 51 },
          caravan: { resource: 'plastic' as never, price: 15, remaining_lots: 80, total_lots: 100, player_remaining_lots: 10 },
        }),
        worldEventView({
          id: 'convoy',
          kind: 'opportunity',
          code: 'crashed_convoy',
          region: null,
          effects: null,
          point: { x: 20, y: 20 },
          convoy: { remaining: { plastic: 1200, mushroom: 900, plasma: 40 } },
        }),
      ],
      recent: [
        worldEventView({ id: 'story', kind: 'story', code: 'story_first_ruins', status: 'finished', region: null, effects: null, finished_at: 1, story: { title: 'Les bâtiments blancs', body: 'La dernière tempête a arraché des collines entières de gravats.' } }),
      ],
    }
    render(<WorldEventsPage />)
    expect(screen.getByRole('heading', { name: 'En cours et à venir' })).toBeInTheDocument()
    expect(screen.getByText(/^Production des villes et avant-postes de la région/)).toBeInTheDocument()
    expect(screen.getByText('La dernière tempête a arraché des collines entières de gravats.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer des transporteurs' }))
    expect(navigate).toHaveBeenCalledWith({ to: '/city/c1/world/movement/send', search: { step: 'ordre', x: 48, y: 51, action: 'caravan' } })
    // The convoy cell is explored: « Récupérer » rather than « Explorer ».
    fireEvent.click(screen.getByRole('button', { name: 'Récupérer' }))
    expect(navigate).toHaveBeenLastCalledWith({ to: '/city/c1/world/movement/send', search: { step: 'ordre', x: 20, y: 20, action: 'collect' } })
  })

  it('shows a drifting cloud where it stands, its heading and speed, and the windows over the viewer\'s settlements (slice 071)', () => {
    const now = Date.now()
    data = {
      current: [
        worldEventView({
          status: 'announced',
          starts_at: now + 3_600_000,
          ends_at: now + 7 * 3_600_000,
          // Eastwards along y = 55 from (34, 55): over Aube (40, 55) mid-way, never over the outpost (90, 90).
          region: { center: { x: 34, y: 55 }, radius: 5, drift: { heading: 90, cells_per_hour: 2 }, current_center: { x: 34, y: 55 } },
        }),
      ],
      recent: [],
    }
    render(<WorldEventsPage />)
    expect(screen.getByText('Se déplace vers l\'est · 2 cases/h')).toBeInTheDocument()
    const section = screen.getByRole('region', { name: 'Passe sur vos emplacements' })
    expect(section).toHaveTextContent(/^Passe sur vos emplacementsAube \(40, 55\) de .+ à .+$/)
    expect(section).not.toHaveTextContent('Avant-poste')
  })
})

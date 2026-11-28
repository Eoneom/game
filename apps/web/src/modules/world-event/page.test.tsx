import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import type { WorldEventView } from '@eoneom/api-client'

import { worldEventView } from '#world-event/fixtures'

const navigate = vi.fn()
let data: { current: WorldEventView[], recent: WorldEventView[] } | undefined

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }))
vi.mock('#location/context', () => ({ useLocation: () => ({ cityId: 'c1', outpostId: null }) }))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Aube', coordinates: { x: 40, y: 55 } } ] } }) }))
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
import { WorldEventBanner } from '#ui/world-event-banner'

describe('world events page and banner (slice 053)', () => {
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

  it('shows the top event in the banner and hides a dismissed one for this browser', () => {
    data = { current: [ worldEventView({ starts_at: 0, ends_at: 3_600_000 }) ], recent: [] }
    const { unmount } = render(<WorldEventBanner />)
    expect(screen.getByRole('status')).toHaveTextContent('Tempête radioactive sur (42, 57)')
    fireEvent.click(screen.getByRole('button', { name: /Masquer/ }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    unmount()
    render(<WorldEventBanner />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('never offers to hide an active horde', () => {
    data = { current: [ worldEventView({ id: 'h', kind: 'horde', code: 'ash_night', region: null, effects: null, horde: { wave: 0, wave_count: 6, next_wave_at: null, destroyed_ratio: 0, tier: 0 } }) ], recent: [] }
    render(<WorldEventBanner />)
    expect(screen.getByRole('status')).toHaveTextContent('Nuit des cendres')
    expect(screen.queryByRole('button', { name: /Masquer/ })).not.toBeInTheDocument()
  })
})

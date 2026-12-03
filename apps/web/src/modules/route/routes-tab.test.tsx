import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MovementAction, MovementKind, TroopCode, type RouteItem } from '@eoneom/api-client'

import { MovementPage } from '#movement/page'
import { troopKeys } from '#troop/hooks'
import { technologyKeys } from '#technology/hooks'
import { cityKeys } from '#city/hooks'
import { outpostKeys } from '#outpost/hooks'
import { allianceKeys } from '#alliance/hooks'
import { routeKeys } from '#route/hooks'
import { routePausedRadio } from '#route/ws-listener'
import type { MovementItem } from '#types'

/** Slice 061: the « Routes » tab, the route detail panel with its history, and route trips in the movement rows. */

const navigate = vi.fn()

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: null }) }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: { children: React.ReactNode, to: string, className?: string }) => (
    <a className={className} href={to}>{children}</a>
  ),
  useNavigate: () => navigate,
}))

const HOUR = 3_600_000

const route = (overrides: Partial<RouteItem> = {}): RouteItem => ({
  id: 'r1',
  name: 'Ravitaillement',
  origin: { kind: 'outpost', id: 'o1', label: 'Avant-poste', coordinates: { x: 5, y: 6 }, owner: null },
  destination: { kind: 'city', id: 'c1', label: 'Alpha', coordinates: { x: 3, y: 4 }, owner: null },
  carriers: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 2 } ],
  capacity: 22_000,
  cargo: {
    plastic: { amount: 8_000, reserve: 2_000 },
    mushroom: { amount: 0, reserve: 0 },
    plasma: { amount: 0, reserve: 0 },
    water: { amount: 0, reserve: 0 },
  },
  rule: { kind: 'interval', every_ms: 6 * HOUR },
  state: 'active',
  pause_reason: null,
  last_departure_at: 1_000,
  on_trip: true,
  next_departure_at: null,
  next_check_at: null,
  history: [
    {
      id: 'l2',
      kind: 'trip',
      at: 2_000,
      movement_id: 'm1',
      sent: { plastic: 8_000, mushroom: 0, plasma: 0, water: 0 },
      delivered: { plastic: 5_000, mushroom: 0, plasma: 0, water: 0 },
      outcome: 'delivered',
      arrived_at: 3_000,
    },
    { id: 'l1', kind: 'skip', at: 1_000, reason: 'reserve_reached', count: 3 },
  ],
  ...overrides,
})

const trip: MovementItem = {
  id: 'm1',
  action: MovementAction.TRANSPORT,
  kind: MovementKind.OUTGOING,
  departure_at: 0,
  origin: { x: 5, y: 6 },
  destination: { x: 3, y: 4 },
  arrive_at: Date.now() + 600_000,
  battle_id: null,
  route_id: 'r1',
  resources: { plastic: 8_000, mushroom: 0, plasma: 0, water: 0 },
  troops: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 2 } ],
  site: null,
  site_event: null,
  leg_departure_at: 0,
  leg_start_index: 0,
  paused_until: null,
  target_movement_id: null,
  controls: { can_halt: false, can_redirect: false, reason: null },
}

let queryClient: QueryClient

const renderPage = (search: React.ComponentProps<typeof MovementPage>['search']) => render(
  <QueryClientProvider client={queryClient}>
    <MovementPage cityId="c1" search={search} />
  </QueryClientProvider>
)

describe('« Routes » tab (slice 061)', () => {
  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    navigate.mockReset()
    queryClient.setQueryData(troopKeys.movements, [ trip ])
    queryClient.setQueryData(troopKeys.incomingMovements, [])
    queryClient.setQueryData(troopKeys.movementCapacity, { used: 1, limit: 5 })
    queryClient.setQueryData(technologyKeys.list(), { technologies: [], research_queue: [] })
    queryClient.setQueryData(cityKeys.all, { cities: [ { id: 'c1', name: 'Alpha', coordinates: { x: 3, y: 4 } } ], count_limit: 3 })
    queryClient.setQueryData(outpostKeys.all, { outposts: [], count_limit: 1 })
    queryClient.setQueryData(allianceKeys.mine, { viewer_player_id: 'me', cooldown_until: null, route_refused_player_ids: [], alliance: null })
    queryClient.setQueryData(routeKeys.list, [
      route(),
      route({
        id: 'r2',
        name: 'Seuil',
        on_trip: false,
        state: 'paused',
        pause_reason: 'not_ally',
        rule: { kind: 'origin_fill', percent: 80 },
        history: [],
      }),
    ])
  })

  it('lists one row per route with cargo, carriers, rule and state, and opens a route', async () => {
    const user = userEvent.setup()
    renderPage({ tab: 'routes' })
    expect(screen.getByRole('tab', { name: 'Routes (2)' })).toHaveAttribute('aria-selected', 'true')
    const rows = within(screen.getByRole('tabpanel')).getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toHaveTextContent('Ravitaillement')
    expect(rows[1]).toHaveTextContent('Avant-poste (5, 6) → Alpha (3, 4)')
    expect(rows[1]).toHaveTextContent(/8\s000 plastique \(réserve 2\s000\)/)
    expect(rows[1]).toHaveTextContent('Toutes les 6 h')
    expect(rows[1]).toHaveTextContent('Convoi en route')
    expect(rows[2]).toHaveTextContent('Départ ≥ 80 % plein')
    expect(rows[2]).toHaveTextContent('Plus allié')
    expect(within(rows[2]).getByRole('button', { name: 'Reprendre' })).toBeInTheDocument()

    await user.click(rows[1])
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({
      search: expect.objectContaining({ tab: 'routes', detail: 'route:r1' }),
    }))
    await user.click(screen.getByRole('button', { name: 'Nouvelle route' }))
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({
      search: expect.objectContaining({ detail: 'route:new' }),
    }))
  })

  it('shows a route with its history of trips and skipped departures', () => {
    renderPage({ tab: 'routes', detail: 'route:r1' })
    expect(screen.getByRole('heading', { name: 'Ravitaillement' })).toBeInTheDocument()
    expect(screen.getByText(/Transporteur léger × 2/)).toHaveTextContent(/capacité 22\s000/)
    const trip = screen.getAllByRole('listitem').find(item => item.textContent?.includes('Convoi :'))
    expect(trip).toHaveTextContent(/Convoi : 8\s000 plastique.*Livré : 5\s000 plastique/)
    expect(screen.getByText(/Départ sauté : Réserve atteinte \(× 3\)/)).toBeInTheDocument()
  })

  it('marks route trips in the movement rows with the route name', () => {
    renderPage({})
    const rows = within(screen.getByRole('tabpanel')).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('⟳ Ravitaillement')
  })

  it('warns on the radio: ALERTE for a lost convoy, INFO for the other pauses', () => {
    const base = { route_id: 'r1', event: 'paused' as const, skip_reason: null, report_id: 'rep' }
    expect(routePausedRadio({ ...base, pause_reason: 'convoy_lost' }, 'Ravitaillement')).toMatchObject({
      channel: 'alerte',
      text: 'Convoi perdu sur la route « Ravitaillement » : route en pause',
      action: 'Voir le rapport',
      link: { to: '/inbox/report', search: { detail: 'report:rep' } },
    })
    expect(routePausedRadio({ ...base, pause_reason: 'refused' }, 'Ravitaillement')).toMatchObject({
      channel: 'info',
      text: 'Route « Ravitaillement » en pause : Refusée par le destinataire',
    })
    expect(routePausedRadio({ ...base, pause_reason: 'player' }, 'Ravitaillement')).toBeNull()
    expect(routePausedRadio({ ...base, event: 'departed', pause_reason: null }, 'Ravitaillement')).toBeNull()
  })
})

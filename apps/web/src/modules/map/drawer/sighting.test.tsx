import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { FactionCode, type TroopIncomingMovement, type WorldSightingMovement } from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search }: { children: React.ReactNode, to: string, search?: Record<string, string> }) =>
    <a href={`${to}?${new URLSearchParams(search).toString()}`}>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: '/city/c1/map' } }),
}))

import { MapDrawerSighting, sightingInterceptBlocker } from '#map/drawer/sighting'
import { canInterceptIncoming } from '#movement/incoming/details'
import { sightingAt } from '#map/sightings'
import type { MapWindow } from '#map/viewport'

afterEach(cleanup)

const sighting = (overrides: Partial<WorldSightingMovement> = {}): WorldSightingMovement => ({
  id: 'm-9',
  owner: { player_id: 'p2', name: 'Bob', faction_code: FactionCode.THE_ASH_LITURGY, alliance_tag: 'TAG' },
  relation: 'enemy',
  stretches: [ { points: [ [ 5, 5 ], [ 6, 5 ] ], enter_at: 1_000, exit_at: 3_000 } ],
  ...overrides,
})

describe('sighted movements: interception (slice 068 §15)', () => {
  it('says why a sighted movement cannot be intercepted', () => {
    expect(sightingInterceptBlocker({ relation: 'enemy' })).toBeNull()
    expect(sightingInterceptBlocker({ relation: 'ally' })).toBe('Allié')
    expect(sightingInterceptBlocker({ relation: 'faction' })).toBe('Même faction')
    expect(sightingInterceptBlocker({ relation: 'system' })).toBe('Mouvement du monde')
  })

  it('opens the wizard prefilled from an enemy token, not from an ally', () => {
    render(<MapDrawerSighting origin={{ kind: 'city', id: 'c1' }} sighting={sighting()} />)
    expect(screen.getByText(/Troupes de \[TAG\] Bob/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Intercepter' })).toHaveAttribute('href', '/city/c1/world/movement/send?action=intercept&target=m-9')
    cleanup()
    render(<MapDrawerSighting origin={{ kind: 'city', id: 'c1' }} sighting={sighting({ relation: 'ally' })} />)
    expect(screen.queryByRole('link', { name: 'Intercepter' })).not.toBeInTheDocument()
    expect(screen.getByText('Interception impossible : Allié')).toBeInTheDocument()
    cleanup()
    render(<MapDrawerSighting origin={{ kind: 'city', id: 'c1' }} sighting={undefined} />)
    expect(screen.getByText('Ce mouvement n\'est plus en vue.')).toBeInTheDocument()
  })

  it('selects the token under the pointer', () => {
    const view = { cellSize: 10, left: 0, top: 20 } as MapWindow
    const target = sighting()
    // At 2 000 the token stands at (5.5, 5): stage (55, 150).
    expect(sightingAt({ point: { px: 55, py: 150 }, sightings: [ target ], view, now: 2_000 })).toBe(target)
    expect(sightingAt({ point: { px: 90, py: 150 }, sightings: [ target ], view, now: 2_000 })).toBeNull()
    expect(sightingAt({ point: { px: 55, py: 150 }, sightings: [ target ], view, now: 4_000 })).toBeNull()
  })
})

describe('incoming attacks: interception (slice 068 §6.1)', () => {
  const incoming = (overrides: Partial<TroopIncomingMovement> = {}): TroopIncomingMovement => ({
    id: 'm-3',
    target: { kind: 'city', id: 'c1', name: 'Cendre', coordinates: { x: 10, y: 10 } },
    arrive_at: 5_000,
    path: [ [ 20, 10 ], [ 10, 10 ] ],
    kind: 'attack',
    target_movement_id: null,
    ...overrides,
  })

  it('offers « Intercepter » on an attack whose route is known, never on a horde or an interception', () => {
    expect(canInterceptIncoming(incoming())).toBe(true)
    expect(canInterceptIncoming(incoming({ path: undefined }))).toBe(false)
    expect(canInterceptIncoming(incoming({ world_event_id: 'we-1' }))).toBe(false)
    expect(canInterceptIncoming(incoming({ kind: 'interception', target_movement_id: 'mine' }))).toBe(false)
  })
})

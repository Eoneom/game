import React from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CombatStrategy, MovementAction, MovementKind, TroopCode } from '@eoneom/api-client'

const NOW = new Date(2026, 5, 1, 12, 0, 0).getTime()

const state = vi.hoisted(() => ({
  routes: [] as { id: string, name: string }[],
  showOnMap: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a>,
}))
vi.mock('#hook/now', () => ({ useNow: () => NOW }))
vi.mock('#route/hooks', () => ({ useListRoutes: () => ({ data: state.routes }) }))
vi.mock('#ui/coordinates-link', () => ({
  CoordinatesLink: ({ coordinates }: { coordinates: { x: number, y: number } }) => <span>{`(${coordinates.x}, ${coordinates.y})`}</span>,
  useShowOnMap: () => state.showOnMap,
}))
vi.mock('#movement/location-label', () => ({
  useLocationDirectory: () => ({ cities: [], outposts: [], allied_cities: [] }),
  LocationLabel: ({ coordinates }: { coordinates: { x: number, y: number } }) => <span>{`${coordinates.x}:${coordinates.y}`}</span>,
}))
vi.mock('#movement/control/buttons', () => ({
  MovementControlButtons: ({ movement }: { movement: { id: string } }) => <p>{`Contrôles ${movement.id}`}</p>,
}))

import { MovementDetails } from './index'
import type { Movement } from '#types'

const movement = (overrides: Partial<Movement> = {}): Movement => ({
  action: MovementAction.ATTACK,
  kind: MovementKind.OUTGOING,
  combat_strategy: CombatStrategy.BALANCED,
  battle_id: null,
  route_id: null,
  origin: { x: 1, y: 1 },
  destination: { x: 4, y: 3 },
  path: [ [ 1, 1 ], [ 3, 3 ], [ 4, 3 ] ],
  departure_at: NOW - 60_000,
  arrive_at: NOW + 90_000,
  resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  troops: [ { code: TroopCode.EXPLORER, count: 3 }, { code: TroopCode.SETTLER, count: 1 } ],
  site: null,
  site_event: null,
  current: null,
  leg_departure_at: NOW - 60_000,
  leg_start_index: 0,
  paused_until: null,
  target_movement_id: null,
  controls: {} as never,
  ...overrides,
} as Movement)

describe('movement details', () => {
  beforeEach(() => {
    state.routes = []
    state.showOnMap.mockClear()
  })

  it('shows an outgoing attack: route, distance, arrival, strategy, troops and controls', () => {
    render(<MovementDetails movementId="m1" movement={movement()} />)

    expect(screen.getByRole('heading', { name: 'Attaquer' })).toBeInTheDocument()
    expect(screen.getByText('En route')).toBeInTheDocument()
    expect(screen.getByText('Itinéraire : 3 cases')).toBeInTheDocument()
    expect(screen.getByText(/Arrivée dans/)).toHaveTextContent('1 min 30 s')
    expect(screen.getByText(/Départ :/)).toHaveTextContent('11:59')
    expect(screen.getByText('Stratégie : Équilibrée')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Troupes · 4 unités' })).toBeInTheDocument()
    expect(screen.getByText('Contrôles m1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Voir sur la carte' })).toBeNull()
  })

  it('shows a movement in battle with its start time and without the arrival countdown', () => {
    render(<MovementDetails movementId="m1" movement={movement({ battle_id: 'b1', arrive_at: new Date(2026, 5, 1, 11, 5).getTime(), current: { coordinates: { x: 2, y: 2 }, index: 1 } })} />)

    expect(screen.getByText('En bataille depuis 11:05')).toBeInTheDocument()
    expect(screen.queryByText(/Arrivée dans/)).toBeNull()
    expect(screen.queryByText(/Position actuelle/)).toBeNull()
    expect(screen.getByText(/Début de la bataille/)).toBeInTheDocument()
  })

  it('shows the current cell, an arrival under way and the regrouping', () => {
    render(<MovementDetails movementId="m1" movement={movement({
      arrive_at: NOW - 1000,
      current: { coordinates: { x: 3, y: 3 }, index: 1 },
      paused_until: NOW + 30_000,
    })} />)

    expect(screen.getByText(/Position actuelle/)).toHaveTextContent('(3, 3)')
    expect(screen.getByText(/Arrivée dans/)).toHaveTextContent('Arrivée…')
    expect(screen.getByText(/^Regroupement :/)).toHaveTextContent('30 s')
  })

  it('titles a trip home « Retour » and names its route, or a deleted route', () => {
    state.routes = [ { id: 'r1', name: 'Plastique du nord' } ]
    const { rerender } = render(<MovementDetails movementId="m1" movement={movement({ kind: MovementKind.RETURN, action: MovementAction.TRANSPORT, route_id: 'r1', combat_strategy: null })} />)

    expect(screen.getByRole('heading', { name: 'Retour' })).toBeInTheDocument()
    expect(screen.getByText('Retour en cours')).toBeInTheDocument()
    expect(screen.getByText(/Route : Plastique du nord/)).toBeInTheDocument()
    expect(screen.queryByText(/Stratégie/)).toBeNull()

    rerender(<MovementDetails movementId="m1" movement={movement({ kind: MovementKind.RETURN, route_id: 'gone' })} />)
    expect(screen.getByText(/Route : route supprimée/)).toBeInTheDocument()
  })

  it('shows an exchange convoy and its carriers going home without controls', () => {
    const { rerender } = render(<MovementDetails movementId="m1" movement={movement({ kind: MovementKind.CONVOY, action: MovementAction.EXCHANGE })} />)

    expect(screen.getByRole('heading', { name: 'Convoi de bourse — Livraison' })).toBeInTheDocument()
    expect(screen.getByText('En route')).toBeInTheDocument()
    expect(screen.getByText('Convoi de la bourse de faction : il ne peut être ni modifié ni intercepté.')).toBeInTheDocument()
    expect(screen.queryByText(/Contrôles/)).toBeNull()

    rerender(<MovementDetails movementId="m1" movement={movement({ kind: MovementKind.CONVOY, action: MovementAction.TRANSPORT })} />)
    expect(screen.getByRole('heading', { name: 'Retour des transporteurs' })).toBeInTheDocument()
    expect(screen.getByText('Retour en cours')).toBeInTheDocument()
  })

  it('shows an expedition waiting for orders with a link to decide', () => {
    render(<MovementDetails movementId="m1" movement={movement({
      action: MovementAction.EXPLORE,
      site: { id: 's1', name: 'Le silo effondré', kind: 'ruin' } as never,
      site_event: { id: 'e1', status: 'pending' } as never,
    })} />)

    expect(screen.getByText('En attente d\'ordres sur le site')).toBeInTheDocument()
    expect(screen.getByText(/Expédition : Le silo effondré/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Décider' })).toBeInTheDocument()
  })

  it('explains where an interception meets its target', () => {
    render(<MovementDetails movementId="m1" movement={movement({ action: MovementAction.INTERCEPT })} />)

    expect(screen.getByText(/Rencontre prévue en/)).toHaveTextContent('Rencontre prévue en (4, 3), vos troupes y attendront leur cible.')
  })

  it('centres the map on the destination on request', async () => {
    const user = userEvent.setup()
    render(<MovementDetails movementId="m1" movement={movement()} showMapButton />)

    await user.click(screen.getByRole('button', { name: 'Voir sur la carte' }))

    expect(state.showOnMap).toHaveBeenCalledWith({ x: 4, y: 3 }, { centreOnly: true })
  })

  it('omits the departure line when the departure is unknown', () => {
    render(<MovementDetails movementId="m1" movement={movement({ departure_at: Number.NaN, troops: [ { code: TroopCode.EXPLORER, count: 1 } ] })} />)

    expect(screen.queryByText(/Départ :/)).toBeNull()
    expect(screen.getByRole('heading', { name: 'Troupes · 1 unité' })).toBeInTheDocument()
  })
})
